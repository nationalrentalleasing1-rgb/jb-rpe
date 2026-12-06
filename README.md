# JB RPE — Authorized Operations Agent

JB RPE is a portable, self-hostable control plane for devices you own or are explicitly authorized to manage. It provides a browser dashboard, a JSON HTTP API, and a visible Node.js endpoint agent.

## Supported use

- **PC endpoints:** Windows, macOS, and Linux with Node.js 20+.
- **Phone control:** open the hosted dashboard in Safari/Chrome on iPhone or Android. A phone can administer enrolled endpoints through the web dashboard.
- **AI-app integration:** any AI client that can call authenticated HTTP/REST tools can integrate through the JSON API. This is not a claim of native plug-ins for every AI app. An MCP adapter is a separate integration layer; this repository currently exposes REST.
- **iPhone endpoint agent:** iOS does not run this Node.js agent as a persistent background service. Use the phone as a control surface; run the endpoint agent on a PC or supported server.

## Features

- Separate admin and enrollment bearer tokens; unique per-device tokens are stored as hashes.
- Heartbeats and device inventory.
- Authenticated event ingestion, inventory, event history, revocation, and job queue with explicit completed/failed result states, bounded restart recovery for read-only jobs, and PostgreSQL snapshot persistence.
- Allowlisted diagnostics: hostname, system, disk, process, service, and agent-log summaries.
- Scoped workspace listing/read/write/delete, with explicit approval for mutations.
- Service start/stop/restart only for exact locally allowlisted service names and with explicit approval.
- PostgreSQL JSONB snapshot persistence.
- Confirmed endpoint security-finding ingestion into the encrypted CEO Vault with evidence redaction and audit logging.
- Synthetic OTP Lab: local simulated SMS inbox, encrypted test-message capture, OTP expiry, replay rejection, bounded attempt lockout, HMAC audit verification, and a single-operator Telegram command interface. It does not access carrier SMS or third-party messages.
- CEO Vault: encrypted PostgreSQL-persisted lab records, separate vault bearer token, metadata-only search, explicit audited reveal, deletion, ciphertext-only backup/restore, and keyed HMAC audit-chain verification. Also includes redacted local secret scanning, synthetic ATO risk simulation, authentication posture audit, and remote-access threat telemetry checks.

## Deploy on Render + Neon

1. Configure PostgreSQL and set the DATABASE_URL secret on the Render service. Use a Neon connection string for the jb_rpe_app role, database neondb, and keep SSL enabled.
2. The Render Blueprint generates JB_RPE_API_TOKEN and JB_RPE_ENROLLMENT_TOKEN as separate secrets.
3. After merging PR #12, deploy the rea-ceo-vault branch. The server refuses to start without DATABASE_URL.
4. Configure separate private secrets JB_RPE_VAULT_TOKEN and JB_RPE_VAULT_KEY as described in docs/SECURE_VAULT_OPERATIONS.md. The vault remains locked until both are configured.
5. Verify GET /healthz and GET /api/status; status should report PostgreSQL storage.
6. Keep the admin, enrollment, and vault tokens and the vault encryption key private. The enrollment token is used only to enroll new endpoints.

Optional Telegram settings: JB_RPE_TELEGRAM_BOT_TOKEN, JB_RPE_TELEGRAM_CHAT_ID, and JB_RPE_TELEGRAM_WEBHOOK_SECRET enable the single-operator synthetic OTP lab bot. See docs/OTP_LAB.md.

The server creates public.jb_rpe_state if it does not exist. The application role needs USAGE on schema public and SELECT/INSERT/UPDATE/DELETE on that table.

## BIG PICKLE AI command centre

The mobile dashboard includes authenticated AI chat at `POST /api/ai/chat`. In Render, add these server-side environment variables:

- `GROQ_API_KEY` — required Groq API key; never put it in browser code or commit it.
- `GROQ_MODEL` — optional model override; default `openai/gpt-oss-120b`.
- `GROQ_BASE_URL` — optional OpenAI-compatible API base; default `https://api.groq.com/openai/v1`.

The browser sends chat requests using the admin bearer token. The provider key remains on the server. Chat history is held in the current browser tab only; it is not written to the CEO Vault. The service returns HTTP 503 until `GROQ_API_KEY` is configured.

## Run a PC endpoint

Install Node.js 20+ and clone this repository. In a terminal:

```bash
npm install
```

Set these environment variables before launching:

- JB_RPE_URL=https://YOUR-JB-RPE-HOST
- JB_RPE_ENROLLMENT_TOKEN=YOUR-ENROLLMENT-TOKEN

Windows PowerShell:

```powershell
$env:JB_RPE_URL = "https://YOUR-JB-RPE-HOST"
$env:JB_RPE_ENROLLMENT_TOKEN = "YOUR-ENROLLMENT-TOKEN"
node .\agent\agent.js
```

macOS/Linux:

```bash
export JB_RPE_URL="https://YOUR-JB-RPE-HOST"
export JB_RPE_ENROLLMENT_TOKEN="YOUR-ENROLLMENT-TOKEN"
node agent/agent.js
```

The agent enrolls once, stores its device token under ~/.jb-rpe/agent.json, sends a heartbeat every 60 seconds, and polls the approved job queue. Run it visibly; stop with Ctrl+C. Revoke a device from the dashboard before retiring it.

## API surface

- GET /healthz, GET /api/status
- POST /api/agents/enroll — enrollment token
- POST /api/agents/heartbeat — device token
- GET /api/agents, DELETE /api/agents/:id — admin token
- POST /api/agents/:id/jobs, GET /api/jobs — admin token
- POST /api/agents/:id/findings — matching device token or admin token; requires configured vault
- GET /api/agents/jobs/next, POST /api/agents/jobs/:jobId/result — device token
- POST /api/events — admin or device token; GET /api/events — admin token

See docs/OTP_LAB.md, docs/LAB_REMOTE_OPERATIONS.md, docs/CEO_VAULT.md, docs/SECURE_VAULT_OPERATIONS.md, docs/POSTGRESQL_STORAGE.md, and docs/OWASP_ZAP_INTEGRATION.md for the authorized ZAP report submission workflow.

## Security boundaries

The endpoint agent does not provide arbitrary shell execution, credential extraction, real-account takeover, authentication bypass against third parties, stealth, covert surveillance, or hidden persistence. It performs visible, allowlisted operations only. Remote desktop should use a separate transparent product such as RustDesk or MeshCentral.

## Reliability

Render Free web services can spin down while idle, so they are not guaranteed to be continuously online. Neon Free compute may suspend when idle and resume on demand. This is suitable for a low-volume lab but does not guarantee 24/7 low-latency availability. Use paid always-on compute for production uptime.

## Test

```bash
npm test
```

The CI workflow runs the test suite on pushes to main and rea-ceo-vault.
