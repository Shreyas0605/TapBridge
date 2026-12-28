# TapBridge

See and use a family member's Android phone, or a Windows PC, from your phone or Windows laptop.

| Helper's device | Can fully control |
|---|---|
| Android | Android phones, Windows PCs |
| iPhone | Android phones, Windows PCs |
| Windows | Android phones, Windows PCs |

iPhones cannot be controlled by any app, because Apple does not allow it. Use screen sharing in FaceTime for that.

## Download

Every push builds the apps. Get them from [Releases](../../releases/latest), or from the latest run under **Actions**.

- `TapBridge.apk` for Android
- `TapBridge.ipa` for iPhone. It is unsigned, so install it with Sideloadly or AltStore and your own Apple ID.
- `TapBridge-Setup.exe` for Windows, or `TapBridge-Portable.exe` to run without installing

## First time, with both devices next to each other

1. On the other device, open TapBridge and show the pairing code (on a phone choose **I need help**, on a Windows PC open **Share this PC**).
2. On your helper device:
   - Phone: choose **I help others**, press **Add**, and scan the code.
   - Windows laptop: open **Control a device**, press **Add a device**, and either paste the code or scan the QR code with your camera.
3. On their device, press **Yes, add**.

Google Play Protect in India can block apps like this when they are downloaded from a browser or WhatsApp, because they use Accessibility. Installing from a computer should work: turn on USB debugging on the phone, connect it, and run `adb install TapBridge.apk`. Turn USB debugging off again afterwards.

## Every time after that

1. They open TapBridge. If it is closed, press **Connect** and then **Send link on WhatsApp**. The link opens the app.
2. They press **Allow**, then confirm Android's own question.
3. A banner with **Stop** stays on their screen until you are done.

## How it keeps people safe

- Only devices paired by scanning the code can ask, and the owner allows every session. On a Windows PC the owner can choose to always allow their own phone.
- The WhatsApp link holds no access. It only opens the app.
- The picture, voice and taps go directly between the two devices, encrypted. Free public servers (HiveMQ and EMQX, with Mosquitto as a spare) pass the first few notes that set up the connection, and those are encrypted too.
- Stop works on the device itself, at once, even if the network is down.

## If two devices cannot reach each other

Some networks, often college Wi-Fi, block direct connections. Move one phone to mobile data. If that is not possible, put the address of a TURN server under Settings.

## For developers

```
npm ci && npm ci --prefix desktop
npm run check                       # types and tests
npx expo prebuild                   # creates android/ and ios/
npm start --prefix desktop          # the Windows app
```

- `src/core` pairing, encryption, connection and touch handling, shared by all apps
- `modules/tapbridge-control` the Android accessibility service and banner
- `desktop` the Windows app
- `docs` the page behind the WhatsApp link
- `e2e` drives the real APK on an emulator

To sign the APK with your own key, add the secrets `TAPBRIDGE_KEYSTORE_BASE64` and `TAPBRIDGE_KEYSTORE_PASSWORD` (key alias `tapbridge`).
