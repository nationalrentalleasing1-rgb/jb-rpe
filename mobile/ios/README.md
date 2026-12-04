# JB RPE iOS companion

## Build

On macOS with Xcode installed:

```sh
brew install xcodegen
cd mobile/ios
xcodegen generate --spec project.yml
open JBRPECompanion.xcodeproj
```

Select an iPhone/iPad simulator or a connected device and build. For a physical device, configure signing with your Apple developer account.

## Implemented source behavior

- HTTPS enrollment against the existing `POST /api/agents/enroll` endpoint.
- Device credential stored in iOS Keychain.
- User-triggered heartbeat against `POST /api/agents/heartbeat`.
- Sends basic device/OS metadata only.

## Limitations

- Source build is verified by the GitHub Actions iOS simulator workflow; physical-device installation/signing is not performed by this repository workflow.
- No background heartbeat, remote command execution, SMS access, microphone, or camera capture is implemented.
- iOS background execution is limited; launch the app to send a heartbeat.
