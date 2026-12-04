# REA OTP / MFA defensive lab

This module is designed for a local test harness or an application you own and are authorized to assess. It is not an integration with external login providers and does not intercept, bypass, or take over third-party accounts.

## Dashboard workflow

1. Connect to the dashboard with the administrator API token.
2. In **REA OTP / MFA Security Lab**, start a local challenge.
3. The lab returns a challenge ID, a randomly generated Base32 secret, and the current six-digit TOTP. This code is displayed only to make the local test reproducible; it is not delivered over SMS/email.
4. Submit the displayed code. A successful verification consumes the entire challenge. Any subsequent verification attempt is rejected, even if a later valid time-step is supplied.
5. Try an incorrect code repeatedly to observe the attempt lockout, or use the module's unit tests to verify expiry behavior.

## API

All routes below require `Authorization: Bearer <JB_RPE_API_TOKEN>`.

- `POST /api/rea/mfa/policy-audit` — accepts boolean control fields, returns missing controls, and stores a summary when PostgreSQL is configured.
- `GET /api/rea/mfa/audits` — returns the stored audit history; requires the administrator token.
- `POST /api/rea/mfa/lab/start` — accepts optional `{"label":"test-account"}`, returns challenge ID, lab secret, code, and expiry.
- `POST /api/rea/mfa/lab/verify` — accepts `{"challengeId":"...","code":"000000"}`, returns accepted/rejected result.

## Policy fields

`mfaRequired`, `phishingResistantMfa`, `totpReplayPrevention`, `otpAttemptLimit`, `recoveryCodesHashed`, `recoveryRequiresReauth`, `sessionRotationAfterMfa`, `mfaChangeNotification`, `backupFactor`, and `auditLogging`.

Set a field to `true` only when the control has been verified in the application under assessment. The audit is a checklist, not a remote scanner; it does not infer the state of a target from its URL.

## Implementation and limits

- HOTP/TOTP use Node.js crypto and RFC-compatible HMAC-SHA1 dynamic truncation.
- TOTP uses a 30-second step and six digits by default.
- The lab has a five-minute challenge lifetime, five failed attempts by default, a bounded number of active challenges, and per-IP request throttling on lab endpoints. Successful verification consumes the complete challenge.
- Challenge secrets and challenge state are process-local and are cleared on restart. MFA policy audit summaries are persisted with the existing PostgreSQL state when configured and can be viewed in the dashboard using **View audit history**. The lab is intentionally separate from production user authentication.
- Never log OTPs, seeds, recovery codes, or bearer tokens. Use phishing-resistant MFA for privileged accounts where possible.
- A passing policy checklist is not proof of security. Validate controls in a controlled staging environment and record evidence.

Admin authentication failures are throttled after eight failures per client IP for ten minutes. These in-process limits are a basic safety layer, not a substitute for a shared rate limiter behind a multi-instance deployment.

Run tests with `npm test`.
