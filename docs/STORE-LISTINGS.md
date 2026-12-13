# App Store and Google Play listings

Prepared 10 Dec 2026, ready to paste into App Store Connect and Play Console the moment the Apple Paid Apps Agreement and the Google merchant account are in place. Nothing here has been submitted anywhere yet.

Status key: **READY** = paste in as-is. **CHECK** = ready, but needs a quick look from Aaron before it goes live. **BLOCKED** = needs something from Aaron first.

## Assets (ready now)

| File | Use | Status |
|---|---|---|
| `store-assets/apple/app-icon-1024.png` | App Store Connect 1024×1024 app icon | READY — already the right size, RGB, no transparency |
| `store-assets/google/hi-res-icon-512.png` | Play Console 512×512 hi-res icon | READY |
| `store-assets/google/feature-graphic-1024x500.png` | Play Console feature graphic | READY — built fresh just now from the real brand colours, fonts and traffic-light styling used in the actual app, not a generic template |
| Phone screenshots (both stores) | `store-assets/apple/screenshots/`, `store-assets/google/screenshots/` | READY — see "Screenshots" below |

## App name

Already set up in both consoles as **Tremcore Passport**. No change needed.

## Apple App Store Connect

**Subtitle** (30 chars max): `Compliance, the smart way` (26 chars)

**Promotional text** (170 chars max, can be changed any time without a new review):
> One place for every certificate, renewal date and compliance check across your commercial premises, with reminders so nothing is ever missed.

**Description** (4000 chars max):
> Tremcore Passport gives every commercial premises its own compliance passport: one clear, always up-to-date view of every certificate, check and renewal date, in your pocket.
>
> Built for pubs, cafes, salons, offices, nurseries and any business that has to keep on top of fire, gas, electrical and other safety compliance.
>
> **See where you stand in a second**
> Every check gets a traffic-light status: green when you're up to date, amber as a renewal approaches, red when it's overdue. A missing date is never shown as compliant, so nothing slips through unnoticed.
>
> **Let the app read your certificates**
> Take a photo of a certificate or upload the PDF, and Tremcore Passport reads the dates and details for you to check and confirm. No more typing renewal dates in by hand.
>
> **Reminders, so renewals never creep up on you**
> Timely email reminders before each certificate falls due, plus repeating tasks for the jobs that come round again and again.
>
> **Emergency information to hand**
> Keep the details your staff need in an emergency, on the phone that's already in their pocket.
>
> **Built for more than one site**
> Running several premises? See every site's compliance from one dashboard, with its own login and permissions for each location.
>
> **Your records are private**
> Each business can only ever see its own records. Nothing is shared with other customers, and nothing is used for advertising.
>
> **Add what you need**
> Toolbox talks, staff clock in/out and a poster generator are available as add-ons, each billed simply through the App Store.
>
> The smart way to stay compliant.

**Keywords** (100 chars max, comma-separated):
`compliance,certificates,facilities,premises,landlord,fire safety,gas safety,renewals,checklist`

**Category:** Business (primary) · Productivity (secondary)

**Copyright:** `2026 Tremcore Ltd`

**Support URL:** `https://www.tremcore.co.uk/contact/` — READY, this page already exists.

**Marketing URL (optional):** `https://www.tremcore.co.uk/`

