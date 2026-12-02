# Legacy Module Preservation and Safe Integration

## Purpose

Whyte Guard is developed additively on the existing JB RPE foundation. Existing files,
history, interfaces, and legacy modules are preserved unless the repository owner explicitly
requests a change. A security review is not permission to delete or silently rewrite legacy code.

## Preservation contract

- Do not delete, rename, overwrite, or rewrite legacy modules as part of routine feature work.
- Inventory legacy modules and record their paths, purpose, dependencies, and current test status.
- Keep unreviewed legacy modules isolated from newly added service routes and worker processes.
- Do not import or invoke a legacy module from a new operational path until its behavior and
  security impact have been reviewed.
- If a module presents a risk, document and isolate it; do not silently erase it.
- Preserve original source in version control and use additive adapters or wrappers for
  compatible integrations.
- Any requested destructive change requires explicit owner approval and a recoverable backup.

## Supported security engineering

The platform may implement defensive and authorized security work, including:

- Authentication and MFA implementation review.
- Test coverage for OTP generation, expiry, replay prevention, rate limits, recovery flows,
  session invalidation, and authorization boundaries.
- Controlled tests using accounts, systems, and test environments explicitly provided for
  the assessment.
- Detection and reporting of weak authentication configurations.
- Secure coding review, vulnerability assessment, incident response, and remediation.

Testing must not provide a mechanism to defeat a third party's OTP/MFA, evade identity
verification or anti-abuse controls, take over accounts, or gain unauthorized access.
Do not build operational bypass, credential-capture, or account-compromise workflows.

## Safe integration boundary

New dashboard and API features should expose health, capability status, local search,
discovery findings, diagnostics, audit history, and approved defensive assessment workflows.
They must not provide unrestricted shell execution or silently activate isolated legacy code.

Every capability must have an honest status: `AVAILABLE`, `UNAVAILABLE`,
`NOT_CONFIGURED`, `DETECTED`, or `ERROR`. A module existing on disk does not mean it
is safe, configured, or operational.

## Verification requirements

For every integration:

1. Identify the exact module and its existing behavior.
2. Add tests without weakening existing tests.
3. Verify authentication and authorization at the service boundary.
4. Confirm isolated modules are not accidentally imported or executed.
5. Inspect the complete diff for deletions and unrelated changes.
6. Report what is preserved, isolated, implemented, tested, and still unavailable.

## Current scope

This document defines the preservation and integration contract. It does not claim that
additional dashboard, worker, AI, or deployment functionality has been implemented.
