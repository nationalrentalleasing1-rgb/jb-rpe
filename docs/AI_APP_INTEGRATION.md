# Connecting JB RPE to AI applications

JB RPE exposes an authenticated JSON REST API. An AI application can integrate if it supports custom HTTP tools, OpenAPI actions, or a user-configured API connector.

## API contract

Use the repository root file openapi.yaml. The hosted API base URL is:

https://jb-rpe.onrender.com

The API is not a native extension for every AI app. Each client must support an HTTP/REST tool or connector. If an AI client supports OpenAPI import, import openapi.yaml and set the server URL to your deployed JB RPE host.

## Authentication

- Admin actions use Authorization: Bearer <JB_RPE_API_TOKEN>.
- Device enrollment uses Authorization: Bearer <JB_RPE_ENROLLMENT_TOKEN>.
- Enrolled endpoint requests use the unique device token returned once at enrollment.

Never put admin or enrollment secrets into public prompts, shared GPT instructions, browser JavaScript, or a public repository. Store them in the AI application's private connector secret store. Prefer a dedicated least-privilege token when the AI client supports it. Rotate credentials if they are exposed.

## Safe starter instruction for an AI client

You are connected to the JB RPE authorized operations API. Only manage devices explicitly assigned to this account. Start with GET /api/status and GET /api/agents. For diagnostics, queue only documented allowlisted commands. Never issue workspace writes, file deletion, or service actions unless the operator explicitly approves the exact target and operation. Do not attempt arbitrary shell execution, credential collection, authentication bypass, stealth, or covert surveillance. Report API results faithfully and never claim a task succeeded until its result is returned.

## Phone and PC

- On iPhone or Android, open the hosted dashboard in the browser to view and manage enrolled endpoints.
- On Windows, macOS, and Linux PCs, install Node.js 20+ and run agent/agent.js with JB_RPE_URL and JB_RPE_ENROLLMENT_TOKEN set.
- The endpoint agent is not a persistent iOS app. iPhone is the mobile control surface; a PC or supported server runs the endpoint agent.

## Availability

Render Free may sleep when idle. Neon Free compute may suspend while idle. Cold starts can therefore add delay. This is a free-tier lab configuration, not a 24/7 uptime guarantee.
