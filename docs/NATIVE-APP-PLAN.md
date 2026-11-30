# Tremcore Passport: the phone app (iPhone and Android)

Written 30 Nov 2026. This is the plan Aaron asked for before the native app was started, plus what was built on the same day so it could be tried. Nothing here changes how the website or the web app are built.

## The decision: wrap the existing app (Capacitor), not a second app

There were two ways to go:

| | Wrap the web app (chosen) | Build a separate native app |
|---|---|---|
| What it is | The exact same `/app/` code, packed inside a real iPhone / Android app with Capacitor (an open-source wrapper used by many store apps). | Two new apps written in Swift and Kotlin, copying every screen. |
| Keeps one system | Yes. Same Supabase sign-in, 2FA, row-level security, Stripe and server. There is no second set of rules to keep in step. | Every rule and screen has to be written twice more and kept in step by hand. |
| Time to first build | Days. | Months. |
| Running cost | Nothing beyond the store accounts. | Same, plus much more upkeep. |
| Push notifications | Yes (the main reason to go native). | Yes. |
| Risk | Apple can reject apps that are "just a website". Ours is a signed-in tool with notifications, which is normally fine; the app sells nothing (see below), which also keeps it out of Apple's payment rules. | Low on that point, high on cost. |

The web app stays exactly as it is: no build step, no npm packages in `web/`. The native project lives in `native/` with its own packages, and it **copies** the web app in at build time (`native/scripts/build-www.js`). Nothing in `web/` depends on `native/`.

## What was built (30 Nov 2026)

- `native/`: a Capacitor 7 project. `android/` (Gradle) and `ios/` (Xcode, Swift Package Manager; no CocoaPods needed). App id `co.uk.tremcore.passport`, name "Tremcore Passport", gold T icon and black splash screen (generated from the web icon; a proper 1024px logo can replace `native/assets/logo.png` later).
- `web/public/app/native.js`: a small bridge the app code uses to know whether it is on the website or in the phone app. The phone app talks to the website's server at a fixed address (test site on `setup`, live site on `live`), opens documents and outside pages in the phone's browser, and registers for push notifications.
- Store rules: **the phone app sells nothing.** No "Create an account", no add-on cards, no Pay now, no Buy Now. A business signs up and pays on the website, then signs in to the app. An unpaid account in the app sees "finish setting up on the Tremcore website". This keeps us clear of Apple's and Google's in-app purchase rules (which would otherwise take 15-30% and need their own billing). Cancelling a subscription is still possible in the app (that is account management, not a sale).
- Push notifications: the daily certificate reminders and task alerts that already go by email are also sent to the person's phone(s). Migration **0047** adds `push_tokens` (nobody can read anyone else's; the server reads them with the service key). Android goes through Firebase (FCM), iPhone straight to Apple (APNs). Both are optional server settings; with nothing set, reminders go by email only.
- Cloud builds: `.github/workflows/native.yml` builds the Android app on every push to `setup` or `live` (and iOS once Apple signing secrets are added). This matters because Aaron's Mac (2015, macOS 12) cannot run the Xcode that Apple now requires for App Store uploads.
- Checks: 8 new database permission checks (431 total) and new web checks covering the phone-app behaviour, the server's cross-origin rules, and the push senders.

## What Aaron needs to do (in order)

1. **Run migration 0047** on the test project (and later on live). Note: the test project "TREMCORE Test" is behind the code: migrations 0032 to 0046 have not been run on it (the live project has them all). Run them in number order before 0047.
2. **Google Play**: open a Google Play Console account (one-off fee, about £20). Create the app "Tremcore Passport", package `co.uk.tremcore.passport`.
3. **Firebase** (for Android notifications): create a Firebase project, add an Android app with the same package name, download `google-services.json`. Put its text in the GitHub secret `GOOGLE_SERVICES_JSON`. Create a service account key (Project settings > Service accounts > Generate new private key) and put the file's text in Railway as `FCM_SERVICE_ACCOUNT`.
4. **Apple Developer Program** (about £79 a year). Create the app id `co.uk.tremcore.passport` with the Push Notifications capability, an APNs key (.p8), a distribution certificate (.p12) and an App Store provisioning profile. GitHub secrets: `IOS_P12_BASE64`, `IOS_P12_PASSWORD`, `IOS_PROVISION_BASE64`, `IOS_TEAM_ID`. Railway: `APNS_KEY` (the .p8 text), `APNS_KEY_ID`, `APNS_TEAM_ID`.
5. **Android signing key** for the store build: a keystore made once and kept safe. GitHub secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
6. Until then, every push to `setup` already produces a **debug Android APK** (GitHub > Actions > "Native app" > the run > Artifacts) that can be installed on an Android phone to try the app against the test site.

## Costs

- Google Play Console: about £20 once. Apple Developer Program: about £79 a year. Firebase messaging: free. GitHub Actions: the repo's included minutes (macOS builds count 10x; a build is a few minutes).
- No change to Supabase, Railway or Stripe costs.

## Rules kept

- One system: the app uses the same database, sign-in, 2FA, row-level security and server endpoints. There is no app-only path around the database rules; `push_register` only ever writes the signed-in person's own row.
- No secrets in the app. It carries only the website address and (at run time, from the server) the public Supabase address and anon key, exactly like the browser.
- Level 1 / Level 2 rules, the traffic light and the look are the web app's own, because it is the web app.
- Updates: app code changes reach phones with the next store release (the web app updates instantly). Keep bumping `sw.js` for the web as before; the store version number lives in `native/android/app/build.gradle` and `native/ios/App/App.xcodeproj` and must go up on every store upload.

## Hand-off from the website (built 30 Nov 2026)
After paying, the welcome page and the welcome email offer the phone app: store buttons once `APP_STORE_URL` and `PLAY_STORE_URL` are set in Railway, "coming soon" until then, and an "Open the app" link for phones that already have it.

## Not done yet / later

- Store listings (screenshots, description, privacy answers) and the first uploads, once the accounts exist.
- A proper 1024px app icon from the designer.
- Biometric unlock (Face ID / fingerprint) to shorten sign-in; and "open the item" deep links from a notification (today a tap opens the app's home).
- Landlord sign-in and the other unbuilt web screens appear in the app automatically once they exist on the web.
