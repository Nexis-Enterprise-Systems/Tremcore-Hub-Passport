# Decisions log

| Date | Decision |
|---|---|
| 2026-11-04 | Public website shows Level 1 only; Levels 2 and 3 stay built but hidden. Website is dark-only. |
| 2026-11-04 | Multi-site: head-office super user plus per-site logins with view / update / full permission. |
| 2026-11-07 | Stack: Supabase (database, auth, storage), Railway (hosting, scheduled jobs), Cloudflare (DNS and protection), GitHub (code). Installable web app first; store apps later. |
| 2026-11-07 | 2FA compulsory for Tremcore staff and client super users; per-company option for site users. Authenticator app first, email-code fallback, backup codes, passkeys later. |
| 2026-11-07 | Permissions enforced by row-level security in the database. Level 1 clients edit; Level 2 and 3 clients are view-only; only Level 3 can raise jobs. |
| 2026-11-07 | Staging Supabase project is "TREMCORE Test". Production project to be created later. |
| 2026-11-07 | App Store name placeholder "Tremcore Passport", icon = gold T-in-circle logo. |
| 2026-11-07 | Launch scope: Self-Managed (Level 1) and a low-level Managed Service (Level 2, limited to areas Aaron stipulates). Level 3 deferred; its tables stay unused. |
| 2026-11-07 | Web app built with no build step (plain pages + dependency-free Node server) because the workspace blocks npm. Installable as a phone/desktop app (PWA); store wrappers later. |
| 2026-11-07 | 2FA recovery: Supabase TOTP has no backup codes, so a lost phone is handled by a Tremcore admin resetting the factor after identity checks. |
| 2026-11-07 | Website lives at the main address (`/`); the passport sign-in moved to `/app/`. Website uses system fonts for now (no third-party requests); enquiries are saved to the `enquiries` table and read in the hub. |
| 2026-11-07 | Management hub stage 1 lives inside `/app/` for Tremcore staff only (`hub.js`): dashboard, clients, sites, compliance items, manual subscriptions, enquiries. Package picker offers Levels 1 and 2 only. Every read and write goes through Supabase as the signed-in staff member, so row-level security decides what is allowed. No database change was needed. |
| 2026-11-08 | Self-Managed sign-up (migration 0004). Anyone can create an account only as a **Level 1 trial** at no charge; package, price and 2FA settings are fixed by the database, never chosen by the person. It is **closed by default** and Tremcore administrators switch it on or off in the hub under Settings. Email must be confirmed first. Sign-up details are kept with the login until the emailed link is used, then the first sign-in creates the company, head-office user and first site. Self sign-ups are marked in the hub; Tremcore agrees the plan and sets the subscription to Active by hand. The public site shows "Create an account" buttons only while sign-up is open. |
| 2026-11-08 | Terms and Privacy pages exist at `/terms/` and `/privacy/` as clearly marked **drafts for legal review** (not indexed, not linked from the footer). Sign-up must not be opened to the public until they are reviewed and finished. |

