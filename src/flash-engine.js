'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { execFile } = require('node:child_process');
const exec = promisify(execFile);

const root = path.join(os.homedir(), 'JB-Universal-Flash');
const toolsDir = path.join(root, 'platform-tools');
const logDir = path.join(root, 'logs');
const tool = name => path.join(toolsDir, name + (process.platform === 'win32' ? '.exe' : ''));
const partitions = new Set([
  'boot', 'vendor_boot', 'init_boot', 'recovery', 'dtbo', 'vbmeta',
  'vbmeta_system', 'super', 'system', 'vendor', 'product', 'odm', 'userdata'
]);

class FlashEngine {
  constructor() { fs.mkdirSync(logDir, { recursive: true }); }

  async run(bin, args, timeout = 30000) {
    const result = await exec(bin, args, { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true });
    return (result.stdout + '\n' + result.stderr).trim();
  }

  async probe(bin, args) {
    try { return { ok: true, text: await this.run(bin, args) }; }
    catch (error) { return { ok: false, text: error.message }; }
  }

  async tools() {
    const [adb, fastboot] = await Promise.all([
      this.probe(tool('adb'), ['version']),
      this.probe(tool('fastboot'), ['--version'])
    ]);
    let driverCheck = { ok: false, text: 'Windows driver check is available on Windows only.' };
    if (process.platform === 'win32') driverCheck = await this.probe('pnputil.exe', ['/enum-devices', '/connected']);
    return { adb, fastboot, driverCheck, platformToolsFolder: toolsDir };
  }

  async devices() {
    const [adb, fastboot] = await Promise.all([
      this.probe(tool('adb'), ['devices', '-l']),
      this.probe(tool('fastboot'), ['devices'])
    ]);
    const adbRows = (adb.text || '').split(/\r?\n/).slice(1)
      .filter(line => line.trim() && !line.includes('daemon'))
      .map(line => ({ id: line.trim().split(/\s+/)[0], mode: 'adb', details: line.trim() }));
    const fastbootRows = (fastboot.text || '').split(/\r?\n/)
      .filter(line => line.trim())
      .map(line => ({ id: line.trim().split(/\s+/)[0], mode: 'fastboot', details: line.trim() }));
    return [...adbRows, ...fastbootRows];
  }

  validId(id) {
    if (typeof id !== 'string' || !/^[\w.:-]{1,100}$/.test(id)) throw new Error('Invalid device ID.');
  }

  async info(id) {
    this.validId(id);
    const device = (await this.devices()).find(item => item.id === id);
    if (!device) throw new Error('Device not found. Refresh the device list.');
    const info = { id, mode: device.mode, transport: device.details };
    if (device.mode === 'fastboot') {
      for (const key of ['product', 'unlocked', 'current-slot', 'is-userspace']) {
        info[key] = (await this.probe(tool('fastboot'), ['-s', id, 'getvar', key])).text;
      }
    } else {
      const props = [
        'ro.product.manufacturer', 'ro.product.model', 'ro.product.device',
        'ro.build.fingerprint', 'ro.boot.slot_suffix', 'ro.boot.flash.locked',
        'ro.build.version.release', 'ro.build.version.sdk'
      ];
      for (const key of props) {
        const result = await this.probe(tool('adb'), ['-s', id, 'shell', 'getprop', key]);
        info[key] = result.ok ? result.text : 'Unavailable';
      }
    }
    return info;
  }

  async reboot(id, mode) {
    this.validId(id);
    if (!['bootloader', 'recovery'].includes(mode)) throw new Error('Unsupported reboot target.');
    if (!(await this.devices()).some(item => item.id === id && item.mode === 'adb')) {
      throw new Error('Device must be detected in ADB mode and have USB debugging authorized.');
    }
    return this.run(tool('adb'), ['-s', id, 'reboot', mode]);
  }

  async hashFile(file) {
    if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error('Firmware file not found.');
    const hash = crypto.createHash('sha256');
    await new Promise((resolve, reject) => {
      const stream = fs.createReadStream(file);
      stream.on('data', chunk => hash.update(chunk));
      stream.on('error', reject);
      stream.on('end', resolve);
    });
    return { file: path.basename(file), size: fs.statSync(file).size, sha256: hash.digest('hex'), format: path.extname(file).toLowerCase() };
  }

  async inspect(file) { return this.hashFile(file); }

  extractFastbootValue(output, key) {
    const expression = new RegExp('(?:^|\\n)\\s*(?:\\(bootloader\\)\\s*)?' + key + ':\\s*([^\\s]+)', 'i');
    return String(output || '').match(expression)?.[1] || null;
  }

  async flash(request, emit = () => {}) {
    this.validId(request.id);
    if (!request.confirmed) throw new Error('Explicit confirmation is required.');
    if (!request.expectedProduct || !/^[a-zA-Z0-9._-]{1,80}$/.test(request.expectedProduct)) {
      throw new Error('Enter the exact product/codename from the official firmware documentation.');
    }
    if (!/^[a-f0-9]{64}$/i.test(request.expectedSha256 || '')) {
      throw new Error('Enter the expected 64-character SHA-256 from a trusted firmware source.');
    }
    const fileInfo = await this.hashFile(request.file);
    if (fileInfo.sha256.toLowerCase() !== request.expectedSha256.toLowerCase()) {
      throw new Error('Firmware SHA-256 does not match the trusted expected hash. Flash aborted.');
    }
    const extension = fileInfo.format;
    if (extension === '.img' && !partitions.has(request.partition)) throw new Error('Partition is not allowlisted.');
    if (!['.img', '.zip'].includes(extension)) throw new Error('Only a single .img or compatible fastboot factory .zip is accepted.');
    if (!(await this.devices()).some(item => item.id === request.id && item.mode === 'fastboot')) {
      throw new Error('Device must be detected in Fastboot mode.');
    }
    const identity = await this.info(request.id);
    const reportedProduct = this.extractFastbootValue(identity.product, 'product');
    const unlocked = this.extractFastbootValue(identity.unlocked, 'unlocked');
    if (!reportedProduct) throw new Error('Fastboot did not positively report a product identifier; fail-closed abort.');
    if (reportedProduct.toLowerCase() !== request.expectedProduct.toLowerCase()) {
      throw new Error('Exact product mismatch (' + reportedProduct + '); flash aborted.');
    }
    if (!/^(yes|true)$/i.test(unlocked || '')) {
      throw new Error('Bootloader is not positively confirmed unlocked; flash aborted.');
    }
    const args = extension === '.zip'
      ? ['-s', request.id, 'update', request.file]
      : ['-s', request.id, 'flash', request.partition, request.file];
    emit('Preflight passed: product, bootloader state and SHA-256 verified.');
    emit(extension === '.zip' ? 'Starting compatible fastboot factory ZIP update.' : 'Writing partition ' + request.partition + '.');
    const output = await this.run(tool('fastboot'), args, 900000);
    fs.appendFileSync(path.join(logDir, 'flash.log'),
      JSON.stringify({ time: new Date().toISOString(), device: request.id, product: reportedProduct,
        file: fileInfo.file, sha256: fileInfo.sha256, partition: extension === '.img' ? request.partition : 'factory-zip' }) + '\n');
    emit(output || 'Fastboot command returned successfully.');
    return { ok: true, product: reportedProduct, sha256: fileInfo.sha256, output };
  }
}

module.exports = { FlashEngine, partitions };
