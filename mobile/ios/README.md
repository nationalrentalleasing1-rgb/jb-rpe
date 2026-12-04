# JB RPE iOS companion

Open `JBRPECompanion.xcodeproj` in Xcode (project file is not yet generated; create a SwiftUI iOS App target named JBRPECompanion and add the three Swift files in this directory), set bundle identifier, then build/sign on macOS.

Implemented source behavior:
- HTTPS enrollment against the existing `POST /api/agents/enroll` endpoint.
- Device credential stored in iOS Keychain.
- User-triggered heartbeat against `POST /api/agents/heartbeat`.
- Sends basic device/OS metadata only.

Limitations:
- This source has not been compiled or signed in this environment.
- No background heartbeat, remote commands, SMS access, microphone, or camera capture is implemented.
- iOS requires a macOS/Xcode build and installation to test on hardware.
