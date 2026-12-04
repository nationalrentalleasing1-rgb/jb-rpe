# JB RPE Lab Remote Operations

The endpoint agent performs visible, authenticated operations on enrolled devices. It polls the server every 10 seconds for jobs. It does not run arbitrary shell strings.

## Dashboard operations

For each enrolled endpoint, choose an operation and press Run:

- System summary: hostname, OS, architecture, uptime, memory, CPU count.
- Disk summary: capacity and available space for the agent user's home volume.
- Process summary: process names/PIDs (Windows tasklist or POSIX ps).
- Service summary: service inventory only (Windows sc query, macOS launchctl list, Linux systemctl list-units).
- Agent logs: last 100 lines of the agent's own local operational log.
- Workspace files: list up to 30 regular files in the configured workspace.
- Read workspace file: read one regular file up to 6 KiB, relative to the workspace root.
- Write workspace file: write administrator-approved text up to 6 KiB to a workspace-relative path.
- Delete workspace file: permanently delete one administrator-approved regular file within the workspace.
- Service action: start, stop, or restart an exact service name configured in the endpoint's `JB_RPE_ALLOWED_SERVICES` allowlist. The dashboard requires an explicit confirmation.

## Workspace boundaries

Set `JB_RPE_WORKSPACE` on the endpoint to a dedicated directory. The default is `~/JB-RPE-Workspace`. Workspace operations reject absolute paths, parent traversal, backslashes, symlink components, non-regular files, and files larger than 6 KiB. Writes and deletions require an administrator approval flag; service actions additionally require the exact service to be allowlisted locally on the endpoint. Use a dedicated workspace and avoid placing secrets, browser profiles, password stores, or private keys there. Avoid placing secrets, browser profiles, password stores, or private keys in the workspace.

## Endpoint configuration

- `JB_RPE_URL`: HTTPS URL of the deployed JB RPE server.
- `JB_RPE_ENROLLMENT_TOKEN`: enrollment secret, needed only for first enrollment.
- `JB_RPE_AGENT_HOME`: optional local directory for device token and agent log.
- `JB_RPE_WORKSPACE`: optional scoped file workspace.

The device token is saved under the agent home directory with restrictive permissions where supported. The agent is visible and can be stopped with Ctrl+C or the operating system service manager if an administrator deliberately installs it as a service.

## API

- `POST /api/agents/:id/jobs` — admin token; enqueue one allowlisted operation.
- `GET /api/agents/jobs/next` — enrolled device token; fetch that device's next job.
- `POST /api/agents/jobs/:jobId/result` — enrolled device token; submit a result belonging to that device.
- `GET /api/jobs` — admin token; review queued, running, completed, and failed jobs.

Jobs are scoped to the enrolled device ID. A device cannot fetch another device's job or submit its result. Results are limited to 8 KiB. Endpoint results with `ok: false` are recorded as `failed` with a sanitized failure message; successful or legacy results are recorded as `completed`. With PostgreSQL configured, job state and results are persisted in the JSONB snapshot and restored at startup. Without a store (test/isolated mode), state is in memory and is lost on restart. On startup, interrupted read-only jobs are re-queued up to three attempts. Workspace writes/deletes and service actions are never automatically retried; interrupted operations are marked failed for operator review. Read-only retries can repeat a query after an ambiguous network failure, so use them only for diagnostics.

## Finding ingestion

An enrolled endpoint may submit a confirmed finding to `POST /api/agents/:id/findings` using its device token. Include title, severity, asset, description, remediation, verification (`status: confirmed`, method `manual_review`, `reproducible_check`, or `authorized_scanner`), and evidence. The server rejects unconfirmed or incomplete submissions, redacts common token/password patterns from evidence, encrypts the finding in the CEO Vault, and records a `finding_ingested` audit entry. Both `JB_RPE_VAULT_TOKEN` and `JB_RPE_VAULT_KEY` must be configured; ingestion fails closed otherwise. The endpoint validates the submitted confirmation and evidence fields; it does not independently reproduce the security test.

## Deliberate limits

This module does not provide arbitrary shell execution, hidden installation, stealth persistence, keystroke capture, credential collection, or covert file access. Service controls are deliberately limited to exact locally allowlisted names. Workspace writes and deletions are destructive and must be explicitly approved in the dashboard. Use a separately administered, visible remote-support product for interactive desktop sessions.