## Open
- Before opening sign-up: in Supabase switch on email sign-ups and Confirm email, add the live address to the allowed redirect URLs, and choose an email provider (Supabase's built-in email is rate-limited and only for testing). Review the Terms and Privacy drafts. Decide trial length, price wording and what happens when a trial ends.
- What a self-signed client sees after sign-in is a holding page until the Level 1 passport (records, certificates, reminders) is built: that is the next build.
- Onboarding flow style (client invite and setup / guided first run / Tremcore's sales-to-signed process).
- Email provider for reminders and job alerts.
- Billing: manual subscription records first; Stripe later.
- Professional review of compliance rules (`supabase/seed.sql` and the legal / standard / best-practice labels).
- Website: self-host the brand fonts (Barlow Condensed, Public Sans); email alert to Tremcore on a new enquiry (needs email provider).
- Website placeholders: phone, email, address, company number, privacy and terms pages, working contact form.
- Pin and add an integrity hash (SRI) to the supabase-js script once packages can be downloaded, or serve a copy from our own server.
- Meaning of 'areas we stipulate' for Managed Service (places vs types of compliance).
- Admin screen to reset a client's 2FA and to invite users (needs a server-side secret key). The hub's client page shows the people list read-only until this exists.
- Hub stage 2: certificate upload and download on compliance items, renewal task stages (due soon, booking required, booked, completed), audit history view, delete or archive a client, Level 2 "areas we stipulate" once Aaron defines it.

- **8 Nov 2026 — Pricing shape:** one price for the first business unit plus an extra price per additional unit (assumed: a unit = a site). **Prices: £14.99 a month for the first location, £7.99 a month for each additional location** (VAT treatment to confirm). Trial length and non-payment rules still to be set. See `docs/PAYMENTS-AND-COSTS.md` and `docs/BUILD-PROCESS-AND-GO-LIVE.md`.
- **8 Nov 2026 — Prices exclude VAT; annual billing is 15% off.** Yearly: £152.90 for the first location and £81.50 for each extra (monthly £14.99 and £7.99). Customers choose monthly or yearly when they sign up; the choice is stored on the company (`billing_interval`, migration 0005) and shown in the hub. Taking payment comes later with Stripe.
- **8 Nov 2026 — Managed Service is offered only near Tremcore.** Base point Medway (ME), 30 miles in a straight line, both changeable by an administrator in hub Settings (migration 0006). The website has a postcode check; inside the area the visitor can send an enquiry, outside it they are pointed to Self-Managed. Tremcore still agrees the plan and switches the client to Managed by hand (clients cannot change their own package). Price not set yet, so the website says nothing about price. Passport-side "request Managed Service" for a site comes with the passport build.
- **8 Nov 2026 — Managed Service removed from the website for now.** Aaron does not want to offer it yet. The Medway 30-mile area, the server postcode check and hub Settings remain built but unused. To bring it back: set `SHOW_MANAGED = True` in `web/tools/build-site.py` and rebuild the site.
- **8 Nov 2026 — Trial, stop and cancellation rules (migration 0007).** 7-day free trial with **no card stored**. One trial per organisation: checked by email domain (free webmail like Gmail by exact address); only a scrambled fingerprint is kept. Trial ends with no payment → account stopped. Payment fails → head-office user warned in the app, and if unpaid after **7 days** the account is put on stop: client users see nothing (enforced in the database; Tremcore staff unaffected). Cancelling: **one month's notice**; after it ends no access and data deleted (delay set to 14 days, changeable in `app_settings`). Yearly prepaid: **non-refundable**, access kept to the end of the paid year; wording needs a solicitor. Terms, Privacy and data-processing terms drafted as drafts on the website, not yet reviewed. Outlook and Xero connections wanted later (scope to be agreed).
- **8 Nov 2026 — Outlook and Xero roles.** Outlook (Microsoft 365, sent through Microsoft Graph from a Tremcore mailbox) sends the reminder and service emails to clients. Xero creates and emails the invoices. Most invoices will be for extras bought on top of the subscription (toolbox talks, health and safety documents and so on), so an invoice must be raised in Xero **immediately** when a client buys an extra, like a normal system. Needs: a catalogue of extras with prices, a "buy" step in the app, a Xero invoice created and sent on purchase, and the subscription also appearing in Xero. Still to agree: how extras are paid (on invoice terms or at purchase) and who takes subscription card payments (Stripe, synced to Xero). Needs a Microsoft app registration and a Xero app, with secrets held in Railway only.
- **8 Nov 2026 — What the price includes, and the extras (migration 0008).** £14.99/month = 1 site + 1 super admin + 1 manager. Each additional site £7.99/month adds 1 more sign-in user (users allowed = sites + 1, plus goodwill seats Tremcore can grant). Staff who only sign in/out on site are not sign-in users. Extras are flat monthly per company, not per user: **Toolbox Talks £3.99 per company per month** (30 core talks + up to 10 of the client's own, digital acknowledgement and signature, saved PDFs) and **Staff Sign In/Out £6.99 per site per month (corrected, migration 0009)**. Extras are paid for immediately by card and switched on only when Stripe confirms payment. To confirm: VAT on extras, whether the yearly 15% discount applies to extras, how staff sign in (QR code suggested), notice on cancelling an extra.
- **8 Nov 2026 — Correction:** Staff Sign In/Out is **£6.99 per site per month** (not £4.99, not per company). Toolbox Talks stays £3.99 per company.
- **8 Nov 2026 — NO FREE TRIAL (reverses the 7-day trial above).** A business signs up and pays; the account opens only when the payment is confirmed (migration 0011). Monthly or yearly is chosen at sign-up. Because nothing is free, the one-trial-per-domain rule is no longer used. The failed-payment 7-day grace then stop, and the 1-month cancellation notice, stay. Until Stripe is built the app shows a "payment coming soon" step, and sign-up stays switched off in hub Settings.
- **8 Nov 2026 — Team management (migration 0010).** The head-office user invites people by email, chooses view / update / full and which sites each can see, can switch people off, and can make 2FA compulsory for the company. No server secret is needed: the invited person signs up at `/app/?invite=1` with the same email, and on their first confirmed sign-in is set up with exactly what was chosen. Users allowed = sites + 1 (pending invitations count).
- **8 Nov 2026 — First-run set-up for Self-Managed (migration 0012).** After signing up and paying, the head-office user adds their business phone/address and ticks which of ten core checks apply: Fire Risk Assessment; Fire Alarm Testing & Maintenance; Fire Extinguisher Maintenance; Emergency Light Testing; EICR; PAT Testing; Asbestos Management Survey / Register; Legionella (water) Risk Management; Gas Safety Inspection & Maintenance; F-Gas. Ticked checks are added to every site with no date (shown as missing, never green). The list is editable by Tremcore administrators (`core_checks`). Basis labels and frequencies are illustrative and need professional review.
- **8 Nov 2026 — Sign-up form (migration 0013).** Sign-up asks for: name, business name, **number of sites** (1 to 100, with a live price: £14.99 first, £7.99 each extra; yearly £152.90 and £81.50), email address (any address, not just work email), password, and monthly or yearly. Sites are created as "Site 1", "Site 2"... and named, with addresses, in the first-run set-up. Names of people, businesses and sites get a capital on every word (other letters left as typed), enforced in the database and tidied on screen in the app and hub. Hub shows "Unpaid (awaiting payment)" for a sign-up that has not paid. Company number 17507064 is on the website and Privacy notice.

- **8 Nov 2026 — Payments through Stripe Checkout, test mode first (migration 0014).** The sign-up "Pay now" button asks our server (`POST /api/checkout`) for a Stripe-hosted payment page for that company; prices are sent inline (no products to set up in Stripe). The account opens **only** when Stripe tells our server the payment succeeded (`POST /api/stripe-webhook`, signature checked, each event processed once via `stripe_events`); coming back to the app does not open it. Events handled: checkout completed / async payment succeeded, invoice paid, invoice payment failed, subscription deleted. Test mode takes no real money; going live later means swapping the keys in Railway. The Stripe secret key, webhook secret and Supabase service key live only in Railway. Bank details are entered only inside Stripe's own activation, never in our code or chat. Payment methods (card, Direct Debit) are switched on in the Stripe Dashboard (Settings > Payment methods), not in our code: Stripe no longer accepts a methods list in Checkout. Not built yet: changing the number of sites after sign-up (needs subscription updates), VAT (Stripe Tax not set up), extras purchase flow, Xero invoices.

- **16 Nov 2026 — The client passport (Self-Managed), migration 0015.** The home screen for a client is now the passport: a donut score and counts (overdue / due soon / in date / no date), a site picker for multi-site clients, filter buttons, and the checks grouped with a coloured dot **and** a word (so colour is never the only signal). The score is in-date items out of ALL items, so a missing date counts against it and is never green. Opening a check shows basis (with a "general guide, not legal advice" note), last done, repeat period, next due date (suggested as last done + months, editable), notes and certificates (PDF, JPG/PNG, Word; 10 MB each; private storage at `{property_id}/{item_id}/...`, opened through a 2-minute link). Head-office users and site users with `full` can add and remove checks (adding to one site or all sites); `update` users can edit dates, notes and certificates; `view` users see everything and change nothing. Removing a check also deletes its stored documents. `passport_rights()` only tells the screen which buttons to show; the row-level rules still decide what can really be changed (a Level 2 client is tested as unable to edit even by calling the database directly). **Call Tremcore** is now a button at the top of every signed-in client screen (placeholder number `+440000000000` until the real one is known). Not built yet: email reminders, extras, Level 3 Raise a Job screen.

- **16 Nov 2026 — Desktop layout for the client passport.** Head-office users oversee everything on a computer, so the passport is a dashboard, not a stretched phone screen: logo and Call Tremcore in a top bar; a main column with the overview (donut, % in date, clickable totals: all / overdue / due soon / in date / no date), one card per site for multi-site clients (own score and counts; click to filter; a drop-down instead above 12 sites), and a table of checks (check, site, next due, status); a side panel with the account options (team, 2FA, cancel, sign out). One check opens as two columns (details and dates | certificates). On a phone everything stacks into one column. Team, set-up and cancel pages use a medium-width centred layout.
- **16 Nov 2026 — Passport on a phone.** Compact top bar (small logo left, Call Tremcore right); overview with a smaller donut beside the score; the five totals in one row; site cards slide sideways instead of stacking; checks as rows with the status word on the right; the check page stacks details then certificates. The page no longer jumps into the first date box on a phone.
- **16 Nov 2026 — Self-Managed clients email Tremcore, they do not call (changes the "Call Tremcore" rule for Level 1).** The top button on every signed-in client screen reads **Email Tremcore** (opens an email to info@tremcore.co.uk) for Level 1. Levels 2 and 3 keep **Call Tremcore** (placeholder number until the real one is known). Phone mobile layout made more compact: smaller logo top-left, smaller totals and check rows, and the sites as a vertical list: "All sites" first, then each site underneath (only when there is more than one), each tappable to switch the whole passport to that site.
- **16 Nov 2026 — Different checks for different sites.** Each site has its own list of checks. The head-office user (or a site user with `full` control, for their own sites) uses **Checks by site** to tick which checks each site needs: the standard ten plus the business's own, one tick box per site, with All / None per check. A newly ticked check starts with no date ("No date", never green) and copies the standard group, basis and repeat period. Unticking removes it from that site only; if it holds a date, notes or documents the screen names what will be deleted and asks again, and the stored documents are deleted with it. **Add a check** now lets you tick any combination of sites. After first-run set-up (which still adds the ticked checks to every site), a multi-site business is told to use Checks by site to tailor each site. No database change: the existing row-level rules already limit who can add and remove checks.

## App-style passport (16 Nov 2026)
- Aaron's mock-up sets the passport layout: bottom menu on a phone (Home, Compliance, Tasks, Settings), the same menu down the left on a computer.
- Home = Overall Compliance (on track / due soon / overdue / no date; missing is never on track) + Quick Access tiles (Toolbox Talks, Staff Clock In / Out, My Tasks, Emergency Information).
- Compliance has Overview / By Category / Due Soon. My Tasks has Pending / Completed; up to 10 repeating ("customised") tasks per business. Emergency Information is per site: contacts, assembly point, gas/water/electric shut-offs. Settings holds business info, premises, subscription, customised tasks, help, account.
- Toolbox Talks (£3.99 per company) and Staff Clock In / Out (£6.99 per site) are paid extras: always visible with an Add button when not bought; the real screens only open when the database says the business owns the extra (`my_extras()`). Stage 1 Add button emails Tremcore; Stripe purchase is the next stage.
- Tasks and emergency details follow the same rights as checks: Level 1 head office / update / full can change them, view-only and Level 2/3 clients cannot (enforced in the database, tested).

## Buying add-ons online (16 Nov 2026)
- Add on Toolbox Talks / Staff Clock In / Out sends the head-office user of an active Level 1 account straight to Stripe Checkout. Tremcore is not emailed. The add-on switches on only when Stripe's signed message confirms payment.
- Each add-on is its own monthly Stripe subscription on the same Stripe customer (card carries over). Staff Clock In / Out is charged per site (all current sites at purchase); Toolbox Talks per company. Add-ons are monthly even on a yearly account.
- Add-on payments, failures and cancellation are routed by subscription id and can never change the main account's status (tested). A failed add-on payment is not yet acted on beyond Stripe's own retries.
- `monthly_value_pence` now includes active add-ons.
- Staff Clock In / Out: `staff_members` register (people per site, active/not active, up to 300 per site), only usable while the add-on is owned. The QR code per site, the public clock-in page and attendance records are the next stage. Toolbox Talks library and talk management are to be designed later.
- Not yet handled: adding a site later does not yet raise the Staff Clock In / Out quantity.

## Toolbox Talks is per site (16 Nov 2026, migration 0018)
- Toolbox Talks is £3.99 + VAT **per site** per month (changed from per company), same as Staff Clock In / Out at £6.99 per site. Add-ons are always monthly; no yearly discount.
- Buying refusals now say why (not head office, 2FA not finished, not Self-Managed, subscription not active, database update not run).

## Toolbox Talks built (16 Nov 2026, migrations 0020 and 0021)
- 30 core talks across Health & Safety (9), Fire Safety (6), Wellbeing (5), Workplace Responsibilities (5) and Industry Specific (5, matching the property-compliance checks: Legionella, asbestos, gas, emergency shut-offs, pest control). Each has a summary, key points and discussion questions. Content lives in `supabase/tools/make_talks_seed.py`; changes after go-live need a NEW migration. The wording is general guidance and **needs professional review** (shown on every talk screen).
- Up to 10 own talks per company, written by the head-office user only. Visible only while Toolbox Talks is owned.
- Running a talk: pick the site, date and presenter, add each attendee by name, each signs on screen (stored as strokes, not an image). One database call (`record_talk`) saves the record and all signatures together.
- Records are permanent: clients cannot change or delete them, and they keep the talk title and key points as they were on the day. A PDF is made in the browser on demand (`pdf.js`, no outside library), so nothing is stored twice.
- If the add-on stops, the talks and records are hidden, like the staff register.
- Not built yet: assigning a talk to a person in advance, reminders to run talks, a monthly schedule, and tick-box quiz questions.

## Formats, postcodes and the people list (16 Nov 2026)
- Names and addresses start every word with a capital; postcodes are capitals with a space (ME3 8FX), in their own box next to every address; phone numbers are 5 digits, a space, 6 digits (01634 123456, +44 accepted). Enforced by database triggers (migration 0022) and checked on screen with friendly messages (`web/public/app/format.js`).
- Numbers that do not fit that shape (for example 0800 or 999 emergency numbers) are refused on screen for phone fields; the database leaves such text as typed.
- One people list per site (`staff_members`) is shared by Staff Clock In/Out and Toolbox Talks. Talk attendees are ticked from that list; someone missing can be added on the spot. Reachable from Toolbox Talks via "People".

## Staff Clock In / Out built (16 Nov 2026)
- Every site has its own secret QR code (a 32-character random token, address `/clock/<token>`). Replacing it (head office, needs 2FA) stops the old one at once. Printable poster included.
- The public clock page has no login and shows only the names of one site's active people. It never talks to the database directly: our server calls two database functions with the service key; those functions are closed to every browser user. Wrong-code guessing is rate-limited per address.
- Attendance records are made only by the clock function. Managers can only close a record that was left open, and cannot change a start time. Someone who forgot to clock out is shown as "no clock-out recorded"; no time is invented.
- Known gap (Aaron to decide): there is no PIN, so anyone who can see the QR code could clock in as someone else. A per-person PIN is the usual fix if it matters.
- Needs `SUPABASE_SERVICE_ROLE_KEY` set in Railway (same key the payment webhook uses).

## Pay first, at sign-up (17 Nov 2026)
- Signing up now goes straight to Stripe. The login is made (email not yet confirmed) and our server makes the unpaid company with the service key (`signup_prepare`, migration 0024, closed to every browser user), then sends the person to Stripe. Nothing opens until Stripe confirms the payment AND the email is confirmed.
- The password never leaves Supabase: the server is given only business name, name, number of sites, billing choice and email.
- Only a brand-new, unconfirmed login (under 2 hours old) can be prepared; a confirmed or older account can never be re-priced from this route. Returning from a cancelled Stripe page re-uses the same unpaid company.
- If payment cannot be started, the person is told nothing was charged and still has to pay at first sign-in (the old payment page remains as a safety net).
- If the account check (my_access) fails the app no longer assumes "all fine"; nothing opens and the person can try again.
- Open risk: the confirmation email is sent by Supabase's built-in sender, which is limited. A customer who has paid but never receives the email is stuck, so custom email sending must be set up before real customers. A "Send the email again" button is on the screens.

## Business insurance and reading certificates (17 Nov 2026)
- Three insurance checks were added to the first-run list (migration 0026): Employers' Liability (legal basis, wording to be professionally reviewed), Public Liability and Buildings/contents (best practice). Each check can now hold a certificate or policy number and who issued it (the insurer or contractor).
- When a PDF or photo (JPG/PNG) is uploaded, our server fetches it with the person's own token (the database decides if they may see it), sends it to Claude to read, validates the answer (real calendar dates 1990-2100, trimmed text) and returns suggestions only. The boxes are filled in with a gold edge and the button says "Check and save": nothing is saved until the person confirms, because a wrong date would show a false green. Word documents are not read.
- Needs `ANTHROPIC_API_KEY` in Railway (optional `READ_MODEL`, default `claude-sonnet-5-5`). Without it, reading is simply off and people type the details in. Limited to 30 documents per 10 minutes per address; each read costs a small amount of AI usage.
- Open: the privacy page now names the AI provider; whether it keeps documents and its terms must be confirmed before real customers (ICO / DPA review). Hub (Tremcore staff) upload does not read documents yet.

## Insurance added later, and add-ons in Subscription Details (17 Nov 2026)
- On the Compliance page, a head-office user whose sites lack the three insurance checks sees an "Add insurance checks" card; one tap adds the missing ones (no dates, so they show as missing). "We do not need this" hides it on that device only. The same checks can also be ticked in "Checks by site" / "Choose checks".
- Settings > Subscription Details now lists every add-on the business has with its monthly cost (per-site add-ons as sites x price) and an add-ons total; add-ons not yet taken are offered with their price.
- Known gap: the price shown for a per-site add-on uses the number of sites today. Adding a site later does not yet raise the Stripe quantity, so the bill and this figure can differ until that is built.

## Home page: Needs attention instead of Quick Access (18 Nov 2026)
- The Quick Access section is removed. The home page now shows, under Overall Compliance, a "Needs attention" list: overdue checks and tasks first, then those due in the next 30 days (up to 8, with "See all"), counts of each, and a note when checks have no date. Tapping a row opens it.
- Add-ons not yet bought are promoted in the gold Add-ons card; bought ones, and Emergency Information, sit in a small "Your tools" card so they stay reachable. My Tasks is reached from the bottom menu.

## Introductory offer codes (18 Nov 2026, migration 0027)
- Self-Managed introductory offer: first site £7.99 + VAT a month for 12 months (normal £14.99), extra sites the normal £7.99. After 12 months the first site goes back to £14.99 by itself. **Monthly billing only** (a code forces monthly). Assumed "£7.99 per year" meant per month; Aaron confirmed.
- Done as a Stripe coupon (£7.00 off every monthly invoice for 12 months, created automatically as `tc-intro-700-12m`), not a different price, so the reversion needs no manual step.
- One code per prospect (`TC-XXXXXX`), single use, expiry date (14/30/60/90 days), can be switched off. Made in the hub (Offers page) by Tremcore staff with 2FA; clients cannot see or create codes. A code is used up when the first payment is confirmed (not when sign-up starts), and the company's recorded monthly value is reduced by £7 for the offer period.
- The email goes out automatically through Resend (`EMAIL_API_KEY`, `EMAIL_FROM`; the sending address must be on a domain verified in Resend). If it is not set up or fails, the code is still made and the hub shows the link to send by hand.
- Not built: the recorded monthly value is not raised back after 12 months (MRR will read £7 low for that client until set by hand); no reminder before the offer ends.

## 2FA switch (20 Nov 2026, migration 0029)
- **Aaron chose to switch 2FA OFF for everyone while testing.** The rule "2FA compulsory for Tremcore staff and customer head-office users" is now a setting, `enforce_2fa` (Hub > Settings > Two-step sign-in; administrators only). The migration sets it OFF. **It must be switched back ON before real customers use the system** (go-live checklist item).
- When off: the database (`mfa_ok()`) and the sign-in page stop asking staff and head-office users for a code, including people who already set up an authenticator. A company that asked for 2FA for its own site users (`companies.require_mfa`) still gets it.
- When on (or the setting is missing) the strict rule applies exactly as before; the original permission tests run with it on.

## Register your interest (20 Nov 2026, migration 0031)
- The website goes live before the passport. Every "Sign up" button says "Register your interest" and opens `/register/` (switch `PASSPORT_OPEN = True` in `web/tools/build-site.py` and rebuild to put the real sign-up back at launch).
- The form collects name, email, business name, business address, number of sites, and a consent tick. Stored in `interest_list`: the public can only ADD a row; only Tremcore staff can read or change the list.
- Hub "Interest list" page: registered / waiting / link sent / signed up. "Send the sign-up link" emails everyone waiting a plain link (no offer) via `/api/send-launch`; it refuses while sign-up is closed and only marks people as invited after the email service accepted them. Per-person "Send offer code" reuses `/api/send-offer`. People move to "Signed up" automatically when their company becomes active.
- Revenue page has a monthly (12 months) and yearly report. New revenue is estimated from the monthly values recorded on companies, not from Stripe payments (a payments ledger is a later job).

## Thank-you email on registering interest (20 Nov 2026)
- When someone registers on the website the server emails them a branded thank-you (`web/mail-template.js`: black and gold header, wording agreed with Aaron, logo, company footer). Replies go to info@tremcore.co.uk. It is sent once (not again if the same email registers twice) and a failed send never stops the registration. Needs `EMAIL_API_KEY` and `EMAIL_FROM` in Railway; without them nothing is sent.

## Live database set-up (21 Nov 2026)
- New Supabase projects do not give the logged-in role access to new tables automatically (the old test project did). The Hub then fails with "permission denied for table companies". `supabase/tools/build-live-sql.sh` builds one file that sets those default grants first, then applies every migration. Row-level security still decides who sees which rows; anonymous visitors only get the few explicit grants (enquiries, interest list, etc.). Use it for any new empty project.

## Hub layout and "Update now" (22 Nov 2026)
- Hub menu is a left sidebar on desktop (grouped Overview / Customers / Growth / System; page gets the remaining width, up to 1700px). On phones and tablets it is a top bar with a burger button that opens the list.
- When a new version is deployed, a gold "A new version is ready. Update now" bar appears (all signed-in screens). The server reports a build id at `/api/version` (Railway's commit id, or the time that copy started); the app checks every 3 minutes and when the tab is shown again. Nothing reloads by itself, so nobody loses what they are typing.

## Back button and pull to refresh (22 Nov 2026)
- Every Hub page except the Dashboard has a "‹ Back" button at the top (goes to the previous page; if there is none it goes to Clients for client/site pages, otherwise the Dashboard).
- On touch screens, pulling down from the top of any page refreshes the app (installed phone apps have no refresh button). Pull further than about 80px and let go. Typing boxes and scrolling lists are excluded so it does not trigger by accident.

## 23 Nov 2026: cancelling, free access and payment emails
- **Cancelling in the app now also stops Stripe.** The app calls `/api/cancellation` on our server. The database decides who is allowed (head-office user only, via `my_billing_link()`) and works out the end date; the server then sets the Stripe subscription to end on that date (or removes the end date for "Keep my account"). If Stripe refuses, our records are put back, so the two always agree.
- **Free access codes** (migration 0032): staff make them on the Offers page (type "Free access"). Single-use, expiring, can be switched off. Using one opens the account with no Stripe step (`free_activate`, server key only), flags the company `free_access` and value £0. Free accounts are left out of the revenue figures. Intended for testing and for any invited free account.
- **Emails from the Stripe webhook** (only when the email service is set up, never blocks the webhook): a welcome/receipt after the first payment only; a failed-payment email to the head-office user plus a copy to info@tremcore.co.uk.
- **All emails sent by the Tremcore system use the branded template** (black and gold header, logo band, company footer, gold button for links, reply-to info@tremcore.co.uk): thank-you, offer, free access, "now open", welcome/receipt and failed payment. Sign-in emails (confirm address, reset password) come from Supabase and have their own templates in Supabase settings.

## Bulk upload of certificates, Level 1 (23 Nov 2026)
- Compliance page > "Bulk upload": choose up to 20 files (PDF, JPG, PNG, Word, 10 MB each). For PDFs with real text, the browser reads the text itself with plain rules (`web/public/app/certread.js`): what the certificate is (Gas, EICR, FRA, Legionella, insurance and so on), the dates, and the certificate or policy number. **No AI and no outside service reads the documents**, so it works without an Anthropic key.
- Suggestions only: the person checks every row (site, which check it files under or a new check, dates) and presses "Add all". Skipped or unreadable files are not stored. Photos, scans and Word files are not read (the person types the dates). Empty dates show as "No date", never green. A due date worked out from the usual repeat period is flagged.
- The PDF text reader (pdf.js 3.11.174) is loaded from the already-allowed jsdelivr CDN only when bulk upload is used. If it fails to load, rows simply come up as "Needs checking".
- Uses the existing database rules (documents and checks are limited to people who can edit that site), so no new migration. Level 2 and 3 clients are view-only and do not see the button. A Hub version for Tremcore staff is a later item.

## Certificate reminder emails (23 Nov 2026)
- **Level 1:** one summary email per person listing every item due within 30 days or overdue. Sent when an item newly reaches: 30 to 8 days before (once), 7 to 1 days before (once), the due date (once), then weekly while overdue, up to 8 chases per due date. A new due date starts the count again. Items with no date never trigger an email. Stopped or ended accounts get nothing.
- **Who:** the head-office user, plus site users who can update their site (their own sites only). View-only users are never emailed.
- **Levels 2 and 3:** one notice per item as it comes within 30 days: "Tremcore is managing the renewal and will be in touch", to the head-office user only. No overdue chasing.
- **How:** the database (`reminders_pending` / `reminders_mark`, migration 0033, service key only) decides and records, so nobody gets the same reminder twice. The server sends the emails once a day from 8am UK time when `REMINDERS_ON=1` (set on LIVE only). `POST /api/send-reminders` with `Authorization: Bearer <REMINDER_SECRET>` runs it by hand. Needs the Resend email set-up.

## Staff shifts and the shift report (24 Nov 2026)
- Part of the Staff Clock In / Out add-on (Level 1). Each person on a site's list gets weekly shifts: one start and finish time per weekday, Monday to Sunday; an empty day is a day off; a finish earlier than the start means the shift runs past midnight. Table `staff_shifts` (migration 0034), same permissions as the people list (site editors only, only where the add-on is on).
- **Shift report** (People page > "Open the shift report"): by day and person, with the shift, the clock-in and the clock-out, UK time, by week (previous/next), custom dates, one person or everyone, and a CSV download.
- **Colours (Aaron's choices):** start time is **red if even one minute late** (no grace period), **green if 5 or more minutes early**, plain otherwise. Finish time is **red if they left before the end of the shift**, plain otherwise. Words ("12 mins late", "left 30 mins early") are shown next to the colour so it never relies on colour alone. Times are compared to the minute (seconds ignored).
- A past shift day with no clock-in shows a muted "No clock-in recorded" row (not red, as it may be leave or sickness). Days off and days not yet over show nothing.
- **24 Nov 2026 — Tremcore Media page on the website.** New page `/media/` (built by `web/tools/build-site.py`, linked as "Media" in the menu) showing websites, social media, posters and review replies, using screenshots from the Media showcase source. The Red Lion example site lives at `/media/red-lion/` (its styles moved into `red-lion.css` because the site policy blocks inline style blocks; marked noindex; all names, menus, prices and phone numbers are illustrative). No prices or promises on the page; enquiries go to the normal contact form. The 90-second promo video (rendered from the showcase source at 720x1280, 8 MB) is on the page; the server now supports byte ranges for .mp4 so phones can play it. One typo in the video text was fixed ("winning you custom" is now "winning customers"). The menu now collapses to the Menu button below 1180px wide so six links fit.
- **24 Nov 2026 — New home page and matching site look.** The home page is now the design Aaron sent (index.html via WhatsApp): hero with phone mock-up, add-ons (Toolbox Talks, Staff Clock In / Out), "Don't get caught out", and a Websites & media section (website £400 fixed, social media £99/month, review management £9.99/month). Its styling is in `web/public/home.css` (scoped to the home page); fonts moved to `web/public/fonts/` and images to `web/public/img/` because the site policy blocks embedded fonts and style blocks. The same header (centred links), logo banner with slogan, serif gold headings, pill buttons and centred footer now apply to every page through `site.css` and `build-site.py`. Typo fixed: "winning you custom" is now "winning customers". **To check with Aaron:** the add-on prices on the home page (Toolbox Talks £4.99 / £2.99 with the app; Clock In/Out £7.99 / £5.99) differ from the app (£3.99 and £6.99 per site, + VAT); the home page prices do not say whether VAT is included.
- **24 Nov 2026 — Add-on prices follow the website home page (migration 0035).** Toolbox Talks **£2.99** and Staff Clock In / Out **£5.99**, each per site per month + VAT (the "with the Tremcore app" prices; the app has no stand-alone add-on sales, so the £4.99 / £7.99 on the home page are not sold in the app). Only new purchases use the new price; add-ons already bought keep their price. Replaces the earlier £3.99 / £6.99.

- 24 Nov 2026: Website home page shows the Compliance Passport price above the phone: £14.99 a month + VAT (first site), extra sites show "click here for a multi-site discount" (links to Contact) with no price shown; pay yearly and save 15%.

- 24 Nov 2026: Passport app restyled to match the new prototype (Tremcore-Compliance, 24 Nov): bigger home logo, round status icons (tick, !, cross, dash) on every row, arrow on phone rows, segmented gold tabs, flat page titles, full-width Add New Task button. Look only: data, permissions, add-ons and the Email/Call Tremcore button are unchanged. Settings keeps all sections on one page (not separate menu screens). Not copied from the prototype: Core/Other split, document history, task calendar.

- 25 Nov 2026: Media page now has a Prices section from the door-drop flyer: Bespoke website £400 fixed (up to 4 pages); Social Media Management £99/month; Customer Review Management £9.99/month and Poster Design Studio £4.99/month, both free with Social. Prices shown as on the flyer (no VAT wording; to be confirmed with Aaron).

- 25 Nov 2026: Removed the 'Site plans / See your building, not just your records' section from the passport page of the website.

- 25 Nov 2026: Home page 'Websites & media' section now shows all three monthly cards (Social £99, Customer Review £9.99, Poster Design Studio £4.99), matching the flyer and the Media page.

- 25 Nov 2026: The 90-second Tremcore Media video now also sits on the home page, under the media prices.

- 25 Nov 2026: The Self-Managed showcase video (97 seconds, web version 720x1280) replaces the old 20-second walkthrough. It is on the home page under the phone picture, at the top of the passport page, and on What you get. The home button now reads 'Watch the video'.

- 25 Nov 2026: info@tremcore.co.uk is copied (Cc) on every offer email (discount and free access, including Resend) and on the registration thank-you. Not copied: the launch-link emails to the waiting list, payment receipts, reminders.

- 25 Nov 2026: Home hero on a computer: phone beside the headline; the price card and the video side by side underneath. Phone view unchanged (headline, price, phone, video in a column).

- 25 Nov 2026: Home hero on a computer: video bottom-left, price card bottom-right (so the phone and video are not stacked), and the hero phone made smaller (230px).

- 25 Nov 2026: Fixed the tail of the 'g' (and y, p, j) being clipped on gold gradient headings, on the website and in the app, by giving those headings room underneath.

- 25 Nov 2026: Passport app Settings is now a menu list (Business Information, Manage Premises, Subscription Details, Customised Tasks, Help & Support, My account), each row opening its own page with a back arrow, as in the 24 Nov prototype. Same content and saving as before. Not built: Core/Other split, Home Core/Other buttons, task calendar (Aaron chose Settings only).

## 25 Nov 2026 — Core / Other compliance (matches the 24 Nov prototype)
- Every check is now either **Core** or **Other** (`compliance_items.is_core`, migration 0036, default Core so nobody's score changes until they move something).
- The score ring and percentage on the passport app (Home, Compliance, site cards) count **Core items only**. Missing dates still count against the total and are never green. The hub's own scoring is unchanged.
- Who can move an item between Core and Other is the same as who can edit it: Self-Managed clients and Tremcore staff. Level 2 and 3 clients stay view-only (proved in `supabase/tests/01_permissions.sql`).
- Tasks has a List / Calendar toggle; Settings gained Reminder Emails (information only) and Log Out rows; Home gained Core/Other buttons and Quick Access.

## 25 Nov 2026 — Website tweaks
- "What you get": the "Call Tremcore button" bullet is removed from the Self-Managed list (Self-Managed uses Email Tremcore).
- Home: gold "Explore the app" heading above the video. In the video's first scene the headline "Every site. One calm view." is replaced with "The smart way to stay compliant." (re-encoded; poster updated).
- 25 Nov 2026: home 'Explore the app' heading made larger; video now opens with a 3-second still title card 'The smart way to stay compliant.' (also the poster).
- 25 Nov 2026: Explore the app now uses the hero serif font and sits above the video (stacked); video and poster files renamed (-2) so browsers drop the cached old poster.
- 25 Nov 2026: desktop hero phone widened (230 to 275px); Explore the app heading larger.
- 25 Nov 2026: hero phone picture retaken at a real phone shape (it looked stretched); big gold centred play button on every website video (web/public/site.js).
- 25 Nov 2026: 'Ask us a question' drop-down (Free multi-site hub / Website / Social media management) on the home hero and the bottom call-to-action bands. Choosing a subject opens the contact form with that subject chosen; the subject is added to the start of the enquiry message (no database change).
- 25 Nov 2026: contact form's Package box replaced by a Subject box (Free multi-site hub / Website / Social media management); the bottom call-to-action 'Ask a question' on the home page is now the drop-down.
- 25 Nov 2026: sign-up now has Yearly (save 15%) ticked by default; with an introductory-offer code (link or typed) it switches to Monthly because the offer is monthly only. Media video on the home page centred.
- 25 Nov 2026: the gold line under the masthead logo on every website page is now a skyline that copies the buildings inside the logo (SVG, web/tools/build-site.py + site.css .skyline). The line above the footer is unchanged.
- 25 Nov 2026: removed the gold line under the masthead logo; the two logo skylines now sit separately, bigger, either side of the logo, with no line joining them.
- 25 Nov 2026: gold line put back under the masthead; the two skylines are further apart, raised, and stand on the line.
- 25 Nov 2026: the gold line under the masthead is now the same thickness as the skyline outline and runs straight into both skylines so it reads as one piece.
- 25 Nov 2026: masthead line and skylines use the logo's gold; both ends of the line taper to a point like the logo.
- 25 Nov 2026: the divider under the masthead logo is now the logo's own skyline drawn as one graphic: tapering gold line, taller buildings either side of a wide centre gap (where the T is), symmetrical. The old solid line is gone.
- 25 Nov 2026: masthead divider reworked: no line joining the two skylines and none under the buildings; the line only runs outward from each skyline to the page edges, tapering to a point; buildings taller and further apart.
- 25 Nov 2026: masthead skyline divider made subtle: buildings back to the logo's own proportions (smaller), thinner line.
- 25 Nov 2026: gold diamond added in the centre of the skyline divider line.
- 25 Nov 2026: the line between the skylines now tapers to a point at each side of the centre diamond, like the outer ends do.
- 25 Nov 2026: new phone picture (Aaron's supplied render of the app home screen, cut out on a transparent background, /img/app-phone.webp) replaces the old phone on the Home page and is added as a new 'On your phone' section at the bottom of the passport page. Also fixed the call-to-action buttons being pushed apart (class name clash with .up).

## 26 Nov 2026 - Website text changes and price boxes
- Aaron's 9-change list applied (Media page prices heading and Red Lion text; Media "A few questions" section; How it works steps 01-03; What you get heading and text; bottom section heading and text removed, both buttons kept).
- New 7 price boxes on What you get, under the "WHAT YOU GET" label. Styling lives in `web/public/site.css` (classes start `tcp-`), not an inline style block, because the site's security rules (CSP) block inline style blocks.
- Prices shown as supplied by Aaron (Passport 14.99/month, Toolbox Talks 4.99, Clock In/Out 7.99, Website 400 fixed, Social 99/month, Reviews 9.99, Posters 4.99). VAT wording still to be confirmed.

## 26 Nov 2026 - Website text changes, part 2 (changes 10 to 27)
- Passport page: video heading and text, "What it covers" heading and text, every "and more" bullet removed, new "Further services" card (Toolbox Talks, Staff Clock In / Out), "Tailored to your premises" card, traffic-light wording, Privacy cards cut from four to three (the "Rules enforced by the system" card removed), closing wording.
- Home page: top text, Add-ons heading and text, "A clear picture at a glance" card, "Yours to run" card removed, whole "Sound familiar?" section removed, "The passport" section keeps its heading and text with its cards removed and the intro line in place of the small label.
- The What you get page video heading changed to match (same heading as the passport page).
- With cards removed, the Home feature row and the passport Privacy row are now three across so they fill the width.

## 26 Nov 2026 - Prototype v54 saved (design reference only, not live)
- `prototype/app-v54-2026-11-26/` holds the v54 clickable prototype (Claude artifact build) with its four add-ons: Toolbox Talks, Staff Clock In / Out, Reviews, Poster Generator.
- The real app already matches v54's Home, Compliance (Core / Other), Tasks and Settings layout. What v54 adds that the real app does not have: Reviews and Poster Generator add-ons, "Buy Now" cards with a yearly-upfront option (save 15%), an "Unlock all 4 add-ons" bundle, and a bell with task reminders on Home.
- Nothing from v54 has been put into the real app yet; waiting on Aaron's decision on scope.

## 26 Nov 2026 - App Home: Reviews and Poster Generator shown as Coming soon
- Home Add-ons card (Self-Managed only) now also shows Reviews (9.99/month) and Poster Generator (4.99/month) as "Coming soon" cards. Tapping one opens a page with what it will do and its price; nothing can be bought.
- Held back from v54 on purpose: "or a year upfront, save 15%" and the "Unlock all 4 add-ons" bundle. The app's existing rule is that add-ons are charged monthly with no yearly discount, and Stripe has no yearly or bundle price yet. Needs Aaron's decision and new Stripe prices before it can be shown.
- Reviews and Poster Generator prices are shown "+ VAT" like the two live add-ons; VAT wording still to be confirmed.
- Service worker cache bumped to v64.

## 26 Nov 2026 - Website phone picture updated to the v54 Home screen
- `web/public/img/app-phone-2.webp` (from Aaron's screenshot, in a phone frame) replaces `app-phone.webp` on Home (hero) and at the bottom of the passport page. New file name because images are cached for 24 hours.
- The picture shows the v54 Home with four add-ons, "Buy Now", "a year upfront, save 15%" and "Unlock all 4 add-ons". The real app does not offer the yearly price or the bundle (see the entry above), so the website picture is ahead of the app on those two points.

## 26 Nov 2026 - App Home rebuilt to match the v54 picture
- Home order is now: big logo and tagline, Core Compliance card, Quick Access (with icons), Add-ons in a 2 x 2 grid (icon with lock, i, price pcm, Buy Now), then the site list and Needs attention. Before, Needs attention and the site list came first and the add-ons were large single cards.
- Add-on cards for bought add-ons are hidden (they are Quick Access tiles). Reviews and Poster Generator show "Coming soon".
- Still not built, so not shown: "a year upfront, save 15%", the "Unlock all 4 add-ons" bundle, and the task-reminder bell. They need billing set up (yearly and bundle prices in Stripe, database changes) and Aaron's decision.
- The "Welcome, Name" heading is kept for screen readers only (hidden on screen), as the v54 design has no welcome line.
- Service worker cache v65.

## 26 Nov 2026 - Add-ons can be paid yearly upfront (migration 0037)
- Each live add-on (Toolbox Talks, Staff Clock In / Out) can be paid **monthly (default)** or **once a year upfront at 15% off**: monthly x 12 x 0.85, rounded to the nearest 10p, per site. Toolbox Talks £30.50, Staff Clock In / Out £61.10, per site, + VAT. The database works the price out (`extras.yearly_pence`), so changing a monthly price changes the yearly one too.
- A yearly add-on is its own Stripe subscription with a 12-month interval; checkout sends `interval` (month or year, anything else is monthly), the database (`extra_checkout_info(code, interval)`) says what to charge, and the webhook passes `interval` to `apply_stripe_event`, which records `company_extras.billing_interval`.
- The hub's monthly value counts a yearly add-on as one twelfth (`extra_monthly_value`), so the recurring-revenue figure stays a monthly figure.
- App: add-on cards say "or £X a year upfront · save 15%"; the add-on page has a monthly / yearly choice (monthly pre-selected) and the 12-month rolling contract wording; Settings shows a yearly add-on per year. The old sentence "no yearly discount" is gone.
- The 12-month rolling wording ("renews for a further 12 months unless you request cancellation at least 30 days before the renewal date") is copied from the v54 prototype and **needs professional review**. Cancelling a yearly add-on in Stripe is still done by Tremcore; there is no self-service cancel yet.
- Not offered: the "Unlock all 4 add-ons" bundle, and a yearly line on Reviews / Poster Generator. They are Coming soon and cannot be bought, so they stay without a yearly or bundle offer until built.
- Tests: 12 new database checks (363 pass), 5 new web checks (602 pass). Service worker cache v66.
- Before this works on a real project, migration 0037 must be run in Supabase (staging first, then Live). Until then the add-on page still loads but buying gives the "database update needed" message.

## 26 Nov 2026 - Yearly upfront is pre-selected on the add-on page
- On the add-on page "Yearly upfront" is chosen by default (Aaron's request); the client can switch to Monthly. The server and database still treat "no choice" as monthly. Service worker cache v67.

## 26 Nov 2026 - Poster Generator built into the real app (migration 0038)
- New add-on `posters`: £4.99 a month for the whole account (not per site), £50.90 a year upfront, bought like the other add-ons (monthly or yearly, Stripe). Migration 0038 adds it to `extras`. It is a live card on Home (no longer "Coming soon"), a Quick Access tile once bought, and in Settings.
- The tool is the v54 prototype page, kept at `web/addons/posters.html` (outside the public folder, so it is not reachable as an ordinary file). Changes from the prototype: no sample pub details (business name is filled in from the company, everything else starts blank, default colours are Tremcore black and gold), downloads use the browser's normal download, and saved settings go to the app through a message instead of the page's own storage.
- How it is opened: the app asks `POST /api/addon-ticket` (with the user's own sign-in token). The server asks the database (`my_extras`) whether that business owns it, and only then returns a 10-minute signed link to `GET /api/addon-page`. The page is shown in an `<iframe sandbox>` with no `allow-same-origin`, so it cannot read the app's sign-in. The page has its own content rules (inline code allowed, scripts only from jsdelivr, fonts from Google Fonts, no network calls, only framable by our own app).
- Outside libraries used by the page (pinned, from jsdelivr, which the app already allows): html2canvas 1.4.1, jsPDF 2.5.1, qrcode-generator 1.4.4, JSZip 3.10.1, plus Google Fonts. Not tested against the live CDN from the cloud workspace (it blocks those sites); needs one real look in a browser.
- Poster settings (brand, logo, saved posters) are kept in the browser for that business (`tc-poster-<company id>`), not in the database yet. A different computer or browser starts fresh.
- The "Unlock all 4" bundle is still not offered (Reviews is not built).
- Also: drop-down boxes (website contact form, and the app) now have a gold arrow. Service worker cache v68.

## 27 Nov 2026 - Unlock-all bundle card, Help & Support page, media heading
- **Bundle card** "Unlock all 4 add-ons" (£14.99 pcm + VAT, "Save £8.97 a month" = 2.99 + 5.99 + 9.99 + 4.99 - 14.99, one site) now sits under the add-on cards on Home and pulses (stops pulsing for people who have reduced motion switched on). It opens a page listing the four add-ons with "Coming soon", and cannot be bought yet, because Reviews is not built and we should not sell a product that is not delivered. When Reviews exists, the bundle needs its own add-on row, Stripe checkout and database rule (not built). Prices for per-site add-ons are for one site; how the bundle is priced for several sites is not decided.
- **Help & Support** (Settings, Help & Support) is now a searchable list of short answers in groups (Compliance, Tasks, Add-ons, Toolbox Talks, Staff Clock In / Out, Poster Generator, Emergency) plus "Still stuck? Report an Issue". Based on Aaron's v54 screenshot, but the answers are rewritten for what the real app does today (the prototype describes some things the real app does not have, such as scanning paper, a bespoke talk request and Delivery records). Report an Issue opens the person's email app with the report ready to send to info@tremcore.co.uk; it does not send from the server, so nothing is stored in the hub. The "within 48 hours" promise is from the prototype text. Answers should be re-read by Aaron.
- **Website**: the "Ninety seconds, start to finish" heading is now "Explore our media section" on the Home page and the Tremcore Media page.
- Service worker cache v70.

## 27 Nov 2026 - Full compliance report (PDF)
- The Compliance screen has a "Download full report (PDF)" button, available to every client user who can see the passport (including view-only Level 2/3).
- The report shows business, sites, date, Core score, counts (in date / due soon / overdue / no date), a by-site table for multi-site clients, then every check per site (Core, then Other) with basis, last done, due date and status. Missing dates are "No date entered" and never in date.
- It carries the standing note that the basis wording is a general guide, not legal advice. Made in the browser with the existing PDF writer (no new packages); respects the site filter.

## 27 Nov 2026 - Flyer code TREM2428 and staff-set offer prices (migration 0039)
- TREM2428 is a standing "flyer" code: first site GBP 12.99 a month + VAT for 12 months (normally 14.99), then the normal price by itself. Extra sites stay at the normal price. Monthly billing only.
- A flyer code never expires and can be used by any number of NEW sign-ups (it stays active and counts uses). It only attaches to a company still on trial, so it can never be put on an account that already pays. Staff can switch it off at any time in Hub > Offers.
- Staff can now set the first-site price on any offer code (hub box, default 7.99) and make more flyer codes (own code text and price) from Hub > Offers > Flyer code.
- One-prospect codes are unchanged: one use, for one email, with an end date.

## 27 Nov 2026 - Revenue & growth: click any column heading for a line chart
- On Hub > Revenue & growth every number column heading (Registered interest, Signed up, New monthly revenue, New yearly value, and New clients / Self sign-ups) opens a line chart over the periods shown (monthly or yearly view).
- Line segments are green where the figure rose on the period before, red where it fell, grey where level. The chart has Download PDF (chart plus a figures table) and Print (prints just the chart).
- Built with the existing no-package PDF writer (new chart block). Figures are the same as the table (recorded values, before VAT).

## My Tasks are calendar-style events (migration 0040)
- Tasks now work like a phone calendar event: title, location, all-day or time, date, repeat (day, weekday, week, 2 weeks, month, 3 months, 6 months, year, custom with an end date), up to two email alerts, Routine/Urgent priority, URL and notes. List and Calendar views; repeating tasks show on every day they fall on.
- Completing a repeating task finishes it and creates the next one; Skip moves it on; deleting a repeating task asks "this one only" or "all future". Limit of 10 repeating tasks per company stays.
- Alerts are emails from the system (`runTaskAlerts`, every 5 minutes, only when REMINDERS_ON=1). All-day tasks alert from 9am.
- Migration 0040 must be run on Supabase before the new Tasks screen works. Old repeat_months tasks are converted automatically.
- Emergency Information headings are Assembly Point, Gas Company / Water Board / Electric Board Phone Number, and Other Numbers.

## Hub search across all clients
- A search box at the top of the hub menu searches client names, sites and every compliance record (title, notes, group) across all clients, e.g. "gas" or "EICR". Results link to the client or site. Staff only; it uses the same database permissions as the rest of the hub.

## No contact button at the top of the passport (27 Nov 2026)
- Aaron asked for the Email Tremcore / Call Tremcore button at the top of client screens to be removed for everyone. The hub and website never had it. This replaces the earlier rule that every client screen has a contact button.

## Home front page matches Tremcore reference v54 (27 Nov 2026)
- Home now has the bell (red dot when anything is overdue or due soon; tapping it jumps to Needs attention), a 230px logo, a 118px gradient doughnut and the wording "compliant / due soon / action needed". Checks with no date still show as grey "with no date" and the percentage still counts them against the total (missing is never green).

## Discount code tally and Current subscribers (27 Nov 2026)
- Hub Offers: a "Discount code tally" card shows how many clients signed up with any code and with TREM2428 (the £12.99 flyer code), split into paying, on trial and cancelled, with one row per code.
- Hub Revenue & growth: new "Current subscribers" column (and tile) with the same line chart, Monthly/Yearly buttons, PDF and print. Subscribers are counted from the clients subscribed today by the period they joined, so earlier points leave out people who have since cancelled (no cancellation dates are recorded yet).

## Desktop layout of the passport (27 Nov 2026)
- All desktop-only changes live in `@media (min-width:960px)` blocks at the end of `web/public/app/style.css`, so phones and tablets are untouched. Same 250px menu on every screen, headings left-aligned, the Core Compliance card reads top to bottom like the phone, the Unlock-all bar stacks inside the side column, and Tasks has the site picker on top with tidy rows. Do not move phone rules into these blocks.

## Tremcore Managed hub area, phase 1 (migration 0041, 27 Nov 2026)
- New hub area "Tremcore Managed" (Customers group): Overview of managed (Level 2/3) clients, and Managed offer codes.
- SUPERSEDED by 0042: managed clients are billed through Stripe. A managed code (kind 'discount', flagged `managed`, price per site set when it is made) makes sign-up pay through Stripe at price x sites, monthly, no coupon; when payment clears the database makes the company Level 2 with EVERY add-on open and uses the code up. 'Make an existing client managed' only changes the hub record, so Stripe must be updated by hand. "Make an existing client managed" does the same for a current client.
- Planned next, each its own push: (2) floor plan tab saved per site in the database, with the published copy behind the QR code; (3) invite-only landlord sub-hub: free to the landlord, fixed price per site set by Tremcore and not changeable by them, not advertised; site doughnuts overview; tenant invites with "paid by landlord/tenant" and "managed by landlord/tenant"; landlord picks the Core items that auto-fill every invited tenant's app.
- Floor plan needs the CSP changed to allow its QR library (qrcodejs) and fonts, or those bundled into the repo, because the app's CSP allows only the supabase-js CDN.

## Floor plan, Tremcore Managed phase 2 (migration 0043, 27 Nov 2026)
- Hub > Tremcore Managed > Floor plan: pick a client and a site, draw the floors (the module Aaron supplied), mark the key points, Finish to make the QR poster. Plans are saved per site in the database (`floor_plans`, one row per site, all floors in `data`; photos of the dots are kept inside the plan as small pictures). Only Tremcore staff (with 2FA) can change them; a client can only read their own sites' rows.
- The editor is `web/addons/floorplan.html`, served like the Poster Generator: a signed ticket (staff only, checked with the staff member's own sign-in), then a locked-down frame with its own looser content rules. The frame cannot reach the hub's sign-in; the hub gives it the plans and saves what it sends back. The module's QR library is our own `qr.js`, built into the page (no cdnjs). Fonts are still Google Fonts (allowed only for this page); it falls back to system fonts if blocked.
- QR code address: `/f/<32-character secret key>` (key made per site, cannot be guessed). It shows ONLY the published copy of each floor (made when Finish is pressed), never drafts, with the module's visitor view and liability notice. The database gives the page to the server only (service key); the page itself has no network access and cannot be framed or indexed.

## Landlord sub-hubs, phase 1 (migration 0044, 27 Nov 2026)
- Invite-only, not advertised, free to the landlord. Tremcore sets one FIXED price per site when creating the landlord (hub > Tremcore Managed > Landlord sub-hubs); the landlord can read it but the database refuses any change. It is the price a tenant pays Tremcore when the tenant is paying.
- The landlord chooses the core checks they want to see (`landlord_core`); these fill into every invited tenant's Core list, in all payment/management cases. Landlord sign-in needs 2FA. The overview counts only the chosen core items, missing counted against the total.
- Rules for invites (next steps): tenant pays = fixed price applies and the tenant controls the app. Landlord pays + managed by tenant = tenant controls the app and makes their own login. Managed by landlord = the landlord creates the login for each site in their sub-hub and controls that site's app.

## Standard prices set from the hub (migration 0045, 28 Nov 2026)
- Hub > System > Prices (administrators only): Level 1 monthly and yearly prices (first site, each extra site) are stored in `app_settings` key `prices`; add-on prices are `extras.price_pence`. Changes need 2FA and are made through `set_prices` / `set_extra_price`.
- The payment server reads them through `public_prices()` (kept 60 seconds) when it makes a payment page and writes sign-up emails; if the database fails or sends odd values it falls back to the built-in prices in `billing.js`. `/api/prices` serves them publicly (short cache) for the website and app.
- Existing subscribers keep what they pay. Planned next: website and app show these prices (instead of typed-in text), then a custom price per client that also updates Stripe.

## Prices for one client (0046)
- Administrators (with 2FA) can set a client's own prices: monthly and yearly, first site and each extra site, and each add-on. A blank box means the standard price from the Prices page. Level 1 clients only (Managed clients are priced per site when made managed).
- Saving goes through the server (`/api/client-price`): the database stores the prices first (`set_client_prices`), then the client's Stripe subscription lines are changed so the NEXT invoice uses the new prices (no proration, no refund, no extra charge). If Stripe refuses, the database prices are put back.
- Add-on prices set for a client also apply if they buy that add-on later (`company_extra_prices`); yearly add-on price = 12 months less 15%.
- The client's app shows their own prices (`my_prices`). The monthly value in the hub uses them (`base_monthly_value`, used by the Stripe event handler).
- Changing the standard prices never changes what existing subscribers already pay in Stripe.

## Phone app (iPhone and Android), first build (migration 0047, 30 Nov 2026)
- Decided: the native app is the web app wrapped with Capacitor, in `native/` (its own npm packages; `web/` stays build-free). See `docs/NATIVE-APP-PLAN.md` for the reasons, costs and Aaron's to-do list. The app copies `web/public/app`, images and fonts in at build time and talks to the website's server (test site when built from `setup`, live site from `live`).
- The phone app sells nothing (store rules): no sign-up, no add-on cards, no Pay now / Buy Now; an unpaid account is told to finish on the website. Cancelling stays available. `web/public/app/native.js` is the bridge; the app code asks `TCN().native`.
- Push notifications: reminders and task alerts also go to the person's phone(s) when the server has the Firebase (Android) / Apple (iPhone) settings; otherwise email only. `push_tokens` has no policies; `push_register` / `push_forget` work on the signed-in person's own rows, `push_targets` / `push_disable` are service-key only. `task_alerts_pending` now includes `profile_id`.
- Server: cross-origin calls are allowed from the app's own origins only (`capacitor://localhost`, `https://localhost`), for the `/api/...` and `/config.json` calls; the add-on pages may be framed by the app.
- Builds happen on GitHub (`.github/workflows/native.yml`): Android APK on every push to `setup`/`live`; signed store builds once the secrets are set. Aaron's Mac cannot run a current Xcode.
- The test Supabase project ("TREMCORE Test") was found to be missing migrations 0032-0046 (live has them all); they must be run before 0047.

## "Get the app" hand-off after sign-up (30 Nov 2026)
- Sign-up and payment stay on the website (store rules). After a successful payment the welcome page (`/app/?welcome=1`) now ends with a "Get the app" section: App Store / Google Play buttons (only the right one on a phone), and an "Open the app" link (`co.uk.tremcore.passport://app`) for a phone that already has it. Not shown after a cancelled payment, and never inside the app itself.
- The welcome email carries the same store links. Until the apps are published both say "coming soon" and point to `/app/` on the phone.
- The links are two server settings, `APP_STORE_URL` and `PLAY_STORE_URL` (Railway), served to the browser through `/config.json`. Aaron fills them in once the store listings exist; nothing else changes.
- The native projects register the `co.uk.tremcore.passport` link scheme (Android manifest and iOS Info.plist) so the "Open the app" link works. Web checks: 743.

## Reading certificates: live site was failing (fixed 30 Nov 2026)
- Every document read on the live site had failed since 26 Nov: the Anthropic key in Railway is an organisation-wide key, and Anthropic now insists such requests name a workspace. The server already supports `ANTHROPIC_WORKSPACE_ID`; it was never set. Aaron to add it in Railway (Live environment) from the Anthropic Console (Settings > Workspaces; the ID starts `wrkspc_`), or replace the key with one made inside a workspace.
- The default model name in the code (`claude-sonnet-5-5`) was not a real model and would have failed next. Default is now `claude-opus-5` (`READ_MODEL` still overrides).
- Set-up problems (wrong key, missing workspace, unknown model) now give the person a message saying Tremcore has to fix the server, instead of implying the document was unreadable. 3 new web checks.

## Reading certificates without an AI service (30 Nov 2026)
- Anthropic refused Tremcore's API account, so the server's AI reading has no service behind it for now. The passport now has a second-best reader: when the server says reading is not set up (or fails), a PDF with real text is read in the browser with the plain rules in `certread.js` (the same reader the bulk upload uses) and the issue date, expiry date and certificate/policy number are filled in for checking. It works both on upload and on "Read details" for a stored PDF (downloaded with the person's own token).
- Limits: it cannot read photos or scanned PDFs (no text inside), and it does not find the provider. Those need an AI service; the server code is ready for one (Claude through Amazon Bedrock, Google Vertex or Microsoft Foundry would need only the client swapped). Aaron to decide which account to open.
- sw.js cache v90. 3 new web checks (749).

## Reading certificates through Microsoft Foundry (30 Nov 2026)
- Anthropic refused Tremcore a direct account, so Claude is reached through Microsoft Foundry (Azure) instead. Microsoft bills it on the Azure subscription at Anthropic's standard rates. The reading code is unchanged: Foundry speaks the same Messages API at `https://<resource>.services.ai.azure.com/anthropic/v1/messages` with the same `x-api-key` header, so only the three Railway settings differ (`ANTHROPIC_API_BASE`, `ANTHROPIC_API_KEY`, `READ_MODEL` = the Foundry deployment name). PDF and photo reading work the same.
- Aaron's steps: paid Azure subscription (pay-as-you-go with a card; free or credit-only subscriptions are refused for Claude), a Foundry project, deploy `claude-opus-5` (deployment name `claude-opus-5`), take the Target URI and key from the deployment's details, put the three settings into Railway (Live and production).
- The in-browser text reader stays as the fallback whenever the server cannot read.

## Managed clients run everything except the compliance records; packages; add-ons only (migration 0048, 1 Dec 2026)
Aaron asked for three changes on 1 Dec 2026. All three are enforced by the database (0048), not just by hiding buttons.
- **Managed clients (Levels 2 and 3)**: the compliance records (checks, dates, certificates, renewals) are view-only for the client, with certificates still openable and downloadable. Everything else now follows the Self-Managed rules by role and permission: My Tasks, Emergency Information, Staff Clock In / Out, shifts, Toolbox Talks, posters. Before, a managed client could change nothing. New database functions `can_edit_compliance` / `can_manage_compliance` guard the compliance tables; `can_edit_property` / `can_manage_property` no longer look at the level. `passport_rights()` returns both pairs plus `has_passport` and `level`. Assumption to confirm with Aaron: "core element of the compliance" was taken to mean ALL compliance records (Core and Other); switching Other to client-editable is a small change.
- **Packages** (hub > System > Packages, administrators with 2FA): a named bundle with its own monthly price for the first site and each extra site (yearly = 15% off, nearest 10p), a description shown at sign-up, whether it includes the Compliance Passport, and which add-ons it includes. `set_package` / `delete_package` (a package a client is on cannot be deleted; switch it off instead). `packages_public()` lists the active ones and is included in `/api/prices`. A package sign-up pays the package price through Stripe; when it clears, the included add-ons open at £0 (`companies_package_start` trigger) and the account is valued at the package price (`base_monthly_value`). Discount / access codes are not combined with packages or add-ons-only.
- **Add-ons only**: a business can sign up for add-ons without the passport (`companies.has_passport = false`). Their chosen add-ons are kept in `signup_extras` until the first payment clears, then opened at their price (per site where charged per site, yearly if they chose yearly). The database hides compliance records, tasks and emergency information from them (policies now require `passport_on`); the app shows Home (their add-ons, plus an "Add the Compliance Passport" card that emails Tremcore) and Settings only. They can still buy more add-ons in the app. Adding the passport later is done by Tremcore for now (set `has_passport`, Stripe by hand).
- Sign-up form: "What would you like?": the Compliance Passport, each active package, or Add-ons only with tick boxes; the price follows the choice and the number of sites. The server builds the matching Stripe page (`packageCheckoutParams`, `addonsCheckoutParams`); the pay-later route reads the choice back through `billing_plan()`. Hub client page shows the plan. 454 database checks.
- Migration 0048 must be run (test project, then live) before any of this works on a site.

## Add-ons-only home and menu (1 Dec 2026)
- Aaron supplied mock-ups: for an account with no passport, Home shows the logo and tagline, one card per add-on owned (icon, name, one-line blurb, green "Unlocked", an "i" that explains the add-on and offers to open it), and the bottom bar is Home plus one tab per add-on (Talks, Clock In, Posters). Rota and Hours stay inside Clock In so the bar never exceeds five tabs.
- Agreed changes to the mock-ups: no bell (nothing to alert these accounts about), no "add the passport" card inside the app (store rules; the hub switches the passport on), and Settings is reached from a round account button at the top-left of Home rather than a tab. The earlier upsell card is gone. sw.js v92; 779 web checks.

## Phone app: blank black screen fixed, and a start-up safety net (2 Dec 2026)
- Cause of the black screen on BOTH iPhone (TestFlight build 14) and Android (internal testing): Capacitor's built-in file server answers any address without a file extension with the root `index.html`. The bundle's root page only redirected to `/app/`, which has no extension, so the phone served the redirect page again, for ever, and nothing was ever shown. Confirmed in Capacitor's own code (`Router.swift` on iOS; `WebViewLocalServer.java` `html5mode` on Android).
- Fix: `native/scripts/build-www.js` now writes the app page itself as the root `index.html`. Every file it needs is referenced by an absolute path with an extension, so it works from the root; the app's own `history.replaceState(.., '/app/')` and `/app/?from=push` still resolve to the same page.
- Safety net: `web/public/app/boot.js` is loaded first on the app page (a separate file: the app page's CSP allows no inline scripts). If a script or stylesheet fails to load, if anything throws, or if the very first screen is never replaced within 15 seconds (checked against the original DOM node, so later in-app "Loading…" screens can never trip it), it shows a plain "Sorry, something went wrong" message with the reason and a Try again button, instead of a blank screen. Missing images are noted but do not trigger it. 3 web checks (782). sw.js v93.
- Android: `minSdkVersion` 24, `targetSdkVersion`/`compileSdkVersion` 36, and `versionCode` now rises on every GitHub build run (Google Play refuses a repeated number). Firebase `google-services.json` is a GitHub secret; the Firebase service account is in Railway (`FCM_SERVICE_ACCOUNT`, both environments). Play Console app created, package `co.uk.tremcore.passport`, internal testing release live; testers must use the same Google account in the Play Store app as on the join link.

## Free access codes: the pay-later route could not open the account (2 Dec 2026)
- A person who signed up with a free code, confirmed their email and then signed in was told "we could not open your free access". The server read the company's offer code with the person's own token, and the database (rightly) hides an unopened company from its own head-office user. It now reads that one field with the server key; the company id still comes from the person's own token. The refusal reason is logged too. Test accounts on the test site: codes TC-TESTAPP (used), TC-TEST2, TC-TEST3.

## TestFlight: new builds reach the public-link testers by themselves (2 Dec 2026)
- Apple's internal TestFlight group gets every build automatically; an external (public link) group only gets builds that are added to it, and each needs a beta review submission. Testers on the public link were still on build 14 (the black screen) while builds up to 22 sat in the internal group. Build 22 was added by hand through the App Store Connect API.
- `native/scripts/testflight-distribute.js` now runs in the build after the upload: it waits for Apple to process the build, adds it to every external group and submits it for beta review. It never fails the build. Longer term, a tester who should get every build instantly can be made an internal tester by adding them as a user in App Store Connect.

## Buying inside the phone app: Apple and Google in-app purchases (migration 0049, 3 Dec 2026)
- Aaron's decision: people must be able to sign up and buy in the app, so the app now sells through Apple and Google (15% to the store at Tremcore's size) with RevenueCat in between. Plan and Aaron's set-up steps: `docs/IN-APP-PURCHASES.md`. Sold in the app: the Self-Managed passport in site bands (1 / 3 / 6 / 10 sites at today's standard rates for that many sites; over 10 sites: the website) and the three add-ons at one flat price per business. Packages, discount codes, free codes and Managed codes stay on the website.
- Packages are now offered only through the link Tremcore emails (`/app/?signup=1&package=<code>`, copied from hub > Packages), never listed openly (Aaron, 3 Dec: "built in the hub and then emailed with a code").
- Database (0049): `companies.billed_by` (stripe / apple / google / none), `site_cap`, `store_product`, `store_expires_at`; `company_extras.source` and `store_expires_at`; `store_events` (each RevenueCat event once); `properties_site_cap` trigger (a store band caps the sites, for everyone); `store_apply` (service key only) opens / cancels / expires the passport or an add-on from a store event; `base_monthly_value` values a store band at the hub's standard prices; `my_extras` tells the app where an add-on was bought. A business already paying through Stripe cannot be re-billed by a store; a lapsed account can subscribe again from the app.
- Server: `/api/rc-webhook` (Authorization = `RC_WEBHOOK_SECRET`), maps RevenueCat events to start / cancel / uncancel / expire / issue; sandbox events only where `RC_ALLOW_SANDBOX=1` (the test site). `/config.json` carries RevenueCat's public keys (`RC_IOS_KEY`, `RC_ANDROID_KEY`).
- App: sign-up is allowed in the app (passport only, store-priced by band, no codes); an unpaid account subscribes through the store on a screen with the renewal terms and a Restore purchases link; add-on cards show the store's price and buy through the store; a store-billed account has "Manage my subscription" (the phone's subscription settings) and "Restore purchases" instead of the Stripe cancel button. Until the RevenueCat keys are set in Railway the app sells nothing (cards hidden, unpaid accounts told it is not switched on yet).
- Native: `@revenuecat/purchases-capacitor` 11 (the last for Capacitor 7); Android activity `launchMode` is `singleTop` as RevenueCat requires. 23 new database checks (467); 23 new web checks (805). sw.js v94.

## Phone app: native plugins are reached through Capacitor.Plugins, not registerPlugin (3 Dec 2026)
- Aaron reported that Open on an uploaded certificate did nothing in the iPhone app. Cause: `native.js` asked `window.Capacitor.registerPlugin(...)` for the Browser, PushNotifications and Purchases plugins, but that function only exists in `@capacitor/core`, which this no-build app never loads. The phone's own bridge publishes each plugin as `window.Capacitor.Plugins.<name>` (iOS `JSExport.swift`, Android `JSExport.java`), so every plugin call had been silently skipped: no document opening, no push registration, no store.
- Fix: `plugin()` in `web/public/app/native.js` uses `Capacitor.Plugins[name]`, and if a bridge publishes only `PluginHeaders` it builds the plugin from them with `nativePromise` / `nativeCallback`, exactly as `@capacitor/core` does. The test fake in `web/tests/run.js` is now shaped like the real bridge (no `registerPlugin`), with two new checks for Open in phone mode. Needs a new phone build (the app's files are inside the app).

## Phone app: documents open in a viewer inside the app (8 Dec 2026)
- After the plugin fix (build 27), Aaron still saw "nothing at all" on Open on his iPhone (iOS 27.2), although the server logs show the phone's browser fetching every file successfully and the files come back as proper PDFs and images with the right type. So the fault is in how iOS presents the Safari sheet (a known iOS 27 problem with the Browser plugin), not in storage or permissions.
- Decision: in the phone app a photo or PDF now opens in an in-app viewer (`viewDocInApp` in `web/public/app/passport.js`): the file is fetched through the signed-in session and shown over the page, a photo as an image and a PDF drawn page by page with pdf.js (the reader the app already uses for certificates, up to 40 pages). Nothing depends on the phone's browser. Word documents still go to the phone's browser, now asked for explicitly as a full-screen sheet. The website is unchanged (new tab through a short-lived link).

## Reading certificates through Amazon Bedrock instead of Microsoft Foundry (9 Dec 2026)
- Microsoft was abandoned: Claude is only offered in East US 2 and Sweden Central, is hidden on free-trial or credit subscriptions, and Aaron's Microsoft 365 tenant would not let him upgrade the trial or add a pay-as-you-go subscription. Aaron chose Amazon.
- Amazon Bedrock speaks the same Messages API at `https://bedrock-runtime.<region>.amazonaws.com/anthropic`, so the reading code is unchanged apart from the key header: Amazon wants `Authorization: Bearer <Bedrock API key>`, Anthropic and Microsoft want `x-api-key`. `readAuthHeaders` in `web/server.js` picks by the address. Amazon's error wording (`inference profile`, `access`) is treated as a set-up problem like Anthropic's. Model: `eu.anthropic.claude-sonnet-4-6` for now (Amazon refuses the Claude 5 models to a new account, `403 not available for this account`, until it has usage history; Sonnet 5 was Aaron's choice and is a one-setting change when Amazon allows it). EU routing keeps the documents in Europe; the account is tied to Stockholm (`eu-north-1`), Amazon's new-account set-up refuses other regions. Railway settings: `ANTHROPIC_API_BASE`, `ANTHROPIC_API_KEY`, `READ_MODEL` as in `.env.example`.
- The Bedrock API key is a long-term key made in the Bedrock console; Amazon dates them, so note the expiry and make a new one before it runs out.

## Server calls from inside the phone app were refused as "Not allowed" (9 Dec 2026)
- Every `/api/...` handler checked that the request's Origin matched the website; the phone app's own address (`capacitor://localhost` on iPhone, `https://localhost` on Android) failed that check, so Read details in the app answered "Not allowed." (the CORS headers had been opened for those addresses on 2 Dec, but not this per-handler check). `originAllowed(req)` in `web/server.js` now accepts the website itself or the app's two addresses, and all twelve handlers use it. A failed read in the app is now shown in red, not green (an item note can be `{ err }`).
- Reading after an upload was already automatic (the app reads a PDF or photo as soon as it is uploaded); it was this refusal that made it look as if nothing happened.

## Read results: due date worked out, and every box can be cleared (9 Dec 2026)
- A certificate that states the date it was done but no expiry (an EICR, a gas safety record) now gets its next due date worked out from the repeat period when it is read, exactly as if the date had been typed; before, only typing triggered that. The worked-out date is highlighted for checking like the rest.
- Last done, Next due date, Certificate number and Issued by each have a Clear link (`data-clear`): an iPhone's date picker inside the app has no way to empty a date, so a wrong read could not be removed. Clearing drops the highlight and saves as empty.
