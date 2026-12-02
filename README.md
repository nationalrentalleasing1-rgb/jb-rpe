# JB RPE — Authorized Remote Administration & Security Operations

Cross-platform defensive control-plane for devices you own or are explicitly authorized to manage.

## Included
- Responsive operations dashboard and health/status endpoints.
- Authenticated device enrollment with a separate enrollment secret.
- Per-device random bearer tokens; only token hashes are held server-side.
- Device heartbeat and basic inventory: hostname, OS, architecture, uptime, memory, load average.
- Authenticated event ingestion, admin-only inventory/event reads, and device-token revocation.
- Optional durable JSON state with atomic replacement, restrictive file permissions, restart recovery, and fail-closed corruption handling.
- Node.js 20+ endpoint agent for Windows, macOS, and Linux.
- REA defensive source-secret scanning, exact-host HTTPS scope validation, and authentication-posture auditing.

## REA defensive security audit tools

```bash
node tools/rea_security_audit_cli.js scan .
node tools/rea_security_audit_cli.js auth-audit auth-controls.json
node tools/rea_security_audit_cli.js scope-check https://app.example.com/login app.example.com
npm test
```

See [REA security audit documentation](docs/REA_SECURITY_AUDIT.md). These utilities redact secret evidence and do not extract usable credentials, attempt logins, replay sessions, exploit remote systems, or execute remote commands.

## Configure and run

Set separate strong secrets in the hosting provider:
- `JB_RPE_API_TOKEN`: administrator bearer token.
- `JB_RPE_ENROLLMENT_TOKEN`: device enrollment token.
- `DATA_DIR`: **persistent writable directory** for `jb-rpe-state.json`. If omitted, the server remains in-memory and loses records on restart.

Example local setup:

```bash
export JB_RPE_API_TOKEN="$(openssl rand -hex 32)"
export JB_RPE_ENROLLMENT_TOKEN="$(openssl rand -hex 32)"
export DATA_DIR="./data"
npm test
npm start
```

Windows PowerShell:

```powershell
$env:JB_RPE_API_TOKEN = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:JB_RPE_ENROLLMENT_TOKEN = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$env:DATA_DIR = Join-Path $PWD "data"
npm test
npm start
```

The state file is written using a temporary file, fsync, and atomic rename. It contains hashed device tokens, not plaintext device tokens. Corrupt or unsupported state stops startup instead of silently erasing enrolled devices. Back up the state file securely and restrict access to its directory.

## Enroll an endpoint

Node.js 20+ is required on the endpoint. Use the HTTPS URL of the deployed dashboard:

```powershell
$env:JB_RPE_URL = "https://YOUR-JB-RPE-HOST"
$env:JB_RPE_ENROLLMENT_TOKEN = "YOUR-ENROLLMENT-SECRET"
node .\agent\agent.js
```

The agent enrolls once, stores its device token in `~/.jb-rpe/agent.json` with restrictive permissions where supported, and sends a health heartbeat every 60 seconds. Run it visibly while testing. Stop with Ctrl+C. Revoke the device in the dashboard before deleting its local state.

## API

- `GET /healthz`, `GET /api/status`
- `POST /api/agents/enroll` (enrollment token)
- `POST /api/agents/heartbeat` (per-device token)
- `GET /api/agents`, `DELETE /api/agents/:id` (admin token)
- `POST /api/events` (admin or enrolled agent token), `GET /api/events` (admin token)

## Remote-access integrations

- **RustDesk** provides visible remote desktop clients, including iOS and desktop platforms. Optional self-hosting uses RustDesk Server OSS.
- **MeshCentral** provides a separate self-hosted endpoint-management console for supported endpoints, including remote desktop, terminal, and file management.
- iPhone is a dashboard/control device; it does not run this Node endpoint agent as a persistent background service.

JB RPE's endpoint agent reports health and inventory only. It does not accept arbitrary remote shell commands, capture keystrokes, collect credentials, hide itself, or install covert persistence. Use visible, separately authenticated remote-access software for interactive support.

## Deployment notes

Configure `DATA_DIR` to a durable mounted volume on the host. Render Free services can spin down and have ephemeral filesystems; they do not guarantee 24/7 availability. A persistent volume or managed database and an always-on host are required for production reliability.

## Tests

`npm test` includes API authentication, enrollment, heartbeat, revocation, event validation, persistence across process restarts, and corrupt-state startup rejection.
