'use strict';

const RULES = [
  { id: 'tls-verification-disabled', severity: 'critical', title: 'TLS certificate verification disabled', re: /rejectUnauthorized\\s*:\\s*false|NODE_TLS_REJECT_UNAUTHORIZED\\s*=\\s*['"]?0/i, fix: 'Enable certificate verification; do not disable TLS validation.' },
  { id: 'private-key-material', severity: 'critical', title: 'Private key material may be embedded', re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i, fix: 'Remove private keys from source and rotate any exposed key.' },
  { id: 'cloud-access-key', severity: 'critical', title: 'Cloud access key pattern detected', re: /\\bAKIA[0-9A-Z]{16}\\b/, fix: 'Revoke and rotate the key; load credentials from a secret manager.' },
  { id: 'hardcoded-password', severity: 'high', title: 'Possible hard-coded password', re: /(?:password|passwd|pwd)\\s*[:=]\\s*['"][^'"]{6,}['"]/i, fix: 'Use a secret manager or environment injection; never commit credentials.' },
  { id: 'wildcard-cors', severity: 'high', title: 'Wildcard CORS origin', re: /(?:Access-Control-Allow-Origin|origin)\\s*[:=]\\s*['"]\\*['"]/i, fix: 'Allow only explicitly trusted origins.' },
  { id: 'dynamic-eval', severity: 'high', title: 'Dynamic code evaluation', re: /\\beval\\s*\\(|new\\s+Function\\s*\\(/, fix: 'Avoid evaluating untrusted strings; use structured parsing or fixed dispatch.' },
  { id: 'http-endpoint', severity: 'medium', title: 'Unencrypted HTTP endpoint', re: /https?:\\/\\/(?!localhost|127\\.0\\.0\\.1)[^\\s'"<>]+/i, fix: 'Prefer HTTPS for network services and verify the destination.' },
  { id: 'disabled-mfa', severity: 'high', title: 'MFA appears disabled in configuration', re: /(?:mfa|twoFactor|two_factor)\\s*[:=]\\s*(?:false|['"]disabled['"])/i, fix: 'Require MFA for privileged and user accounts where supported.' }
];
const rank = { critical: 0, high: 1, medium: 2, low: 3, info: 4 };

function reviewText(content) {
  if (typeof content !== 'string' || !content.trim()) throw new TypeError('content must be non-empty text');
  if (Buffer.byteLength(content, 'utf8') > 65536) throw new RangeError('content exceeds 65536 bytes');
  const lines = content.split(/\\r?\\n/);
  const findings = [];
  for (let i = 0; i < lines.length; i++) {
    for (const rule of RULES) {
      if (!rule.re.test(lines[i])) continue;
      findings.push({
        id: rule.id, severity: rule.severity, title: rule.title,
        line: i + 1, evidence: redact(lines[i].trim().slice(0, 180)),
        remediation: rule.fix
      });
    }
  }
  findings.sort((a, b) => rank[a.severity] - rank[b.severity] || a.line - b.line);
  const counts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const finding of findings) counts[finding.severity]++;
  return { scannedLines: lines.length, findingCount: findings.length, counts, findings,
    note: 'Static pattern review only; findings require human validation and absence of findings does not prove safety.' };
}
function redact(line) {
  return line
    .replace(/(AKIA)[0-9A-Z]{16}/g, '$1[REDACTED]')
    .replace(/(-----BEGIN )[^-]*(PRIVATE KEY-----)/g, '$1[REDACTED]$2')
    .replace(/((?:password|passwd|pwd)\\s*[:=]\\s*['"])[^'"]+(['"])/ig, '$1[REDACTED]$2');
}
module.exports = { reviewText, RULES: RULES.map(({ id, severity, title, fix }) => ({ id, severity, title, remediation: fix })) };
