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
  const plugin = (name) => { try { return native && cap.registerPlugin ? cap.registerPlugin(name) : null; } catch (e) { return null; } };

  const api = (path) => site + path;                 // fetch(TCNative.api('/api/prices'))
  const origin = () => site || location.origin;      // links sent to other people
  // Open a page outside the app: the phone's browser in the app, a new tab on the web. Returns false if it could not.
  async function openExternal(url) {
    if (native) { const B = plugin('Browser'); if (B) { try { await B.open({ url: String(url) }); return true; } catch (e) { return false; } } }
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

  window.TCNative = { native, platform, site, api, origin, openExternal, pushRegister, pushForget };
})();
