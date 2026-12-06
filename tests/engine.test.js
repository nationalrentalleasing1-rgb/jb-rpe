'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');\nconst path = require('node:path');
const { FlashEngine, partitions } = require('../src/flash-engine');

test('partition allowlist excludes arbitrary and user-data partitions', () => {
  for (const name of ['boot', 'vendor_boot', 'init_boot', 'recovery', 'dtbo', 'vbmeta', 'super']) {
    assert.ok(partitions.has(name), name);
  }
  assert.equal(partitions.has('arbitrary'), false);
  assert.equal(partitions.has('userdata'), false);
});

test('fastboot product parser accepts standard output formats', () => {
  const engine = new FlashEngine();
  assert.equal(engine.extractFastbootValue('(bootloader) product: avicii', 'product'), 'avicii');
  assert.equal(engine.extractFastbootValue('product: bluejay', 'product'), 'bluejay');
  assert.equal(engine.extractFastbootValue('FAILED (unknown variable)', 'product'), null);
});

test('unlock parser input remains strict and unknown state fails closed', () => {
  const engine = new FlashEngine();
  assert.equal(engine.extractFastbootValue('(bootloader) unlocked: yes', 'unlocked'), 'yes');
  assert.equal(engine.extractFastbootValue('(bootloader) unlocked: no', 'unlocked'), 'no');
  assert.equal(engine.extractFastbootValue('FAILED (unknown variable)', 'unlocked'), null);
  assert.equal(/^(yes|true)$/i.test(engine.extractFastbootValue('unlocked: no', 'unlocked') || ''), false);
});

test('device ID validation rejects command injection characters', () => {
  const engine = new FlashEngine();
  assert.doesNotThrow(() => engine.validId('ABC123.:-_'));
  assert.throws(() => engine.validId('ABC123; reboot'), /Invalid device ID/);
});

test('no FRP bypass or bootloader unlock commands are implemented', () => {
  const fs = require('node:fs');
  const source = fs.readFileSync(require.resolve('../src/flash-engine'), 'utf8');
  assert.doesNotMatch(source, /frp.{0,30}bypass|bypass.{0,30}frp|erase-frp/i);
  assert.doesNotMatch(source, /fastboot.{0,30}oem unlock|fastboot.{0,30}flashing unlock/i);
});

test('firmware SHA-256 is streamed and returned in lowercase hex', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const file = path.join(os.tmpdir(), 'jb-flash-test-' + process.pid + '.img');
  fs.writeFileSync(file, 'JB test firmware');
  try {
    const result = await new FlashEngine().inspect(file);
    assert.match(result.sha256, /^[a-f0-9]{64}$/);
    assert.equal(result.size, 16);
    assert.equal(result.format, '.img');
  } finally {
    fs.rmSync(file, { force: true });
  }
});

test('firmware inspection rejects missing paths and non-files', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const assertRejects = async fn => assert.rejects(fn, /Firmware file not found/);
  const engine = new FlashEngine();
  await assertRejects(() => engine.inspect(path.join(os.tmpdir(), 'jb-missing-' + process.pid)));
  await assert.rejects(() => engine.inspect(os.tmpdir()), /Firmware file not found/);
});
