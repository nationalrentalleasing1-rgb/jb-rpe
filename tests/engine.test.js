'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { FlashEngine, partitions } = require('../src/flash-engine');

test('partition allowlist contains common Android boot and system partitions', () => {
  assert.ok(partitions.has('boot'));
  assert.ok(partitions.has('vendor_boot'));
  assert.ok(partitions.has('recovery'));
  assert.equal(partitions.has('arbitrary'), false);
});

test('fastboot product parser accepts standard fastboot output formats', () => {
  const engine = new FlashEngine();
  assert.equal(engine.extractFastbootValue('(bootloader) product: avicii', 'product'), 'avicii');
  assert.equal(engine.extractFastbootValue('product: bluejay', 'product'), 'bluejay');
  assert.equal(engine.extractFastbootValue('FAILED (unknown variable)', 'product'), null);
});

test('unlock parser input is strict and unknown state stays locked', () => {
  const engine = new FlashEngine();
  assert.equal(engine.extractFastbootValue('(bootloader) unlocked: yes', 'unlocked'), 'yes');
  assert.equal(engine.extractFastbootValue('(bootloader) unlocked: no', 'unlocked'), 'no');
  assert.equal(engine.extractFastbootValue('FAILED (unknown variable)', 'unlocked'), null);
});

test('no FRP bypass or security-lock removal commands are implemented', () => {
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
