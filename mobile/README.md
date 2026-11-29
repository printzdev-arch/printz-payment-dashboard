# PrintZ Attendance (Android app)

Employees sign in with their own PrintZ login and mark **Check in / Going out / I'm back / Check out**. The phone sends its
location when a button is tapped; the server accepts it only inside the branch geofence and messages the admin when the
employee leaves the shop and when they return. There is no background tracking.

The app talks to the backend set in `src/config.js` (`API_BASE_URL`).

## Before it can work

1. The backend with the new attendance code must be running on the server (`/api/v1/attendance/me/today` must exist).
2. The server must be connected to MongoDB (`/api/v1/health` must say `"db":"connected"`).
3. Each branch must have its location set (Branch Management > Edit branch > Attendance Location).
4. Each employee needs a login (Employees > key icon) and must be assigned to a branch.

## Build the APK (no Android Studio needed)

You need Node 18+ and a free account at https://expo.dev.

```powershell
cd mobile
npm install
npx expo install --fix
npm install -g eas-cli
eas login
eas build:configure
eas build -p android --profile preview
```

When the cloud build finishes (about 10 to 20 minutes), EAS prints a download link for the `.apk`. Send that file (or
link) to employees. On the phone they must allow "Install unknown apps" for the app they open it from (WhatsApp, Files,
Chrome), then install it.

To try it first without building: install **Expo Go** on an Android phone, run `npx expo start` in this folder on the
same Wi-Fi, and scan the QR code.

## Changing the server address

Edit `src/config.js`, then build again. Use `https://` as soon as the server has a domain and certificate, and set
`usesCleartextTraffic` to `false` in `app.json`.

## Notes

- Android only for now. An iPhone build needs an Apple developer account (US$99/year).
- Phones that report a "mock location" (GPS spoofing apps) are refused by the server.
- Battery-saver settings do not matter: the app only reads location while it is open and a button is tapped.
