'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scanSecrets, validateTargetScope, auditAuthConfig, redact } = require('../tools/rea_security_audit');

test('secret scanner finds tokens but redacts values', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-rpe-rea-'));
  try {
    fs.writeFileSync(path.join(dir, 'app.js'), 'const api_key = "super-secret-value-123";\nconst safe = true;\n');
    const result = scanSecrets(dir);
    assert.equal(result.findingCount, 1);
    assert.match(result.findings[0].evidence, /REDACTED/);
    assert.doesNotMatch(result.findings[0].evidence, /super-secret-value/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('scanner skips dependency directories', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jb-rpe-rea-'));
  try {
    fs.mkdirSync(path.join(dir, 'node_modules'));
    fs.writeFileSync(path.join(dir, 'node_modules', 'leak.js'), 'const token = "super-secret-value-123";');
    assert.equal(scanSecrets(dir).findingCount, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('scope allows exact authorized HTTPS host only', () => {
  assert.equal(validateTargetScope('https://app.example.com/login', ['app.example.com']).allowed, true);
  assert.throws(() => validateTargetScope('https://evil.example/login', ['app.example.com']), /outside/);
  assert.throws(() => validateTargetScope('http://app.example.com', ['app.example.com']), /HTTPS/);
  assert.throws(() => validateTargetScope('https://*.example.com', ['*.example.com']), /wildcards/);
});

test('auth configuration audit reports missing controls', () => {
  const result = auditAuthConfig({ secureCookies: true, httpOnlyCookies: true });
  assert.equal(result.passed, false);
  assert.ok(result.findings.some(x => x.rule === 'mfaEnforced'));
  assert.equal(auditAuthConfig({ secureCookies:true,httpOnlyCookies:true,sameSiteCookies:true,mfaEnforced:true,loginRateLimiting:true,sessionRotation:true,csrfProtection:true,strongPasswordHashing:true,recoveryFlowProtected:true }).passed, true);
});

test('redaction never returns a recognized token value', () => {
  assert.doesNotMatch(redact('AKIA1234567890ABCDEF'), /AKIA1234567890ABCDEF/);
});
