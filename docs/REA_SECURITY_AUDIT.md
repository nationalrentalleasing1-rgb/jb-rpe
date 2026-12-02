# REA defensive security audit

These commands are local assessment utilities. They do not attempt logins, replay sessions, extract usable credentials, exploit remote systems, or execute commands on targets.

## Source secret exposure scan

```bash
node tools/rea_security_audit_cli.js scan .
```

The scanner searches common source/configuration text files, skips dependency/build directories and symlinks, and returns redacted evidence plus stable fingerprints. It never prints the matched secret value. Rotate any real exposed secret and remove it from repository history as appropriate.

## Authentication posture audit

Create a JSON file containing booleans for the controls you have verified:

```json
{
  "secureCookies": true,
  "httpOnlyCookies": true,
  "sameSiteCookies": true,
  "mfaEnforced": true,
  "loginRateLimiting": true,
  "sessionRotation": true,
  "csrfProtection": true,
  "strongPasswordHashing": true,
  "recoveryFlowProtected": true
}
```

Run:

```bash
node tools/rea_security_audit_cli.js auth-audit auth-controls.json
```

Only mark a control true after verifying the implementation and runtime configuration. The audit reports missing controls; it does not claim to prove that an application is secure.

## Explicit target scope check

```bash
node tools/rea_security_audit_cli.js scope-check https://app.example.com/login app.example.com
```

The target must use HTTPS and its exact hostname must appear in the supplied allowlist. Wildcards and credentials embedded in URLs are rejected. This is a local scope check, not a network scanner.

## Tests

```bash
npm test
```
