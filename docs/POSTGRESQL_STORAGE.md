# JB RPE PostgreSQL persistence

The hosted JB RPE process requires `DATABASE_URL` and exits at startup if it is absent. Render injects the private PostgreSQL connection string through `render.yaml` using `fromDatabase`, so the service and database stay in the Singapore region.

## Stored state

`storage/postgres.js` uses the official `pg` client and creates `jb_rpe_state`, a PostgreSQL JSONB state record. It persists enrolled device records (including only SHA-256 hashes of agent tokens), recent event records, and queued/running/completed job records. Mutating API routes await persistence before reporting success. The server reloads this record during startup, so these records survive process restarts and redeployments.

The current implementation stores a serialized application state snapshot in one JSONB row. It is intended for a single JB RPE web-service instance and low-volume lab use; do not scale the service horizontally until the storage layer is upgraded to transactional per-entity tables and concurrency-safe job claiming. The server's in-memory maps are a request-time cache, not the durable source of truth.

## Local development

Set `DATABASE_URL` to a PostgreSQL connection string before running `npm start`. The hosted server intentionally refuses to start without it. Unit tests continue to use the in-memory test fixture unless a test explicitly supplies a store.

## Render free-tier warning

The initial `jb-rpe-db` instance was provisioned on Render's Free plan. Render reports that this database expires on **2027-01-01**. Upgrade or migrate it to a non-expiring paid database before that date. The app must not be described as permanently durable while using this temporary database. Render's free web service may also spin down while idle.