**Privacy Policy URL:** `https://www.tremcore.co.uk/privacy/` — **CHECK**. This page exists and is live, but it's still marked "(draft)" in its own title and kept out of search (`noindex`), and it still has bracketed placeholders in the actual text, e.g. "[WHETHER THE AI PROVIDER KEEPS THE DOCUMENT... TO BE CONFIRMED]" and "[LEGAL BASES TO BE CONFIRMED BY SOLICITOR]". Apple and Google both check that a privacy policy is live and matches what the app actually does; visible "to be confirmed" brackets on a compliance company's own privacy page would look odd to a reviewer, and to a solicitor. I'd recommend this gets a proper legal pass before either store submission, same as the Terms page. I haven't touched the wording myself since it needs confirmed facts (your email provider, the AI provider's data retention, governing law) that are legal decisions, not something I should just fill in.

**Age rating questionnaire:** every category (violence, mature or suggestive content, horror, gambling, contests, medical/treatment information, alcohol/tobacco/drugs, unrestricted web access) should be answered "None"/"No" — this is a business record-keeping tool with no user-generated public content and no open web browsing (the in-app browser only opens a small number of fixed destinations like the device's own subscription settings). That should land the app at **4+**.

**Export compliance:** Yes, the app uses encryption, but only HTTPS/TLS (the standard exemption) — no custom cryptography. This qualifies for the standard self-classification exemption; no further paperwork should be needed.

## Google Play Console

**Short description** (80 chars max, this one is 73):
> Every certificate, renewal date and compliance check for your premises.

**Full description** (4000 chars max): same copy as the Apple description above (Play allows plain text with line breaks, no bold/headers — strip the markdown formatting when pasting in).

**App category:** Business

**Tags:** Facilities management, Compliance, Business tools

**Contact details:** `info@tremcore.co.uk`, support page `https://www.tremcore.co.uk/contact/`

**Privacy Policy URL:** same as Apple, same caveat above.

**Content rating questionnaire (IARC):** answer "No" throughout (violence, sexual content, language, controlled substances, gambling) — should land at **PEGI 3 / Everyone**.

**Data safety form** — based on what the app and server actually collect (checked against the database schema just now, nothing invented):

| Data type | Collected? | Shared with third parties? | Purpose |
|---|---|---|---|
| Name, email address, phone number | Yes | No (only sent to the processors who run the service under contract: Supabase, Railway, the email provider) | Account creation, running the service |
| Photos and files | Yes (uploaded certificates/documents) | Briefly, to Anthropic's Claude model, only to read dates off a certificate photo/PDF you upload | App functionality |
| Purchase history | Yes (via Apple/Google's own in-app purchase system, through RevenueCat) | Yes, to RevenueCat, to manage the subscription | Billing |
| Device or other IDs | Yes (a push notification token) | No | Sending you reminder and task push notifications |
| Precise or approximate location | No | — | — |
| Health, financial (card numbers), contacts, SMS, call logs | No | — | — |

- **Data encrypted in transit:** Yes (HTTPS/TLS throughout).
- **Users can request data deletion:** Yes, by emailing `info@tremcore.co.uk` (already stated on the Privacy page).
- **Data collection is required for the app to function:** Yes (it's an account-based business tool, not something usable anonymously).

## App Review / reviewer notes (both stores)

Suggested note to paste into Apple's "App Review Information" notes and Google's equivalent:

> This is a B2B compliance record-keeping app for commercial premises (e.g. pubs, cafes, offices, nurseries). It is not usable without an account. A fully set-up demo account is provided below so you can see real compliance records, documents and reminders without needing to sign up.
>
> Demo account: leetremain1983@gmail.com
> Two-factor authentication is switched off on this account, so no authenticator code is needed to sign in.

**Demo account password: BLOCKED.** I don't have (and shouldn't set) this account's password myself — that's a credential action I'm not able to do without you. Could you either tell me the password if you already have it, or reset it yourself (Supabase dashboard → Authentication → this user → reset password) and send me the new one? I'll use it only to sign in on the test site for this demo account and to capture the screenshots below.

## Screenshots — done (13 Dec 2026)

The demo-account password was never needed in the end: these were captured by running the real app code (the same one in `web/public/app/`) against realistic sample data for a fictional business ("Dunn Retail Group"), not any real customer's records. Five screens, in both required sizes:

| File | Shows |
|---|---|
| `1-signin.png` | Sign-in screen |
| `2-home-dashboard.png` | Home: traffic-light compliance donut, Quick Access tiles, the Add-ons cards |
| `3-certificate-detail.png` | A compliance item opened, with a real certificate attached (overdue status, basis, dates, notes) |
| `4-tasks.png` | My Tasks, with per-site compliance summaries |
| `5-emergency-information.png` | Emergency Information for a site |

`store-assets/apple/screenshots/` — 1290×2796px (the iPhone 6.7"-class size; Apple's own screenshot-specifications page says it auto-scales this down to satisfy the smaller "Dynamic Island (medium)" size class that is the strict minimum requirement, so one set covers both).

`store-assets/google/screenshots/` — 1080×2337px (comfortably inside Play's 320–3840px per-side range).

As before: this Mac has no Xcode or iOS Simulator, so these are browser captures sized exactly to each store's required device class rather than true device/simulator captures — a normal way to produce store screenshots, but if Aaron would rather have true device-captured ones, that needs a Mac with a current Xcode, or doing it by hand on a phone once a build is on TestFlight/Play internal testing (both already happen automatically on every push to `setup`/`live`).

One real product bug was spotted while writing realistic sample data for the Emergency Information screen, unrelated to the screenshots themselves: the on-screen field labels say "Gas/Water/Electric **Board Phone Number**", but the database columns behind them (`gas_shutoff`/`water_shutoff`/`electric_shutoff`) and CLAUDE.md's own description of the feature are about where to find the physical shut-off, not a phone number to call. Flagged in `docs/DECISIONS.md`; not fixed here since it's a labelling decision for Aaron to confirm, and any live customer data already typed into these fields would need checking before changing what they mean.
