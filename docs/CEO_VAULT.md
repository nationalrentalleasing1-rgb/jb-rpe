# JB RPE CEO Vault — Defensive Lab Modules

This module is an additive, local-first set of security checks. It is designed for synthetic exercises, source-code hygiene, and telemetry from devices you own or are authorized to administer.

## Tools

### 1. Secret exposure scan
```bash
node tools/ceo_vault.js secret-scan .
```
Scans text files (skipping common dependency/build directories), reports file and line, and never prints the matched secret value. Treat findings as sensitive; rotate exposed credentials and remove them from history where appropriate.

### 2. Synthetic account-takeover risk simulation
Create a JSON file containing only synthetic events:
```json
[
  { "type": "impossible_travel" },
  { "type": "mfa_denied_burst" },
  { "type": "new_device" }
]
```
Run:
```bash
node tools/ceo_vault.js ato-sim lab-events.json
```
Supported event types: `new_device`, `impossible_travel`, `mfa_denied_burst`, `password_reset_unusual`, `session_reuse_anomaly`, `known_device`. This is an offline scoring simulation; it does not sign in, steal credentials, replay sessions, or access real accounts.

### 3. Authentication posture audit
Provide a JSON object with boolean controls:
```json
{
  "mfa_enforced": true,
  "secure_cookies": true,
  "same_site_cookies": true,
  "rate_limiting": true,
  "session_rotation": true,
  "csrf_protection": true,
  "strong_password_hashing": true,
  "recovery_protection": true
}
```
Run `node tools/ceo_vault.js auth-audit auth-controls.json`. The audit evaluates declared configuration; it does not attempt authentication bypasses.

### 4. Remote-access threat telemetry audit
Provide an array of endpoint events and run:
```bash
node tools/ceo_vault.js remote-threat-audit endpoint-events.json
```
Recognized indicators include hidden process execution, unapproved persistence, unsigned remote tools, unexpected outbound connections, credential-store access, and disabled security controls. This is detection-only; no stealth, persistence installation, or remote command execution is included.

### 5. Encrypted evidence envelope
The module exports `sealVault(data, key)` and `openVault(envelope, key)` for AES-256-GCM authenticated encryption. Supply a high-entropy key of at least 32 bytes from a secret manager or environment variable. Never commit keys or decrypted evidence. The helper is now integrated with the PostgreSQL-backed Secure Vault API and CEO dashboard on the rea-secure-vault branch. See docs/SECURE_VAULT_OPERATIONS.md for deployment, access, recovery, and limitations.

## Tests

Run `npm test`. The tests cover redaction, synthetic scoring, posture checks, telemetry detection, and authenticated encryption.

## Safety and deployment notes

- Run assessments only on repositories, systems, and endpoint telemetry you own or have explicit authorization to assess.
- The secret scanner reads local files; it does not transmit findings.
- The ATO simulator accepts synthetic event labels only.
- Remote administration should remain visible, authenticated, scoped, and auditable through established tools.
- These modules do not implement credential theft, real-account takeover, third-party authentication bypass, covert RAT behavior, or stealthy remote execution.
