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

## API
- `GET /healthz`, `GET /api/status`
- `POST /api/agents/enroll` (enrollment token)
- `POST /api/agents/heartbeat` (per-device token)
- `GET /api/agents`, `DELETE /api/agents/:id` (admin token)
- `POST /api/events` (admin or enrolled agent token), `GET /api/events` (admin token)

## Security and limitations
The agent reports inventory and health only. It does not accept remote shell commands, capture keystrokes, collect credentials, hide itself, or install covert persistence. Interactive remote desktop/terminal/file-management is delegated to visible, established tools such as RustDesk and MeshCentral.

This release uses in-memory storage; events and enrollment records reset when the service restarts. A persistent database/storage adapter is required before production use. Render Free services can spin down after 15 minutes idle, may restart, and have ephemeral filesystems; they do not guarantee 24/7 availability. Use an always-on host and durable storage for production.

## Tests
`npm test`

## V7.4 account operations (feature branch)
The additive account-operations slice adds an authenticated inventory API and dashboard panel for accounts the operator owns or administers. It stores provider account identifiers and metadata only; it does not store passwords, create accounts at third-party providers, defeat CAPTCHA/MFA/identity checks, or perform external account takeover.

- `GET /api/accounts/platforms` — list platform adapter capability descriptors.
- `POST /api/accounts` — create a local account record; requires admin auth and `ownerConfirmed: true`, plus `platform`, `displayName`, and `providerAccountId`.
- `GET /api/accounts` and `GET /api/accounts/:id` — read account inventory (admin auth).
- `PATCH /api/accounts/:id` — update local metadata and security status (admin auth).
- `POST /api/accounts/:id/verification` — record a verification workflow state; setting `verified` requires `humanAttested: true`.
- `POST /api/accounts/:id/findings` — attach a security finding to an account record.
- `DELETE /api/accounts/:id` — remove the local JB RPE record only; it does not delete the provider account.

Storage remains in-memory in this MVP and resets on restart. Provider-specific account provisioning, durable storage, and external OAuth/API adapters are not implemented by this slice.
