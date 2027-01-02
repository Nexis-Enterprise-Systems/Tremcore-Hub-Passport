# Tremcore Compliance Passport and Management Hub

Owner: Tremcore Ltd. Developer: Aaron Loveday. Two connected parts: the **client app** (compliance passport, `/app/`) and the **Tremcore hub** (internal management, same `/app/` for Tremcore staff). One system; the hub controls the data and permissions behind the client app. There is also a public website at `/`. Branding: black and gold, clean and corporate, works on phone, tablet and desktop.

Last checked against the code: 11 Dec 2026 (migrations up to 0051, 840 web checks and 489 database checks passing).

## Read first
- `docs/DECISIONS.md` — the up-to-date log of what was decided and built, newest at the bottom. **If it disagrees with an older doc, DECISIONS.md wins.** Decisions in it must not be silently changed.
- `docs/BUILD-PLAN.md` — the original plan from 7 Nov. Useful for the stack and ideas, **but its "where we are" and "build status" parts are out of date**.
- `docs/PAYMENTS-AND-COSTS.md` and `docs/BUILD-PROCESS-AND-GO-LIVE.md` — costs and the go-live checklist (8 Nov; prices in them are older than the hub Prices page).
- `prototype/` — clickable prototypes that define look, behaviour and copy: `app-v54-2026-11-26/` is the current app reference, `website-v28.dc.html` the website. `app-v17.html` is old. Design reference only, not production code.

## Product rules (do not change without asking Aaron)
- **Level 1 Self-Managed**: client edits their own records, categories, titles, dates, certificates; gets email reminders. This is what the public website sells.
- **Self-Managed records are private from Tremcore** (1 Jan 2027, migration 0053): for Level 1 customers staff see only each building's doughnut, name and address, plus account and payment details. The database enforces it; never add a hub screen, view or function that shows more. Never switch a Level 1 customer to Level 2.
- **Level 2 Managed Compliance**: the client's **compliance records are view-only** (Tremcore maintains them in the hub; certificates can still be opened); since 1 Dec 2026 (migration 0048) the client runs everything else themselves by role: tasks, emergency information and any add-ons. No reactive jobs. Today it is only created by Tremcore (a managed offer code, or "make managed" in the hub). **Tremcore Managed has its own website page** (`/managed/`, Lee, 2 Jan 2027: everything about it goes there and nowhere else). The old card, postcode check and form option stay switched off with `SHOW_MANAGED` in `web/tools/build-site.py`, and the Medway 30-mile area and checker stay built.
- **Level 3 Property & Compliance Managed**: Level 2 plus "Raise a Job". **Deferred**: the job tables exist in the database but the screens are not built and it is not offered.
- **No contact button** (Email/Call Tremcore) at the top of the client screens. Aaron removed it for everyone on 27 Nov 2026. Do not bring it back unasked.
- **Traffic light**: green > 30 days to the due date; amber within 30 days; red past due; **missing/not entered is never green** (shown grey as "no date"). Percentages count missing items against the total.
- Compliance items carry a basis: legal / standard / best practice. The legal-basis wording is illustrative and **needs professional review**; never present it as legal advice.
- **Core and Other checks**: the ten standard core checks plus the business's own; each site has its own list of checks.
- **Multi-site clients**: a head-office **super user** sees all sites and a dashboard split by site; each site gets its own login with `view` / `update` / `full` permission limited to assigned sites.
- **No free trial**: a business signs up and pays through Stripe; the account opens only when payment is confirmed. Tremcore is **not VAT registered**, so no VAT is added to any price; yearly is 15% off.

