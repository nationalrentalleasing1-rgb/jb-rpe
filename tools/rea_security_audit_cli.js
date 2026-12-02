'use strict';
const fs = require('node:fs');
const { scanSecrets, validateTargetScope, auditAuthConfig } = require('./rea_security_audit');

function usage() {
  console.error('Usage:');
  console.error('  node tools/rea_security_audit_cli.js scan <directory>');
  console.error('  node tools/rea_security_audit_cli.js auth-audit <config.json>');
  console.error('  node tools/rea_security_audit_cli.js scope-check <https-url> <authorized-host> [authorized-host ...]');
  process.exitCode = 2;
}
function main(args) {
  const [command, first, ...rest] = args;
  if (command === 'scan' && first) return scanSecrets(first);
  if (command === 'auth-audit' && first) return auditAuthConfig(JSON.parse(fs.readFileSync(first, 'utf8')));
  if (command === 'scope-check' && first && rest.length) return validateTargetScope(first, rest);
  usage();
  return null;
}
try {
  const result = main(process.argv.slice(2));
  if (result) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
    if (result.findingCount > 0 || result.passed === false) process.exitCode = 1;
  }
} catch (error) {
  console.error('REA audit error:', error.message);
  process.exitCode = 1;
}
