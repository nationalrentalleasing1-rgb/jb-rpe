# JB RPE Android companion

Open this directory in Android Studio (Giraffe or newer) and build the app. Minimum supported Android version is API 26; compile/target SDK is 35.

Implemented:
- HTTPS enrollment using the existing `POST /api/agents/enroll` endpoint.
- Per-device credential encrypted with AES-GCM using an Android Keystore key.
- User-triggered heartbeat using the existing `POST /api/agents/heartbeat` endpoint.
- Sends basic model, OS and runtime metadata only.

Not implemented:
- Background heartbeat service, remote command execution, SMS inbox access, microphone, or camera.
- No device is enrolled until the owner installs the app and supplies the enrollment token.
