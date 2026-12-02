# JB RPE — Authorized Remote Administration & Security Operations

Cross-platform defensive control-plane MVP for devices you own or are explicitly authorized to manage.

## Included in this release
- Responsive operations dashboard and public health/status endpoints.
- Authenticated device enrollment with a separate enrollment secret.
- Per-device random bearer tokens; only token hashes are held server-side.
- Device heartbeat and basic inventory: hostname, OS, architecture, uptime, memory, load average.
- Authenticated event ingestion, admin-only inventory/event reads, and device-token revocation.
- Node.js 20+ endpoint agent for Windows, macOS, and Linux.
- Four automated API tests.

## REA defensive security audit tools

The REA module adds local source-secret exposure scanning with redacted evidence, exact-host HTTPS scope validation, and an authentication-posture audit for MFA, cookie flags, rate limiting, session rotation, CSRF, password hashing, and recovery controls.

Examples:

```bash
node tools/rea_security_audit_cli.js scan .
node tools/rea_security_audit_cli.js auth-audit auth-controls.json
node tools/rea_security_audit_cli.js scope-check https://app.example.com/login app.example.com
npm test
```

See [REA security audit documentation](docs/REA_SECURITY_AUDIT.md). These utilities do not extract usable credentials, attempt logins, replay sessions, exploit remote systems, or execute remote commands.

## Remote-access integrations
- **RustDesk**: cross-platform remote desktop clients, including Windows, macOS, Linux, iOS, Android, and Web. Optional self-hosted RustDesk Server OSS supplies ID/signaling and relay services; advanced centralized management features are in Pro.
- **MeshCentral**: separate self-hosted endpoint-management console for supported Windows/Linux endpoints, including remote desktop, terminal, and file management. Secure it with HTTPS, MFA, and restricted administrator access.
- iPhone is a control/client device; it does not run this Node endpoint agent as a persistent background service.

## Configure and run
Set two different secrets in the hosting provider:
- `JB_RPE_API_TOKEN`: administrator bearer token.
- `JB_RPE_ENROLLMENT_TOKEN`: device enrollment token.

Optional:
- `PORT`: hosting platform port (default 3000).
- `DATA_DIR`: reserved for a future persistent adapter; this release stores data in memory.

Run locally:
```bash
npm test
JB_RPE_API_TOKEN='admin-secret' JB_RPE_ENROLLMENT_TOKEN='enrollment-secret' npm start
```
Open the dashboard and enter the admin token to see devices.

Enroll an endpoint (Node.js 20+):
```bash
export JB_RPE_URL='https://YOUR-JB-RPE-HOST'
export JB_RPE_ENROLLMENT_TOKEN='YOUR-ENROLLMENT-SECRET'
node agent/agent.js
```
On Windows PowerShell, set the same variables with `$env:JB_RPE_URL=...` and `$env:JB_RPE_ENROLLMENT_TOKEN=...`. The agent enrolls once, stores its device token in `~/.jb-rpe/agent.json` with restrictive permissions where supported, and sends a heartbeat every 60 seconds. Run it visibly while testing. Stop with Ctrl+C. Revoke a device in the dashboard before deleting its local state.

## Authenticated lab operations

The visible endpoint agent polls an authenticated job queue and supports allowlisted diagnostics, process/service inventory, bounded agent logs, and scoped workspace listing/reading/writing/deletion (6 KiB maximum). Workspace writes/deletions require explicit administrator approval; service start/stop/restart additionally requires an exact endpoint-local `JB_RPE_ALLOWED_SERVICES` allowlist. The dashboard exposes these operations with confirmation prompts. No arbitrary shell is accepted. See [lab remote operations](docs/LAB_REMOTE_OPERATIONS.md).

## API
- `GET /healthz`, `GET /api/status`
- `POST /api/agents/enroll` (enrollment token)
- `POST /api/agents/heartbeat` (per-device token)
- `GET /api/agents`, `DELETE /api/agents/:id` (admin token)
- `POST /api/agents/:id/jobs`, `GET /api/jobs` (admin token; allowlisted diagnostics)
- `GET /api/agents/jobs/next`, `POST /api/agents/jobs/:jobId/result` (enrolled agent token)
- `POST /api/events` (admin or enrolled agent token), `GET /api/events` (admin token)

## Security and limitations
The visible agent reports inventory and health and runs only the allowlisted operations documented above. Workspace writes/deletions and service controls are explicitly approved and constrained; service names must also be allowlisted locally. It does not accept arbitrary remote shell commands, capture keystrokes, collect credentials, hide itself, or install covert persistence. Interactive remote desktop/terminal remains delegated to visible, established tools such as RustDesk and MeshCentral.

This release uses in-memory storage; events and enrollment records reset when the service restarts. A persistent database/storage adapter is required before production use. Render Free services can spin down after 15 minutes idle, may restart, and have ephemeral filesystems; they do not guarantee 24/7 availability. Use an always-on host and durable storage for production.

## Tests
`npm test`


## JB RPE CEO Vault — defensive lab modules

The additive CEO Vault package provides:
- Redacted local source-secret scanning.
- Offline account-takeover risk simulations using synthetic events.
- Authentication/MFA/session-security posture audits.
- Endpoint remote-access threat telemetry detection.
- AES-256-GCM authenticated encryption helpers for evidence envelopes.

See [CEO Vault documentation](docs/CEO_VAULT.md). Run the tools with Node.js 20+:

```bash
node tools/ceo_vault.js secret-scan .
node tools/ceo_vault.js ato-sim lab-events.json
node tools/ceo_vault.js auth-audit auth-controls.json
node tools/ceo_vault.js remote-threat-audit endpoint-events.json
npm test
```

These modules are local/offline and defensive. They do not collect usable credentials, access real accounts, bypass third-party authentication, or provide covert remote execution.
