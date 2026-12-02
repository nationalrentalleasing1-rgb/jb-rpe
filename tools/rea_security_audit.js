'use strict';

// REA defensive assessment primitives. No credential extraction, login attempts,
// session replay, exploitation, or remote execution is performed by this module.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SECRET_PATTERNS = [
  { id: 'private-key', severity: 'critical', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g },
  { id: 'aws-access-key', severity: 'high', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { id: 'github-token', severity: 'high', re: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g },
  { id: 'slack-token', severity: 'high', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { id: 'generic-secret-assignment', severity: 'medium', re: /\b(?:api[_-]?key|access[_-]?token|client[_-]?secret|password|passwd)\b\s*[:=]\s*["'][^"']{8,}["']/gi }
];
const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', '.next', 'coverage']);
const TEXT_EXTENSIONS = new Set(['.js','.cjs','.mjs','.ts','.tsx','.jsx','.py','.go','.rb','.php','.java','.kt','.cs','.json','.yml','.yaml','.toml','.ini','.env','.conf','.config','.sh','.ps1','.md','.txt']);
const sha = value => crypto.createHash('sha256').update(value).digest('hex');

function redact(line, patterns = SECRET_PATTERNS) {
  let out = line;
  for (const p of patterns) out = out.replace(p.re, '[REDACTED]');
  return out.slice(0, 240);
}

function scanSecrets(root, options = {}) {
  const base = path.resolve(root);
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) throw new Error('Scan root must be an existing directory');
  const maxFiles = Math.min(Math.max(Number(options.maxFiles) || 3000, 1), 10000);
  const maxBytes = Math.min(Math.max(Number(options.maxFileBytes) || 1024 * 1024, 1024), 5 * 1024 * 1024);
  const findings = [];
  let scannedFiles = 0, skippedFiles = 0;
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (scannedFiles + skippedFiles >= maxFiles) return;
      if (entry.isSymbolicLink()) { skippedFiles++; continue; }
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { if (!SKIP_DIRS.has(entry.name)) walk(full); continue; }
      if (!entry.isFile() || !TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) { skippedFiles++; continue; }
      const stat = fs.statSync(full);
      if (stat.size > maxBytes) { skippedFiles++; continue; }
      const data = fs.readFileSync(full, 'utf8');
      if (data.includes('\u0000')) { skippedFiles++; continue; }
      scannedFiles++;
      const lines = data.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        for (const p of SECRET_PATTERNS) {
          p.re.lastIndex = 0;
          if (p.re.test(lines[i])) {
            findings.push({ rule: p.id, severity: p.severity, file: path.relative(base, full).split(path.sep).join('/'), line: i + 1, evidence: redact(lines[i]), fingerprint: sha(p.id + ':' + lines[i]).slice(0, 16) });
            break;
          }
        }
      }
    }
  }
  walk(base);
  return { root: base, scannedFiles, skippedFiles, findingCount: findings.length, findings };
}

function normalizeHost(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw || raw.includes('*') || raw.includes('/') || raw.includes('@')) throw new Error('Scope entries must be exact hostnames without wildcards or paths');
  const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Scope entries must be HTTPS hostnames only');
  return url.hostname.toLowerCase();
}

function validateTargetScope(target, allowedHosts) {
  if (!Array.isArray(allowedHosts) || allowedHosts.length === 0) throw new Error('At least one explicitly authorized hostname is required');
  const allow = new Set(allowedHosts.map(normalizeHost));
  const url = new URL(String(target));
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Only credential-free HTTPS targets are allowed');
  const host = url.hostname.toLowerCase();
  if (!allow.has(host)) throw new Error('Target is outside the explicitly authorized hostname scope');
  return { allowed: true, hostname: host, url: url.origin + url.pathname };
}

function auditAuthConfig(config = {}) {
  const checks = [
    ['secureCookies', 'high', 'Session cookies must require HTTPS (Secure).'],
    ['httpOnlyCookies', 'high', 'Session cookies must be inaccessible to browser scripts (HttpOnly).'],
    ['sameSiteCookies', 'medium', 'Set an explicit SameSite cookie policy.'],
    ['mfaEnforced', 'high', 'Enforce MFA for privileged and sensitive accounts.'],
    ['loginRateLimiting', 'high', 'Rate-limit authentication attempts and apply progressive delays.'],
    ['sessionRotation', 'high', 'Rotate session identifiers after login and privilege changes.'],
    ['csrfProtection', 'high', 'Protect state-changing cookie-authenticated requests against CSRF.'],
    ['strongPasswordHashing', 'high', 'Use a modern password hash such as Argon2id, scrypt, or bcrypt.'],
    ['recoveryFlowProtected', 'medium', 'Protect account recovery with expiring, single-use challenges and notifications.']
  ];
  const findings = checks.filter(([key]) => config[key] !== true).map(([rule,severity,message]) => ({ rule, severity, message }));
  return { passed: findings.length === 0, checked: checks.length, findingCount: findings.length, findings };
}

module.exports = { scanSecrets, validateTargetScope, auditAuthConfig, redact };