### Prices
- Standard prices (Level 1 first site and each extra site, monthly and yearly, and each add-on) are set by an administrator on the hub **Prices** page and stored in the database (`app_settings`, `extras`). The server serves them at `/api/prices`; the website and app read them from there and the payment pages and emails use them. The numbers typed into the code (monthly £14.99 / £7.99, yearly £152.90 / £81.50) are only **fall-backs if the server can't be reached**; if the standard prices change, keep those fall-backs in step.
- An administrator can set **one client's own prices** (Level 1 clients, higher or lower; blank = standard). It is saved by the database and then the server updates that client's Stripe subscription so the **next invoice** uses it (no refund or extra charge for the current period); if Stripe refuses, the database is put back. Changing standard prices never changes what existing subscribers already pay.
- Website "on its own" add-on prices are the app price plus £2 (a website-only idea).

### Packages and add-ons only (1 Dec 2026, migration 0048)
- **Packages**: administrators build named bundles on hub > System > Packages (own price for the first site and each extra site, yearly 15% off; with or without the passport; included add-ons open free when paid). A package is offered ONLY through the sign-up link copied from that page and emailed to the customer (`/app/?signup=1&package=<code>`), never listed openly and never in the app. `packages_public()`, `set_package`, `delete_package`.
- **Add-ons only**: a business may sign up for add-ons without the passport (`companies.has_passport = false`). The database hides compliance records, tasks and emergency information from them; the app shows Home and Settings only. Discount codes do not combine with packages or add-ons-only.

### Add-ons (bought by Level 1 clients, monthly or yearly)
Two are sold: Toolbox Talks (£2.99 per site) and Staff Clock In / Out (£5.99 per site), or **both together for £7.99 per site** (1 Jan 2027, migration 0054). Reviews and the Poster Generator are no longer offered on the website or in the app; a business that already has posters keeps them. Tremcore Managed clients get every add-on open.

### Tremcore Managed (hub area, staff only)
Managed offer codes (price per site set when the code is made; the client pays through Stripe monthly and becomes Level 2 with every add-on), a **floor plan** editor per site (saved in the database; a public QR page `/f/<key>` shows visitors the plan), and **landlord sub-hubs**.

### Landlord sub-hubs (built 1 Jan 2027, migration 0056)
Joined by invitation only, free to the landlord; since 2 Jan 2027 it has its own page on the website (`/landlords/`, no price shown). Staff set one **fixed price per site per month** and email the invitation (hub > Landlord sub-hubs). The landlord then works from their own hub (`web/public/app/landlord.js`): they pick the checks they want to see, add sites and invite their own tenants. Each site is one of: tenant pays and runs it; landlord pays, tenant runs it; landlord pays and runs it. The chosen checks **auto-fill every tenant's list**. A landlord sees only whether those checks are in date and when they are due, never certificates, notes, tasks or staff, and the tenant is told exactly that. Server side: `web/landlord-server.js`, `web/landlord-mail.js`.

## Security rules
- Permissions are enforced by the **database (row-level security)**, never only by hiding UI. A Level 2 client must fail to edit or raise a job even by calling the API directly. `supabase/tests/01_permissions.sql` proves this; keep it passing and extend it with every new table or rule.
- 2FA (authenticator app codes, TOTP) is **compulsory** for Tremcore staff and client super users, optional per company for site users (`companies.require_mfa`). Enforced in the database through `mfa_ok()` (aal2). Administrators can switch 2FA enforcement off in hub Settings for testing; it must be on for real customers. A lost phone is handled by an administrator resetting the factor.
- Admin-only actions (prices, per-client prices, settings) need an **administrator signed in with 2FA**; ordinary staff are refused by the database.
- Private storage buckets only. Paths are `{property_id}/...` and policies key off that first folder.
- Never commit secrets. Real keys live in Supabase and Railway settings; `.env.example` lists names only (Supabase, Stripe, email, Anthropic for reading certificates, reminders). The Supabase **service role key** and Stripe secret key are for server code only and must never reach the browser.
- Payments run only through Stripe Checkout and the Stripe webhook on our server; the account opens only when Stripe confirms.
- Keep an audit trail of changes to compliance records, documents, renewals and jobs (triggers already do this).

