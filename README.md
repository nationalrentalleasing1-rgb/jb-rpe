# JB RPE — Defensive Security Operations

A deployable defensive monitoring service for systems you own or are explicitly authorized to assess.

## Included
- Responsive operations dashboard
- Health endpoint: `GET /healthz`
- Aggregate status: `GET /api/status`
- Authenticated event ingestion: `POST /api/events`
- Authenticated event retrieval: `GET /api/events`
- Bounded in-memory event buffer (500 events)
- Severity and event-type validation

## Run locally
Requires Node.js 20+. Run `npm start`, then open http://localhost:3000. Set `JB_RPE_API_TOKEN` before sending events.

## Send a test event
```bash
curl -X POST http://localhost:3000/api/events \
  -H "Authorization: Bearer $JB_RPE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"type":"test","severity":"info","source":"lab-host","message":"Authorized test event"}'
```

Allowed types: `heartbeat`, `auth_failure`, `suspicious_login`, `malware_alert`, `policy_violation`, `system_health`, `test`. Allowed severities: `info`, `low`, `medium`, `high`, `critical`.

## Deploy
Node web service; build `npm install`; start `npm start`; set `JB_RPE_API_TOKEN` to a long random secret; health check `/healthz`.

## Limitations
This initial release stores events in memory; events are lost on restart or redeploy. Add a database for durable incident records. Free web hosting can sleep or impose usage limits and does not guarantee continuous 24/7 uptime. Always-on workers and durable storage generally require paid hosting or a provider with an explicit always-on free guarantee.

## Security boundary
For authorized defensive monitoring and controlled lab testing only. It intentionally excludes credential/OTP theft, covert keylogging, stealth persistence, and unauthorized device control. Do not submit secrets or personal data in event metadata.
