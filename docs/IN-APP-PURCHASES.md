# Buying inside the phone app (Apple and Google in-app purchases)

Decided by Aaron on 3 Dec 2026. Until now the phone app sold nothing (Apple and Google reject apps that sell subscriptions outside their own payment systems). Aaron wants people to be able to sign up and buy in the app, so the app now sells through Apple and Google, who take 15% (both stores' small-business rate while Tremcore is under $1M a year).

## What is sold where

| | Website (Stripe) | iPhone / Android app (Apple / Google) |
|---|---|---|
| Self-Managed passport | Per site: first site + each extra site, monthly or yearly | **Site bands**, monthly or yearly: 1 site £14.99, up to 3 sites £30.97, up to 6 sites £54.94, up to 10 sites £86.90 a month (yearly 15% off). More than 10 sites: the website. |
| Add-ons (Toolbox Talks, Clock In / Out, Poster Generator) | Per site where charged per site | **One flat price per business** at today's first-site price: £2.99, £5.99, £4.99 a month (yearly 15% off) |
| Packages built in the hub | Yes, by a code Tremcore emails (link `?signup=1&package=<code>`); not listed openly | No |
| Discount codes, free access codes, Managed codes | Yes | No |

A business that buys in the app has a **site cap** from its band. Adding a site beyond the cap is refused by the database; the app offers the next band up (a product change in the store, charged pro rata by the store).

## How it works

- **RevenueCat** sits between the app and the two stores: the app asks it for the products and prices, makes the purchase through Apple or Google, and RevenueCat tells our server by webhook when a subscription starts, renews, is cancelled or expires. We never see card details and never store receipts.
- The app signs the person in to RevenueCat with their Supabase user id, so every store event carries the user id; the server maps that to their company (they must be the head-office user).
- **Server** (`/api/rc-webhook`, checked with a shared secret in the Authorization header) records each event once and calls `store_apply` in the database with the service key. The database opens or closes the subscription / add-on and keeps `source` (`apple` / `google` / `stripe` / `package` / `free` / `tremcore`) on the company and on each add-on, so the hub shows where each thing was bought and the app knows what can be changed where.
- **Store product ids** (identical in both stores; on Google the base plan is the part after the colon):
  - passport: `tremcore_passport_1`, `tremcore_passport_3`, `tremcore_passport_6`, `tremcore_passport_10`, each with `_month` / `_year` (Apple) or `:month` / `:year` (Google)
  - add-ons: `tremcore_toolbox_talks`, `tremcore_staff_signin`, `tremcore_posters`, same suffixes
  - RevenueCat entitlements: `passport_1`, `passport_3`, `passport_6`, `passport_10`, `toolbox_talks`, `staff_signin`, `posters`; one offering, `default`, with a package per product.
- **Cancelling**: a store subscription is cancelled in the phone's own subscription settings (the app opens them); the store tells RevenueCat, RevenueCat tells us, and access runs to the end of the paid period. The app hides "Cancel my subscription" for store-billed accounts.
- **Restore purchases**: Settings has a button, as Apple requires, for a new phone or a reinstall.
- Prices shown in the app come from the store (RevenueCat), not from the hub Prices page. Changing a store price is done in App Store Connect / Play Console.

## Aaron's set-up (one-off)

1. **Apple**: App Store Connect > Business > sign the Paid Apps agreement, add bank and tax details. Then the app > Subscriptions: **four** subscription groups, because Apple lets a person hold only one subscription per group and a business needs the passport AND its add-ons at once: "Tremcore Passport" (the 8 passport band subscriptions, monthly and yearly, so moving between bands is an upgrade/downgrade), "Toolbox Talks" (2), "Clock In / Out" (2), "Poster Generator" (2). Each with the GBP price and a 15%-off yearly. Users and Access > Integrations > In-App Purchase: generate a key and give it to RevenueCat.
2. **Google**: Play Console > Setup > Payments profile (merchant account). The app > Monetise > Subscriptions: 7 subscriptions (`tremcore_passport_1` ... `tremcore_posters`), each with two base plans `month` and `year`. Create a service account with Play Developer API access for RevenueCat (RevenueCat's guide walks through it).
3. **RevenueCat**: project "Tremcore Passport", add the iOS app (bundle id `co.uk.tremcore.passport`, the In-App Purchase key) and the Android app (package name, the service account JSON). Add the entitlements and products above, one offering `default`. Integrations > Webhooks: URL `https://www.tremcore.co.uk/api/rc-webhook` (and the test site's), Authorization header value = a long random secret.
4. **Railway** (both environments): `RC_IOS_KEY` and `RC_ANDROID_KEY` (RevenueCat's public SDK keys, safe in the app), `RC_WEBHOOK_SECRET` (the same secret as the webhook header).
5. Test with sandbox testers (App Store Connect > Users and Access > Sandbox; Google licence testers) before going live. RevenueCat marks sandbox events, and the server treats them as real only on the test site.

## Rules kept
- The database still decides everything: `store_apply` is service-key only, and the app's own token cannot open an account or an add-on.
- No secrets in the app: only RevenueCat's public keys reach it.
- Stripe, the hub prices, per-client prices and packages are unchanged for website customers.
