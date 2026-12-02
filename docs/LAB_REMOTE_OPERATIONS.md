# JB RPE Lab Remote Operations

The endpoint agent performs visible, authenticated, read-only operations on enrolled devices. It polls the server every 10 seconds for jobs. It does not run arbitrary shell strings.

## Dashboard operations

For each enrolled endpoint, choose an operation and press Run:

- System summary: hostname, OS, architecture, uptime, memory, CPU count.
- Disk summary: capacity and available space for the agent user's home volume.
- Process summary: process names/PIDs (Windows tasklist or POSIX ps).
- Service summary: service inventory only (Windows sc query, macOS launchctl list, Linux systemctl list-units).
- Agent logs: last 100 lines of the agent's own local operational log.
- Workspace files: list up to 100 regular files in the configured workspace.
- Read workspace file: read one regular file up to 8 KiB, relative to the workspace root.

## Workspace boundaries

Set `JB_RPE_WORKSPACE` on the endpoint to a dedicated directory. The default is `~/JB-RPE-Workspace`. File reads reject absolute paths, parent traversal, backslashes, symlink escapes, non-regular files, and files larger than 8 KiB. The agent never reads outside this workspace through this operation. Avoid placing secrets, browser profiles, password stores, or private keys in the workspace.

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
- `GET /api/jobs` — admin token; review queued and completed jobs.

Jobs are scoped to the enrolled device ID. A device cannot fetch another device's job or submit its result. Results are limited to 8 KiB. Job state is currently in memory and is lost when the server restarts.

## Deliberate limits

This module does not provide arbitrary shell execution, service start/stop, hidden installation, stealth persistence, keystroke capture, credential collection, or covert file access. Process and service inventories are read-only. Use a separately administered, visible remote-support product for interactive desktop sessions.