## Environments and releases
- Supabase **staging** project: "TREMCORE Test". A separate production project exists for the live site. Never run experiments against production.
- Hosting is Railway, from GitHub (`Nexis-Enterprise-Systems/tremcore-hub-passport`). **Branch `setup` = the test site; branch `live` = the live site.** Never push to `main`.
- Work on the working branch, push to `setup` (`git push origin <branch>:setup`), and tell Lee Tremain (director, Tremcore Ltd) it is ready to check. **Push to `live` only when Lee says exactly "push live".**
- Database changes are numbered files in `supabase/migrations/` (never edit an applied migration). Aaron applies them by pasting the file into the Supabase SQL editor, so when you add one, say so plainly and give him the file. Say whether the website needs a migration run before it works.
- End every commit with the two trailer lines the session supplies (`Co-Authored-By: ...` and `Claude-Session: ...`).

## Working method
- The web app in `web/` has **no build step and no npm packages** (the cloud workspace blocks package downloads). Browser code uses `supabase-js` from a pinned jsdelivr URL. The CSP in `web/server.js` allows only that CDN, so any new external script must be added there on purpose. The server is `web/server.js` (+ `billing.js`, `mail-template.js`).
- The public website pages are **generated**: edit `web/tools/build-site.py`, run `python3 web/tools/build-site.py`, and commit the generated pages. Website behaviour is in `web/public/site.js` (no inline scripts allowed).
- App code is `web/public/app/` (`app.js`, `passport.js`, `hub.js`, and helpers). **Bump the cache name in `web/public/app/sw.js` on every app change**, or phones keep the old version.
- Web changes: run `npm run test:web` (Playwright, uses a pretend Supabase in `web/tests/mock-supabase.js`). The real sign-in and real Stripe can only be proven on the real services.
- Database changes: run `bash supabase/tests/run.sh` (needs a local Postgres; see the script) before committing, and extend `01_permissions.sql`.
- Aaron works from several computers; everything must be in this repo, none only on one machine.
- Keep numbered, dated versions of the prototypes in `prototype/` when they change, and tell Aaron the version number.
- Record each decision or finished piece in `docs/DECISIONS.md`.
- Plain, friendly English for Aaron; he is not a developer. Say what changed and what he needs to do, no jargon.

## Native app (built 30 Nov 2026, not yet in the stores)
The phone app is the web app wrapped with Capacitor, in `native/` (own npm packages; `web/` stays build-free). Plan, reasons, costs and Aaron's to-do list: `docs/NATIVE-APP-PLAN.md`.

* One system: it copies `web/public/app` in at build time and uses the same Supabase sign-in, 2FA, row-level security, server endpoints and (on the server) Stripe. `web/public/app/native.js` is the bridge; app code asks `TCN().native`.
* The phone app sells through Apple and Google (in-app purchases via RevenueCat, since 3 Dec 2026, migration 0049, `docs/IN-APP-PURCHASES.md`): sign-up and the passport in site bands (1/3/6/10), add-ons at one flat price per business. Packages, discount/free/Managed codes are website-only. Never link from the app to buy on the website (store rules). Until `RC_IOS_KEY` / `RC_ANDROID_KEY` / `RC_WEBHOOK_SECRET` are set in Railway the app sells nothing.
* Push notifications: reminders and task alerts also go to phones (migration 0047 `push_tokens`; `web/push.js`; Firebase for Android, Apple APNs for iPhone; both optional server settings in `.env.example`).
* The server allows cross-origin calls only from the app's own origins (`capacitor://localhost`, `https://localhost`).
* Builds run on GitHub Actions (`.github/workflows/native.yml`): Android APK on every push to `setup`/`live`; signed store builds once the secrets exist. Aaron's Mac cannot run a current Xcode. Store name "Tremcore Passport", id `co.uk.tremcore.passport`; Apple Developer and Google Play accounts still needed.
* Keep bumping `sw.js` for the web; raise the store version numbers in `native/` for every store upload.
