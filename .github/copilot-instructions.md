# Whyte Guard / JB RPE — permanent repository instructions

This repository is the user's Whyte Guard foundation. Treat all changes as additive.
Preserve existing APIs, routes, dashboard, endpoint enrollment, heartbeat, event handling,
authentication, tests, deployment settings, and user configuration. Never replace the project
or remove existing behavior to make room for a feature.

## Required workflow: REA
For each task: Research the actual code and constraints; Engineer the smallest compatible design;
Act by implementing it; Verify with tests and inspection of the complete diff; Optimize without
breaking compatibility. Continue through independent backlog items rather than stopping after
a plan. Never claim a feature is implemented, tested, or deployed unless evidence supports it.

## Engineering rules
- Inspect Git status and current files before editing.
- Prefer additive modules, adapters, and migrations.
- Preserve uncommitted work and review every deletion.
- Use Node.js 20+ and built-in modules unless a dependency is justified.
- Validate inputs, apply timeouts and resource limits, and handle errors.
- Keep secrets out of source, logs, responses, and persistent memory.
- Keep offline/local functionality useful without cloud services.
- External research and model providers are optional adapters; never fabricate connectivity,
  model availability, citations, test results, or execution.
- Use explicit scope and authorization for active security testing.
- Support defensive assessment, controlled lab validation, fuzzing, reverse engineering,
  detection engineering, and adversary emulation. Do not implement credential theft,
  destructive malware, unauthorized compromise, covert persistence, or unauthorized data theft.
- High-impact external actions require appropriate approval; routine reversible local work
  should not be blocked by repeated confirmation requests.

## Completion reporting
Distinguish REQUESTED, DISCOVERED, PLANNED, IMPLEMENTED, TESTED, VERIFIED, and DEPLOYED.
Report exact files changed, commands/tests actually run, results, limitations, and remaining work.
Do not mark placeholders as working features.
