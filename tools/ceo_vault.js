#!/usr/bin/env node
'use strict';

// JB RPE CEO Vault: defensive, local-only security assessments.
// No credential collection, login attempts, session replay, or remote execution.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SECRET_PATTERNS = [
  ['private-key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  ['github-token', /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g],
  ['aws-access-key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['generic-assignment', /\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password)\s*[:=]\s*["'][^"']{8,}["']/gi]
];
const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', 'dist', 'coverage', '.next']);

function walkFiles(root, out = []) {
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    const full = path.join(root, ent.name);
    if (ent.isDirectory()) {
      if (!SKIP_DIRS.has(ent.name)) walkFiles(full, out);
    } else if (ent.isFile() && fs.statSync(full).size <= 2_000_000) out.push(full);
  }
  return out;
}

function scanSecrets(root) {
  const base = path.resolve(root);
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) throw new Error('Scan target must be an existing directory');
  const findings = [];
  for (const file of walkFiles(base)) {
    let content;
    try { content = fs.readFileSync(file, 'utf8'); } catch { continue; }
    if (content.includes('\u0000')) continue;
    for (const [kind, pattern] of SECRET_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(content))) {
        const line = content.slice(0, match.index).split('\n').length;
        findings.push({ kind, file: path.relative(base, file), line, evidence: '[REDACTED]' });
        if (match[0].length === 0) pattern.lastIndex++;
      }
    }
  }
  return { scannedFiles: walkFiles(base).length, findings };
}

function simulateAccountTakeover(events) {
  if (!Array.isArray(events)) throw new TypeError('events must be an array of synthetic lab events');
  const weights = { new_device: 15, impossible_travel: 30, mfa_denied_burst: 25, password_reset_unusual: 20, session_reuse_anomaly: 25, known_device: -10 };
  const scored = events.map((event) => {
    if (!event || typeof event.type !== 'string' || !(event.type in weights)) throw new Error('Unsupported synthetic event type');
    return { type: event.type, points: weights[event.type] };
  });
  const score = Math.max(0, Math.min(100, scored.reduce((n, e) => n + e.points, 0)));
  return { mode: 'synthetic-only', score, severity: score >= 70 ? 'high' : score >= 35 ? 'medium' : 'low', events: scored,
    recommendation: score >= 70 ? 'Revoke affected sessions in the lab, reset test credentials, and investigate the event timeline.' :
      score >= 35 ? 'Require step-up verification and review recent sign-in telemetry.' : 'Continue monitoring and retain the audit trail.' };
}

function auditAuthPosture(config) {
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw new TypeError('auth posture must be a JSON object');
  const checks = [
    ['mfa_enforced', 'MFA enforced'],
    ['secure_cookies', 'Secure and HttpOnly cookies'],
    ['same_site_cookies', 'SameSite cookie policy'],
    ['rate_limiting', 'Login rate limiting'],
    ['session_rotation', 'Session rotation after authentication'],
    ['csrf_protection', 'CSRF protection'],
    ['strong_password_hashing', 'Modern password hashing'],
    ['recovery_protection', 'Protected account recovery']
  ];
  const results = checks.map(([key, label]) => ({ key, label, pass: config[key] === true }));
  return { passed: results.filter(x => x.pass).length, total: results.length, checks: results,
    gaps: results.filter(x => !x.pass).map(x => x.label) };
}

function detectRemoteAccessThreats(events) {
  if (!Array.isArray(events)) throw new TypeError('events must be an array of endpoint telemetry events');
  const rules = [
    ['hidden_process', 'high', 'Unexpected hidden process execution'],
    ['unapproved_persistence', 'high', 'Unapproved startup or persistence change'],
    ['unsigned_remote_tool', 'medium', 'Unapproved or unsigned remote-access tool'],
    ['unexpected_outbound_connection', 'medium', 'Unexpected outbound connection'],
    ['credential_store_access', 'high', 'Unexpected credential-store access'],
    ['security_control_disabled', 'high', 'Security control disabled']
  ];
  const allowed = new Map(rules.map(r => [r[0], r]));
  const findings = [];
  for (const event of events) {
    if (!event || typeof event.type !== 'string') continue;
    const rule = allowed.get(event.type);
    if (rule) findings.push({ type: rule[0], severity: rule[1], description: rule[2], device: String(event.device || 'unknown').slice(0, 80), timestamp: String(event.timestamp || '').slice(0, 40) });
  }
  return { analyzedEvents: events.length, findings, high: findings.filter(x => x.severity === 'high').length };
}

function sealVault(data, key) {
  if (!key || Buffer.byteLength(key) < 32) throw new Error('JB_RPE_VAULT_KEY must contain at least 32 bytes');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', crypto.createHash('sha256').update(key).digest(), iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
  return { version: 1, algorithm: 'aes-256-gcm', iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: ciphertext.toString('base64') };
}
function openVault(envelope, key) {
  if (!key || Buffer.byteLength(key) < 32) throw new Error('JB_RPE_VAULT_KEY must contain at least 32 bytes');
  if (!envelope || envelope.version !== 1 || envelope.algorithm !== 'aes-256-gcm') throw new Error('Unsupported vault envelope');
  const decipher = crypto.createDecipheriv('aes-256-gcm', crypto.createHash('sha256').update(key).digest(), Buffer.from(envelope.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.data, 'base64')), decipher.final()]).toString('utf8'));
}

function main(argv) {
  const [command, target] = argv;
  if (command === 'secret-scan') {
    const result = scanSecrets(target || '.');
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.findings.length ? 1 : 0;
  } else if (command === 'auth-audit') {
    const result = auditAuthPosture(JSON.parse(fs.readFileSync(target, 'utf8')));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.gaps.length ? 1 : 0;
  } else if (command === 'ato-sim') {
    const events = JSON.parse(fs.readFileSync(target, 'utf8'));
    console.log(JSON.stringify(simulateAccountTakeover(events), null, 2));
  } else if (command === 'remote-threat-audit') {
    const events = JSON.parse(fs.readFileSync(target, 'utf8'));
    console.log(JSON.stringify(detectRemoteAccessThreats(events), null, 2));
  } else {
    console.error('Usage: node tools/ceo_vault.js <secret-scan|auth-audit|ato-sim|remote-threat-audit> <path>');
    process.exitCode = 2;
  }
}
if (require.main === module) {
  try { main(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 2; }
}
module.exports = { scanSecrets, simulateAccountTakeover, auditAuthPosture, detectRemoteAccessThreats, sealVault, openVault };
