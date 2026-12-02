# Whyte Guard — JB RPE REA roadmap

## Current repository baseline
The existing application is a Node.js 20+ control plane with a responsive dashboard,
health/status endpoints, authenticated endpoint enrollment, per-device bearer tokens stored
as hashes, heartbeat/inventory reporting, event ingestion, admin-only inventory/event reads,
and device-token revocation. The endpoint agent reports host inventory and health. It does not
execute arbitrary remote commands. The server now persists agent records (token hashes only),
heartbeats, and the latest 500 events to an atomic JSON file under DATA_DIR. This is single-process
storage, not a shared database; durable host storage is still required.

## REA operating contract
1. Research: inspect repository state, requirements, dependencies, and actual environment.
2. Engineer: design compatible modules and explicit interfaces.
3. Act: implement working code, not just plans or placeholders.
4. Verify: run tests, inspect diffs, and check regression behavior.
5. Optimize: improve reliability, performance, and maintainability.

## Additive implementation backlog
- [x] Add permanent Copilot repository instructions.
- [x] Add REA roadmap and honest feature-status contract.
- [x] Add a dependency-free REA task pipeline primitive with tests.
- [x] Add dependency-free atomic JSON persistence and preserve existing API behavior.
- [ ] Add schema migrations, backup/restore, retention, and storage health checks.
- [ ] Add a specialist registry with typed capabilities and explicit permission profiles.
- [ ] Add local model adapters (Ollama/llama.cpp) with availability detection and offline mode.
- [ ] Add a local knowledge index and optional external research adapters with source provenance.
- [ ] Add scoped security assessment adapters and structured evidence/reporting.
- [ ] Add authenticated, job-scoped remote workers with cancellation, audit, and revocation.
- [ ] Add capability discovery, dependency/license checks, and health checks.
- [x] Existing GitHub Actions Node.js test workflow runs on pull requests; the initial REA test run passed. Persistence tests are now in the latest workflow run and awaiting its result.
- [ ] Add schema migrations, backup/restore, retention, and storage health checks.
- [ ] Add CI security checks and deployment verification.

## Legacy preservation contract
See [LEGACY_MODULE_PRESERVATION.md](./LEGACY_MODULE_PRESERVATION.md). Existing modules are preserved; unreviewed legacy functionality is inventoried and isolated from new operational paths rather than silently deleted or activated. Defensive authentication/MFA implementation testing is in scope; operational bypass and unauthorized account access are not.

## Security design
Use explicit target allowlists, rate/time/resource limits, non-destructive proof-of-impact,
audit records, cancellation, and human approval for high-impact external actions. Support
authorized reconnaissance, web/API assessment, configuration review, fuzzing in isolated labs,
reverse engineering, adversary emulation, and defensive detection validation. Do not add
credential theft, destructive malware, unauthorized account takeover, covert persistence,
or unauthorized exfiltration.

## Status vocabulary
REQUESTED → DISCOVERED → PLANNED → IMPLEMENTED → TESTED → VERIFIED → DEPLOYED.
A code file alone does not prove a feature works. Report only states supported by evidence.
