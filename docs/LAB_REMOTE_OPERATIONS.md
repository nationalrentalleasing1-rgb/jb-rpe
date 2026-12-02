# JB RPE Lab Remote Operations

This module provides authenticated, transparent remote diagnostics for enrolled lab endpoints.

## Supported diagnostic jobs

The administrator can queue only these commands:

- `hostname`
- `system_summary` — hostname, OS, release, architecture, uptime, memory totals, CPU count
- `disk_summary` — filesystem capacity for the agent user's home directory

The endpoint agent polls for jobs every 10 seconds and reports bounded JSON results. The server binds every job to one enrolled agent. Agent bearer tokens are random, stored server-side as SHA-256 hashes, and can be revoked from the admin inventory.

## API

Queue a diagnostic job:

```http
POST /api/agents/AGENT_ID/jobs
Authorization: Bearer JB_RPE_API_TOKEN
Content-Type: application/json

{"command":"system_summary"}
```

Read job status/results:

```http
GET /api/jobs
Authorization: Bearer JB_RPE_API_TOKEN
```

The agent-only routes are `GET /api/agents/jobs/next` and `POST /api/agents/jobs/JOB_ID/result`; they require the enrolled device token.

## Run

Use the existing enrollment steps in the main README. Keep the endpoint agent visible while testing. It runs as the current user and can be stopped with Ctrl+C or the operating system's normal service controls if installed as an approved service.

## Security boundary

This is not an unrestricted shell, file browser, surveillance tool, or covert RAT. No arbitrary command strings are accepted; no keystrokes, passwords, screenshots, microphone, camera, or browser sessions are collected. For interactive remote desktop, terminal, and file transfer, use a separately configured and user-visible remote administration product such as RustDesk or MeshCentral, with MFA and access restrictions.

Jobs and results are currently held in memory and are lost when the server restarts. Do not treat this as production-ready persistent job storage.
