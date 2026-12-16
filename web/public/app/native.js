// Tremcore Passport native bridge.
// The same app code runs on the website (/app/) and inside the iPhone / Android app (native/, built with Capacitor).
// This file tells the rest of the app which of the two it is in, and provides the few things that differ:
//   - the website address for server calls (the phone app is not served by the website, so '/api/...' needs a host)
//   - the address to put in emails, invitations and QR codes (always the website, never the app's internal address)
//   - opening a page outside the app (system browser) and push notifications (phone app only)
// On the website every helper simply falls back to normal browser behaviour. No secrets live here.
(function () {
  'use strict';
  const cap = window.Capacitor;
  const native = !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  const platform = native ? String(cap.getPlatform()) : 'web';
  // The website the app talks to is written into index.html by native/scripts/build-www.js (https only, no path).
  const site = native ? String(window.TC_NATIVE_SITE || '').replace(/\/+$/, '') : '';
  // A native plugin (Browser, PushNotifications, Purchases). The phone's own bridge publishes each one as window.Capacitor.Plugins.<name>
  // (registerPlugin only exists in @capacitor/core, which this no-build app does not load). If a plugin has no ready-made object, one
  // is built from its header, exactly as @capacitor/core would.
  const plugin = (name) => {
    if (!native) return null;
    try {
      if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
      const hdr = (cap.PluginHeaders || []).find((x) => x && x.name === name);
      if (!hdr || typeof cap.nativePromise !== 'function') return cap.registerPlugin ? cap.registerPlugin(name) : null;
      const p = { addListener: (ev, cb) => cap.addListener(name, ev, cb) };
      for (const m of hdr.methods || []) {
        if (m.name === 'addListener' || m.name === 'removeListener') continue;
        p[m.name] = m.rtype === 'callback' ? (o, cb) => cap.nativeCallback(name, m.name, o, cb) : (o) => cap.nativePromise(name, m.name, o);
      }
      return p;
    } catch (e) { return null; }
  };

  const api = (path) => site + path;                 // fetch(TCNative.api('/api/prices'))
  const origin = () => site || location.origin;      // links sent to other people
  // Open a page outside the app: the phone's browser in the app, a new tab on the web. Returns false if it could not.
  async function openExternal(url) {
    if (native) { const B = plugin('Browser'); if (B) { try { await B.open({ url: String(url), presentationStyle: 'fullscreen' }); return true; } catch (e) { return false; } } }
    const w = window.open(String(url), '_blank', 'noopener'); return !!w;
  }

  // ---- push notifications (phone app only). The token is saved against the signed-in person through push_register,
  // which the database limits to that person's own rows. Nothing is sent from here: the server sends reminders.
  let wired = false, lastToken = '', lastUser = '';
  const P = () => plugin('PushNotifications');
  async function pushRegister(sb) {
    const push = P(); if (!push || !sb) return false;
    const { data: { session } } = await sb.auth.getSession();
    const uid = session && session.user && session.user.id; if (!uid) return false;
    if (!wired) {
      wired = true;
      push.addListener('registration', async (t) => {
        const token = t && t.value ? String(t.value) : ''; if (!token) return;
        if (token === lastToken && uid === lastUser) return;
        lastToken = token; lastUser = uid;
        try { await sb.rpc('push_register', { p_platform: platform, p_token: token }); } catch (e) { /* tried again next sign-in */ }
      });
      push.addListener('registrationError', () => { /* the phone refused; reminders still arrive by email */ });
      push.addListener('pushNotificationActionPerformed', () => { try { location.href = '/app/?from=push'; } catch (e) { /* ignore */ } });
    }
    try {
      if (platform === 'android' && push.createChannel) { try { await push.createChannel({ id: 'reminders', name: 'Reminders', description: 'Compliance reminders and task alerts', importance: 4, visibility: 1 }); } catch (e) { /* older phones */ } }
      let perm = await push.checkPermissions();
      if (perm.receive === 'prompt' || perm.receive === 'prompt-with-rationale') perm = await push.requestPermissions();
      if (perm.receive !== 'granted') return false;
      await push.register(); return true;
    } catch (e) { return false; }
  }
  // Signing out: this phone must stop getting that person's reminders.
  async function pushForget(sb) {
    const push = P(); if (!push || !sb || !lastToken) return;
    try { await sb.rpc('push_forget', { p_token: lastToken }); } catch (e) { /* the server also drops tokens the phone rejects */ }
    lastToken = ''; lastUser = '';
  }

  // ---- buying in the app: Apple / Google through RevenueCat (docs/IN-APP-PURCHASES.md). The keys come from the server's
  // /config.json and are RevenueCat's public keys, safe in the app. The store takes the payment; RevenueCat tells our server; the
  // database opens the subscription or add-on. Nothing here can open anything by itself.
  let storeOk = false, storeUser = '', productsCache = null;
  const S = () => plugin('Purchases');
  const storeName = platform === 'ios' ? 'Apple' : platform === 'android' ? 'Google' : '';
  async function storeInit(keys, userId) {
    const P = S(); if (!P || !keys) return false;
    const apiKey = platform === 'ios' ? keys.ios : keys.android; if (!apiKey) return false;
    try {
      if (!storeOk) { await P.configure({ apiKey, appUserID: userId || null }); storeOk = true; storeUser = userId || ''; }
      else if (userId && userId !== storeUser) { await P.logIn({ appUserID: userId }); storeUser = userId; productsCache = null; }
      return true;
    } catch (e) { return false; }
  }
  const storeReady = () => storeOk;
  // What is on sale, keyed by our product name (tremcore_passport_3, tremcore_toolbox_talks ...) then 'month' / 'year', with the store's own price text.
  // Apple names a product tremcore_x_month; Google names it tremcore_x:month (the base plan after the colon).
  async function storeProducts(force) {
    const P = S(); if (!P || !storeOk) return {};
    if (productsCache && !force) return productsCache;
    try {
      const o = await P.getOfferings();
      const packs = (o && o.current && o.current.availablePackages) || [];
      const out = {};
      for (const pk of packs) {
        const id = String((pk.product && pk.product.identifier) || '');
        const m = /^(tremcore_[a-z0-9_]+?)[_:](month|year)$/.exec(id); if (!m) continue;
        (out[m[1]] = out[m[1]] || {})[m[2]] = { id, price: pk.product.priceString, pkg: pk };
      }
      productsCache = out; return out;
    } catch (e) { return {}; }
  }
  // Buy one. True means the store took the payment; our server hears from RevenueCat separately and the app then sees the change.
  async function storeBuy(productKey, period) {
    const P = S(); const all = await storeProducts(); const item = all[productKey] && all[productKey][period];
    if (!P || !item) return { ok: false, error: 'not_available' };
    try { const r = await P.purchasePackage({ aPackage: item.pkg }); return { ok: true, product: r && r.productIdentifier }; }
    catch (e) { return { ok: false, error: e && (e.userCancelled || e.code === 1 || /cancel/i.test(String(e.message || ''))) ? 'cancelled' : ((e && e.message) || 'failed') }; }
  }
  async function storeRestore() { const P = S(); if (!P || !storeOk) return false; try { await P.restorePurchases(); return true; } catch (e) { return false; } }
  // The phone's own subscription settings (where a store subscription is changed or cancelled).
  async function storeManage() {
    const P = S(); let url = null;
    if (P && storeOk) { try { const c = await P.getCustomerInfo(); url = c && c.customerInfo && c.customerInfo.managementURL; } catch (e) { url = null; } }
    return openExternal(url || (platform === 'ios' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions'));
  }

  // ---- saving a report (CSV or PDF). The web app's usual trick (a blob: link with a download attribute) opens a
  // real save dialog in a desktop browser, but the phone app's own webview does not: tapping it does nothing. On the
  // phone, write the file to the app's private cache instead and hand it to the phone's own Share sheet, which lets
  // a person save it to Files / Drive, email it, or open it straight into a spreadsheet or PDF viewer.
  function bytesToBase64(bytes) {
    let bin = ''; const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    return btoa(bin);
  }
  // data is text for a CSV (isText true) or a Uint8Array of raw bytes for a PDF (isText false).
  async function saveFile(filename, data, mime, isText) {
    if (!native) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([isText ? '﻿' + data : data], { type: mime }));
      a.download = filename; document.body.appendChild(a); a.click(); a.remove();
      return true;
    }
    const F = plugin('Filesystem'), Sh = plugin('Share'); if (!F || !Sh) return false;
    try {
      const w = await F.writeFile(isText ? { path: filename, data: '﻿' + data, directory: 'CACHE', encoding: 'utf8' }
        : { path: filename, data: bytesToBase64(data), directory: 'CACHE' });
      const u = await F.getUri({ path: filename, directory: 'CACHE' });
      await Sh.share({ title: filename, url: (u && u.uri) || w.uri, dialogTitle: 'Save or send ' + filename });
      return true;
    } catch (e) { return false; }
  }
  const saveCsv = (filename, text) => saveFile(filename, text, 'text/csv', true);
  const savePdf = (filename, bytes) => saveFile(filename, bytes, 'application/pdf', false);

  window.TCNative = { native, platform, site, api, origin, openExternal, pushRegister, pushForget, storeName, storeInit, storeReady, storeProducts, storeBuy, storeRestore, storeManage, saveCsv, savePdf };
})();
