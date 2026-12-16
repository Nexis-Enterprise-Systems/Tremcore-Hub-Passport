# Reply to Apple's Guideline 2.1 information request (16 Dec 2026)

Paste this into the App Store Connect Resolution Center reply, and also into the Notes field of App Review Information, exactly as Apple's message asks for both.

**Before sending**: the things below marked `[NEEDS YOU]` — don't submit until those are filled in. Both flags raised earlier are now resolved: RevenueCat is fully connected on both stores with all 14 products ready (13 Dec), and account deletion is now built (16 Dec, migration 0052) — Settings > Delete My Account, head-office only.

---

### 1. Screen recording

`[NEEDS YOU]` — has to be recorded on a real iPhone running the current iOS, by you or Lee. Apple will reject a simulator recording. Cover, in one continuous recording:

1. Launch the app from the Home Screen (start from a cold launch, not already open).
2. Sign in (use the demo account below).
3. The typical flow: Home screen (compliance score, quick access) → Compliance → open an item and open a certificate/photo attached to it → Tasks → Emergency Information → Settings.
4. **Account registration**: the sign-up screen, picking a site band and completing it.
5. **Account deletion**: Settings → Delete My Account → confirm. Shows the person is signed out straight away.
6. **Paid content**: open an add-on (or the subscription screen if not yet subscribed) and go far enough into the purchase flow to show Apple's own payment sheet appearing. Use a sandbox tester account so nothing is really charged.

There's no user-generated content in this app (a business's own compliance records aren't public or shared between businesses), so no reporting/blocking flow is needed or expected in the recording.

### 2–7. The written answers (Notes field — kept under Apple's 4000-character limit)

What the app is for: Tremcore Passport is a compliance record-keeping app for UK commercial premises (pubs, cafes, salons, offices, nurseries and similar small/medium businesses) that must track fire, gas, electrical and other safety certificates and renewal dates. These businesses currently track dates across paperwork, spreadsheets or memory and miss them. The app gives one clear, colour-coded view of every certificate and its due date, reads dates and details off an uploaded certificate photo/PDF automatically, sends reminders before things fall due, and keeps repeating tasks and emergency information on hand.

Setup and access: no setup beyond signing in; not a developer tool. The demo account above is already populated with real example records, certificates and tasks so the reviewer sees genuine data, not an empty account. Two-factor authentication is switched off for this account, so no authenticator code is needed. It is a free-access account (no payment on file), usable to explore every screen except completing a live purchase; please use a sandbox tester account for that, set up separately under Users and Access > Sandbox Testers.

External services used: Supabase (database, auth, private file storage for certificates/photos); Railway (hosts our server); Amazon Bedrock running Anthropic's Claude model (reads dates/details off an uploaded certificate; nothing saved until the user confirms); Resend (reminder/account emails); Apple Push Notification service and Firebase Cloud Messaging (push notifications on iPhone/Android); RevenueCat in front of Apple's own In-App Purchase system (handles subscription/add-on purchases; our server never sees card details); Stripe (website sign-ups only, not used inside the app).

Regional differences: the app functions identically everywhere; no region-based change in features or content. It is built for UK businesses specifically (GBP pricing, no VAT as Tremcore Ltd is not VAT registered, UK compliance categories like EICR and Legionella assessments) rather than varying by device region.

Regulated industry / third-party material: Tremcore Passport is a record-keeping and reminder tool only. It does not carry out inspections, issue certificates, or give regulated safety/legal/health-and-safety advice; a business's own qualified contractors do that work, the app just stores and tracks the resulting dates and documents. No protected third-party material is used and no special authorisation applies.

In-App Purchase contents: two auto-renewing subscription types, all 14 products configured and attached to this app version. The Compliance Passport itself, by site count (1, up to 3, up to 6, or up to 10 sites), monthly or yearly; over 10 sites is directed to the website instead. Three add-ons, each one flat price for the whole business regardless of site count: Toolbox Talks, Staff Clock In/Out, Poster Generator, also monthly or yearly.
