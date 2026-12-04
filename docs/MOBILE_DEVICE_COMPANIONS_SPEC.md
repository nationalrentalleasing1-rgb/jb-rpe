# JB RPE Mobile Device Companions — Implementation Contract

Status: Android enrollment companion and owner-approved SMS User Consent flow implemented; iOS enrollment companion source present. This document does not claim that microphone capture, phone-number verification, or remote handset control have been implemented.

## Objective

Extend JB RPE from its existing visible PC endpoint agent and mobile-browser dashboard into a cross-platform, consent-based device-management system for devices individually enrolled by their owner.

Supported target families:
- Apple iPhone and iPad, using a native iOS/iPadOS companion.
- Android phones and tablets across manufacturers, using a native Android companion. Feature availability depends on Android version, vendor restrictions, and granted permissions.
- Existing Windows, macOS, and Linux Node.js endpoint agent remains separate.

A web page alone cannot install an agent, grant OS permissions, or establish persistent remote control.

## Enrollment and device identity

1. Operator creates a short-lived, single-use enrollment invitation from the authenticated JB RPE dashboard.
2. Device owner installs the signed companion from a trusted distribution channel and scans a QR code or enters the invitation.
3. Companion displays the server identity, requested capabilities, data collected, retention policy, and revocation behavior.
4. Owner explicitly confirms pairing on the device.
5. Server issues a unique, revocable per-device credential. Store only a hash server-side; store the device credential in iOS Keychain or Android Keystore.
6. Device sends a heartbeat and a minimal capability/permission inventory. Do not collect contacts, message bodies, call history, or audio by default.
7. Dashboard can revoke a device immediately. Revocation invalidates its credential and queued sessions.

No device is enrolled merely because a phone number was entered. A phone number is an account/contact attribute, not proof of device ownership.

## Phone-number handling

- Accept numbers only through an explicit user-entered field or a supported carrier/provider verification flow.
- Normalize to E.164 and show the full number back to the owner before starting verification.
- Use a documented SMS provider sandbox or a production provider's verified-destination flow. Do not scrape SMS inboxes or intercept carrier traffic.
- Store the number encrypted, display it masked by default, and record verification status separately from device enrollment.
- A verification code is entered by the owner in the companion/app flow; never collect codes from another person's inbox.
- Never log the full number, verification code, provider secret, or raw authorization header.
- Provide unlink/delete controls and a retention policy.

Provider states must remain distinct: requested, provider-accepted, delivered (if provider supplies a receipt), and application-verified. A delivery receipt is not proof that a person completed verification.

## Remote operations

Remote operations use explicit, narrow capabilities. Every operation is authenticated, authorized against the enrolled device, time-bounded, recorded in the audit trail, and cancellable.

Allowed baseline operations:
- Device metadata and app/agent health.
- Battery, storage, network reachability, OS and app version where supported.
- Sanitized diagnostic logs voluntarily shared by the companion.
- Visible user-approved file selection and upload/download within an app-scoped workspace.
- User-visible notification of pending commands and active sessions.

Do not add arbitrary shell execution, stealth/persistence, privilege escalation, lock-screen bypass, credential extraction, or silent access to personal messages/calls.

## Microphone and camera sessions

Microphone/camera are high-sensitivity capabilities and are OFF by default.

Required flow:
1. Operator requests a session with purpose, duration, and requested media type.
2. Companion shows the requesting operator, purpose, duration, and data destination.
3. Device owner explicitly accepts on the device. OS permission must also be granted.
4. Recording starts only while the platform permits it and a clear, persistent system/app recording indicator is visible.
5. Owner can pause/stop immediately; session expires automatically; revocation ends future sessions.
6. Encrypt media in transit and at rest; use short retention by default; expose delete/export/audit controls.
7. No background or hidden recording, no microphone activation triggered solely by phone-number entry, and no recording of calls or third-party conversations without their informed consent and applicable legal authorization.

### Platform constraints

**iOS/iPadOS**
- Use AVFoundation with NSMicrophoneUsageDescription and explicit runtime authorization.
- The user must start/approve capture in the app. Background execution is limited and must follow Apple's supported modes; do not promise always-on remote microphone access.
- Use Keychain for device credentials and APNs only for notification/wake-up hints; push delivery is not a guarantee of immediate execution.
- Arbitrary SMS inbox reading and silent SMS interception are not available to ordinary third-party apps. Use owner-submitted test messages or provider callbacks.

**Android**
- Use runtime RECORD_AUDIO permission and a clearly disclosed foreground service with the required microphone service type/notification on supported Android versions.
- Background microphone access is subject to OS restrictions; start capture from a user-visible activity/session and comply with current target-SDK rules.
- Use Android Keystore for credentials.
- For an app's own OTP flow, prefer SMS Retriever or SMS User Consent APIs. The Android companion now has an owner-started SMS User Consent flow that requires an expected sender, displays Google's system consent prompt, extracts a 4–8 digit code only after the owner accepts, displays the code locally, and never sends or stores the code. It reports only permission states and consent outcome to the authenticated JB RPE event API. No READ_SMS/RECEIVE_SMS permission is declared. Do not request broad SMS access as a general-purpose inbox collector.
- OEM battery-management policies may delay background heartbeats; report this as a device capability/health condition, not as a bypass target.

## Implemented and proposed API contract

Implemented using the existing agent API:
- POST /api/agents/enrollment-invitations — admin-authenticated, short-lived, single-use invitation. Only a SHA-256 hash is persisted; the secret is returned once inside a jbrpe:// enrollment link.
- POST /api/agents/enroll — redeems a valid one-time invitation after the owner opens the link and taps Enroll in the companion. The legacy JB_RPE_ENROLLMENT_TOKEN remains supported for manual enrollment.
- POST /api/agents/heartbeat — device credential; basic health metrics only.
- GET /api/agents — admin inventory, with device credential hashes excluded.
- DELETE /api/agents/:deviceId — admin revocation.
- POST /api/events — authenticated agent event; the companion sends only permission states and OTP-consent outcome.

Still proposed and not implemented:
- Scoped remote session APIs, device-side consent/event lifecycle, phone-number provider verification, and encrypted phone-number unlink/delete flows.

All implemented routes require bearer authentication. Invitation tokens are one-use and time-limited. Device credentials are returned only once and stored in Android Keystore or iOS Keychain. Never return a device credential after enrollment.

## Required test gates before claiming release

- Invitation expiry, one-time redemption, replay and rate-limit tests.
- Cross-device credential isolation, rotation and revocation tests.
- Permission-denied and permission-revoked behavior on both platforms.
- Microphone session consent, visible-indicator, timeout, pause, stop and revocation tests.
- No microphone starts on app launch, number entry, push receipt, or server command without local consent.
- OTP tests cover sandbox destination verification, expiry, replay, lockout and provider callback signature validation.
- PII redaction, encryption-at-rest, backup/restore and audit-chain tests.
- Android API-level/OEM compatibility matrix and iOS supported-version matrix.
- CI build and test for native apps; signed release artifacts and reproducible build provenance.
- Production deployment verification before any claim of remote availability.

## Current repository reality

The repository includes native Android and iOS enrollment companions. The Android companion supports dashboard-generated, one-time pairing links, foreground enrollment/heartbeat, and an owner-initiated SMS User Consent OTP flow. It reports a sanitized permission/consent event to the authenticated event API; raw SMS content and OTP values remain on-device. The existing OTP Lab remains synthetic-only. Native CI must pass and physical-device pairing/OTP consent must be tested before claiming a verified release; the iOS companion does not provide SMS access.
