# JB RPE Android installation and pairing

## 1. Download the installable APK

1. Open the repository's [GitHub Actions runs](https://github.com/nationalrentalleasing1-rgb/jb-rpe/actions).
2. Open the latest successful **Mobile Android build** run for the release commit.
3. Under **Artifacts**, download **jb-rpe-android-debug-apk**.
4. Extract the ZIP. It contains **app-debug.apk**.

The debug APK is suitable for direct installation on a test phone. It is not a Play Store release and is not a production-signed APK.

## 2. Install from Windows PowerShell

Install Android SDK Platform Tools (ADB) from the official [Android developer page](https://developer.android.com/tools/releases/platform-tools), extract the ZIP, and open PowerShell in the extracted platform-tools folder. On the Android phone, enable Developer options and USB debugging, connect USB, unlock the phone, and approve the computer's RSA prompt.

~~~powershell
# Confirm that ADB can see the phone
.\adb.exe devices

# Install or update the companion APK (adjust the path to where you extracted it)
.\adb.exe install -r "$env:USERPROFILE\Downloads\jb-rpe-apk\app-debug.apk"

# Confirm package installation
.\adb.exe shell pm list packages com.jbrpe.mobile
~~~

If ADB is already on PATH, use **adb** instead of **.\adb.exe**.

Wireless installation is also supported: enable **Wireless debugging** in Android Developer options, use **adb pair IP:PAIRING_PORT** with the displayed pairing code, then **adb connect IP:DEBUG_PORT**, and run the same **adb install -r** command.

## 3. Generate and open the pairing link

1. Deploy the backend version containing the one-time invitation endpoint.
2. Open the JB RPE dashboard at [https://jb-rpe.onrender.com](https://jb-rpe.onrender.com).
3. Enter the existing **JB_RPE_API_TOKEN** in **Admin access**, then select **Connect**.
4. Select **Generate one-time Android pairing link**.
5. Send the generated **jbrpe://** link privately to the Android test phone (for example, through your own Telegram chat).
6. Open the link on Android. If prompted, choose **JB RPE Companion**.
7. Confirm the server URL and select **Enroll this device**. The invitation is single-use and expires after 15 minutes.
8. Select **Send heartbeat**. The app should report that the heartbeat was accepted.

The server must have **DATABASE_URL** and **JB_RPE_API_TOKEN** configured in Render. Do not paste either secret into source code, a public issue, or this chat. The old **JB_RPE_ENROLLMENT_TOKEN** remains supported for manual enrollment, but the dashboard-generated one-time invitation is preferred.

## 4. OTP consent behavior

OTP testing is a separate, user-started action. Enroll first, enter the expected sender, and select **Request my OTP (Android consent)**. When a matching SMS arrives, Android displays Google's system SMS User Consent prompt. Approve it only when you recognize and expect the message.

The app extracts a 4–8 digit code and displays it locally. The OTP and raw SMS body are not uploaded, stored, or logged. JB RPE receives only the consent outcome and permission-state summary. The app does not request **READ_SMS** or **RECEIVE_SMS**, and it cannot silently approve Android permission prompts.

## 5. Troubleshooting

- **adb devices shows no device:** unlock the phone, change USB mode if needed, approve the RSA prompt, and run adb devices again.
- **Install blocked:** confirm the APK was extracted from the Actions artifact and that the phone permits installation from the app used to open the file. ADB installation normally avoids the file-manager unknown-apps flow.
- **Pairing link does not open the app:** confirm the latest APK is installed, then copy the full link into the phone browser or messaging app and open it again. If necessary, launch the app manually and enter the enrollment token only if the link has not expired.
- **Enrollment returns 401:** the invitation may have expired or already been used. Generate a new one from the authenticated dashboard.
- **Heartbeat fails:** verify internet access, the HTTPS server URL, and that the Render service is live.
- **OTP consent never appears:** verify the sender value, ensure the SMS arrives within Android's consent window, and check Google Play services availability.

## Scope and platform limits

This companion provides foreground enrollment and heartbeat, an owner-visible Android SMS User Consent flow, and permission-state reporting. It does not provide unrestricted remote control, hidden recording, inbox-wide SMS access, or automatic acceptance of operating-system permission prompts. iOS installation requires Xcode signing and is documented separately.
