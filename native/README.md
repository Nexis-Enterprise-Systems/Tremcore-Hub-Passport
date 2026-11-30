# Tremcore Passport: the phone app

The iPhone and Android app is the web app (`../web/public/app`) wrapped with Capacitor. Read `docs/NATIVE-APP-PLAN.md` first.

## Folders
- `scripts/build-www.js`: copies the web app, images and fonts into `www/` and writes the website address the app talks to.
- `android/`: the Android project (Gradle). Open in Android Studio or build with `./gradlew assembleDebug`.
- `ios/`: the Xcode project (Swift Package Manager, no CocoaPods). Open `ios/App/App.xcodeproj` in Xcode 16 or newer.
- `assets/logo.png`: the icon source. Run `npx capacitor-assets generate --iconBackgroundColor '#0a0a0a' --splashBackgroundColor '#0a0a0a'` after replacing it.
- `www/` is generated and not committed.

## Build by hand
```
cd native
npm ci
node scripts/build-www.js --site https://tremcore-hub-passport-production.up.railway.app   # or https://www.tremcore.co.uk
npx cap sync
npx cap open android     # or: npx cap open ios
```
The usual route is GitHub Actions (`.github/workflows/native.yml`), which does the same on every push to `setup` or `live` and leaves the APK under the run's Artifacts.

## Store version numbers
Raise `versionCode` / `versionName` in `android/app/build.gradle` and `CURRENT_PROJECT_VERSION` / `MARKETING_VERSION` in `ios/App/App.xcodeproj/project.pbxproj` for every store upload.

## Secrets
None live here. Firebase's `google-services.json` and Apple's `GoogleService-Info.plist`, keystores and certificates are ignored by git and come from GitHub secrets at build time (see the plan).
