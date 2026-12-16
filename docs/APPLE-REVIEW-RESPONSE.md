# Reply to Apple's Guideline 2.1 information request (16 Dec 2026)

Paste this into the App Store Connect Resolution Center reply, and also into the Notes field of App Review Information, exactly as Apple's message asks for both.

**Before sending**: the things below marked `[NEEDS YOU]` — don't submit until those are filled in or the underlying gap is fixed. One of the two flags raised separately, whether in-app purchases are actually live, has since been resolved: RevenueCat is now fully connected on both stores and all 14 products are ready to submit (see `docs/DECISIONS.md`, 13 Dec). The account deletion gap is still open and still needs your decision first.

---

### 1. Screen recording

`[NEEDS YOU]` — has to be recorded on a real iPhone running the current iOS, by you or Lee. Apple will reject a simulator recording. Cover, in one continuous recording:

1. Launch the app from the Home Screen (start from a cold launch, not already open).
2. Sign in (use the demo account below).
3. The typical flow: Home screen (compliance score, quick access) → Compliance → open an item and open a certificate/photo attached to it → Tasks → Emergency Information → Settings.
4. **Account registration**: the sign-up screen, picking a site band and completing it.
5. **Account deletion**: once it exists (see the flag above) — show opening it from Settings and completing it.
6. **Paid content**: open an add-on (or the subscription screen if not yet subscribed) and go far enough into the purchase flow to show Apple's own payment sheet appearing. Use a sandbox tester account so nothing is really charged.

There's no user-generated content in this app (a business's own compliance records aren't public or shared between businesses), so no reporting/blocking flow is needed or expected in the recording.

### 2. What the app is and who it's for

Tremcore Passport is a compliance record-keeping app for commercial premises, pubs, cafes, salons, offices, nurseries and similar small and medium businesses in the UK that have to keep on top of fire, gas, electrical and other safety certificates and renewal dates.

The problem it solves: these businesses currently track renewal dates across paperwork, spreadsheets or memory, and miss them. The app gives one clear, colour-coded view of every certificate and its due date, reads the dates and details off an uploaded photo or PDF of a certificate automatically, sends reminders before things fall due, and keeps repeating tasks and emergency information to hand on the phone that's already in the person's pocket.

### 3. Setup, access, and demo credentials

`[NEEDS YOU]` — the password for the line marked below.

- No setup is needed beyond signing in; this is not a developer tool.
- Demo account (already populated with real example compliance records, certificates and tasks so the reviewer sees genuine data, not an empty account):
  - Email: `leetremain1983@gmail.com`
  - Password: `[NEEDS YOU — fill in or reset this account's password and paste it here]`
  - Two-factor authentication is switched off for this specific account, so no authenticator code will be asked for.
- This demo account is a free-access account (no payment on file), so it can be used to explore every screen except actually completing a live purchase; use a sandbox tester account for that part, set up separately in App Store Connect under Users and Access → Sandbox Testers.

### 4. External services this app uses

- **Supabase** — database, authentication, and private file storage for uploaded certificates and photos.
- **Railway** — hosts the app's own server.
- **Amazon Bedrock** (Anthropic's Claude model, reached through Amazon's own infrastructure) — reads the dates and details off an uploaded certificate photo or PDF so the user can check and confirm them; nothing is saved until the user confirms it.
- **Resend** — delivers reminder and account emails.
- **Apple Push Notification service** and **Firebase Cloud Messaging** — deliver reminder and task push notifications to iPhone and Android respectively.
- **RevenueCat**, sitting in front of **Apple's own In-App Purchase system** — handles the in-app subscription and add-on purchases described below. Tremcore's own server never sees card details.
- **Stripe** — used only for customers who sign up through the website, not inside the iPhone or Android app.

### 5. Regional differences

The app functions identically everywhere; there is no region-based change in features or content. It is designed specifically for UK businesses (pricing in GBP, no VAT added as Tremcore Ltd is not VAT registered, and compliance categories such as EICR and Legionella risk assessments that reflect UK regulatory practice), rather than varying itself by the region the device reports.

### 6. Regulated industry / protected third-party material

Tremcore Passport is a record-keeping and reminder tool. It does not carry out inspections, issue certificates, or provide any regulated safety, legal or health-and-safety advice itself, a business's own qualified contractors still do that work; the app only stores and tracks the dates and documents that result from it. No protected third-party material is used, and no special authorisation or licensing applies to what the app does.

### 7. What can be purchased with In-App Purchase

Two kinds of subscription, both auto-renewing, all 14 products configured and ready in App Store Connect:

- **The Compliance Passport itself**, priced by how many sites (business premises) it covers: 1 site, up to 3 sites, up to 6 sites, or up to 10 sites, each available monthly or yearly (yearly at a discount). A business with more than 10 sites is directed to the website instead, which isn't a store purchase.
- **Three add-ons**, each a single flat price for the whole business regardless of how many sites it has: Toolbox Talks, Staff Clock In / Out, and a Poster Generator, also each monthly or yearly.

`[NEEDS YOU]` — as of 13 Dec the first subscription group still needed a new app-version submission before Apple would actually review it (their own rule for a brand-new app's first subscriptions). Confirm that's been done before sending this reply, so point 7 matches what Apple can actually see attached to this submission.
