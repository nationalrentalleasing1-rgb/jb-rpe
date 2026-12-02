'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scanSecrets, simulateAccountTakeover, auditAuthPosture, detectRemoteAccessThreats, sealVault, openVault } = require('../tools/ceo_vault');

test('secret scan reports redacted evidence only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-rpe-vault-'));
  try {
    fs.writeFileSync(path.join(dir, 'sample.js'), 'const x = "ghp_123456789012345678901234";');
    const result = scanSecrets(dir);
    assert.equal(result.findings.length, 1);
    assert.equal(result.findings[0].evidence, '[REDACTED]');
    assert.equal(JSON.stringify(result).includes('ghp_'), false);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('ATO simulator accepts synthetic events and scores risk', () => {
  const result = simulateAccountTakeover([{ type: 'impossible_travel' }, { type: 'mfa_denied_burst' }]);
  assert.equal(result.mode, 'synthetic-only');
  assert.equal(result.score, 55);
  assert.equal(result.severity, 'medium');
  assert.throws(() => simulateAccountTakeover([{ type: 'steal_password' }]));
});

test('authentication posture audit reports missing controls', () => {
  const result = auditAuthPosture({ mfa_enforced: true, secure_cookies: true });
  assert.equal(result.passed, 2);
  assert.equal(result.gaps.length, 6);
});

test('remote access telemetry flags suspicious endpoint events', () => {
  const result = detectRemoteAccessThreats([{ type: 'credential_store_access', device: 'lab-01' }, { type: 'ordinary_heartbeat' }]);
  assert.equal(result.findings.length, 1);
  assert.equal(result.high, 1);
});

test('vault encryption round-trips and authenticates data', () => {
  const key = '0123456789abcdef0123456789abcdef';
  const envelope = sealVault({ note: 'lab evidence' }, key);
  assert.deepEqual(openVault(envelope, key), { note: 'lab evidence' });
  envelope.data = Buffer.from('tampered').toString('base64');
  assert.throws(() => openVault(envelope, key));
});
