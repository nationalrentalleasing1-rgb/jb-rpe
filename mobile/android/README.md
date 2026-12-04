# JB RPE Android companion

Minimum supported Android version is API 26; compile/target SDK is 35.

## Implemented

- HTTPS enrollment using `POST /api/agents/enroll`.
- Dashboard-issued, single-use enrollment invitation links (`jbrpe://enroll`), valid for 15 minutes.
- Per-device credential encrypted with AES-GCM using Android Keystore.
- Saved server URL and device identity restored on app launch.
- User-triggered foreground heartbeat using `POST /api/agents/heartbeat`.
- Sanitized permission and OTP-consent status sent to the authenticated event API.
- Owner-started Android SMS User Consent flow using Google Play services. The owner must approve the Android system consent dialog; the code is displayed locally only.

## Installation and pairing

See [INSTALL.md](INSTALL.md) for the APK artifact, PowerShell/ADB installation, one-time pairing, OTP consent, and troubleshooting steps.

## Security and limitations

- No `READ_SMS` or `RECEIVE_SMS` permission; no inbox-wide SMS access.
- OTP text and raw SMS body are not sent to the server, logged, or persisted.
- Android OS permission prompts cannot be silently approved by JB RPE.
- No background heartbeat, arbitrary remote command execution, microphone, or camera capability.
- The CI artifact is a debug APK for test installation, not a Play Store-signed production release.
- Physical-device installation, enrollment, heartbeat, and OTP-consent acceptance still require testing on the target handset.
