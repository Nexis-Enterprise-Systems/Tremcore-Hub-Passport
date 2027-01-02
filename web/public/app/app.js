// Tremcore Passport: sign-in, password reset and 2FA (authenticator app codes).
// All security decisions are enforced by the database; these pages only guide the user through the steps.
(function () {
  'use strict';

  const ROLE_LABEL = {
    tremcore_admin: 'Tremcore administrator', tremcore_staff: 'Tremcore staff',
    client_super: 'Head office (all sites)', client_site: 'Site user'
  };
  const MIN_PASSWORD = 12;
  // Native bridge (native.js): the same code runs on the website and inside the phone app; this says which, and gives the website address for server calls.
  const TCN = () => window.TCNative;
  const root = document.getElementById('app');
  let sb = null;
  let recovering = false;   // true while the user is on a password-reset link
  let finishingSignup = false;   // stops the sign-up step running twice at once
  let suppressSignedOut = false; // true while we sign out on purpose and show our own message afterwards
  let wantEnroll = false;   // true when an optional user chose "Set up 2FA"
  let appLinks = { appStore: '', playStore: '' };   // store links for the phone app (from the server; empty until it is published)
  let storeKeys = null;   // RevenueCat's public keys for buying inside the phone app (from the server); null = in-app buying not switched on
  // Site bands sold in the stores (the stores cannot charge per site): the smallest band that covers the sites asked for.
  const BANDS = [1, 3, 6, 10];
  const bandFor = (sites) => BANDS.find((b) => b >= sites) || null;

  // Capital letter at the start of every word (after a space, hyphen or apostrophe); other letters are left as typed. The database does the same on save.
  const titleCase = (t) => String(t || '').replace(/(^|[\s\-'])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const tidy = (input) => { input.addEventListener('blur', () => { input.value = titleCase(input.value.trim()); }); return input; };
  // Prices in pence (Tremcore is not VAT registered, so nothing is added): first site then each extra site; yearly is 15% off.
  // The standard prices are set in the hub (Prices page) and read from the server when the app starts; these are the fallback if that fails.
  const PRICE = { monthly: [1499, 799], annual: [15290, 8150] };
  let catalog = { packages: [], extras: [] };   // packages built in the hub and the add-ons, for the sign-up form (from the server at start)
  window.TC_PRICES = PRICE;
  const pounds = (p) => '\u00a3' + (p / 100).toFixed(2);
  const totalFor = (n, interval) => PRICE[interval][0] + PRICE[interval][1] * Math.max(0, n - 1);

  // ---------- tiny DOM helper (text only: nothing is ever inserted as HTML) ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  function show(...nodes) {
    document.body.classList.remove('hub', 'passport', 'formwide');
    if (window.TCHub) window.TCHub.unmount();
    if (window.TCLandlord) window.TCLandlord.unmount();
    // The Home screen carries its own logo and the notification bell at the very top (.homehead); the small corner
    // logo here is only for every other screen, or it would push Home's own header (and the bell) down the page.
    const onHome = nodes.some((n) => n && n.classList && n.classList.contains('appshell-home'));
    root.replaceChildren(...(onHome ? [] : [h('img', { class: 'logo', src: '/img/logo-mark.png', alt: 'Tremcore' })]), ...nodes);
    const f = root.querySelector('input'); if (f) f.focus();
  }
  // No contact button at the top of client screens (removed at Aaron's request, 27 Nov 2026).
  const SUPPORT_EMAIL = 'info@tremcore.co.uk';
  let contactLevel = 1;
  let setupNote = null;   // shown once on the passport right after first-run set-up
  const showIn = (...nodes) => show(...nodes);
  const showForm = (...nodes) => { showIn(...nodes); document.body.classList.add('formwide'); };
  function message(box, kind, text) {
    box.replaceChildren(text ? h('div', { class: 'msg ' + kind, role: kind === 'err' ? 'alert' : 'status' }, text) : '');
  }
  async function busy(btn, fn) {
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Please wait…';
    try { return await fn(); } finally { btn.disabled = false; btn.textContent = label; }
  }

  // ---------- views ----------
  function viewLogin(note) {
    const box = h('div');
    const newRow = h('div', { class: 'row' });
    const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', required: true, inputmode: 'email' });
    const pass = h('input', { id: 'password', type: 'password', autocomplete: 'current-password', required: true });
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Sign in');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!email.value.trim() || !pass.value) return message(box, 'err', 'Enter your email and password.');
      await busy(btn, async () => {
        const { error } = await sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value });
        if (error) {
          message(box, 'err', error.status === 429 ? 'Too many attempts. Please wait a few minutes and try again.'
            : (error.code === 'email_not_confirmed' || /not confirmed/i.test(error.message || '')) ? 'Please confirm your email first. Open the link we sent you, then sign in.'
            : 'Email or password not recognised.');
          pass.value = '';
        } else { await route(); }
      });
    } },
      h('label', { for: 'email' }, 'Email'), email,
      h('label', { for: 'password' }, 'Password'), pass,
      btn, box,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'linkbtn', onclick: () => viewForgot() }, 'Forgotten your password?')),
      newRow);
    // The "create an account" link appears only while Tremcore has Self-Managed sign-up switched on.
    Promise.resolve(sb.rpc('signup_open')).then((r) => {
      if (r && r.data === true) newRow.append(h('span', { class: 'muted' }, 'New to Tremcore?'), h('button', { type: 'button', class: 'linkbtn', onclick: () => viewSignup() }, 'Create an account'));
    }).catch(() => {});
    if (note) message(box, 'ok', note);
    show(h('div', { class: 'card' }, h('h1', {}, 'Sign in'), h('p', { class: 'muted' }, 'Tremcore Compliance Passport'), form));
  }

  function viewForgot() {
    const box = h('div');
    const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', required: true });
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Send reset link');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!email.value.trim()) return message(box, 'err', 'Enter your email address.');
      await busy(btn, async () => {
        await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: TCN().origin() + '/app/' });
        // Same answer whether or not the address has an account, so the page can't be used to find out who is a client.
        message(box, 'ok', 'If that email has an account, a reset link is on its way. Check your inbox and spam folder.');
      });
    } }, h('label', { for: 'email' }, 'Email'), email, btn, box,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'linkbtn', onclick: () => viewLogin() }, 'Back to sign in')));
    show(h('div', { class: 'card' }, h('h1', {}, 'Reset your password'),
      h('p', { class: 'muted' }, 'We will email you a link to choose a new password.'), form));
  }

  // Set a new password after following the emailed link. Accounts with 2FA must also give a code.
  async function viewReset() {
    const box = h('div');
    const aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data;
    const needCode = aal && aal.currentLevel !== 'aal2' && aal.nextLevel === 'aal2';
    const factors = needCode ? (await sb.auth.mfa.listFactors()).data : null;
    const p1 = h('input', { id: 'p1', type: 'password', autocomplete: 'new-password', required: true, minlength: String(MIN_PASSWORD) });
    const p2 = h('input', { id: 'p2', type: 'password', autocomplete: 'new-password', required: true });
    const code = needCode ? h('input', { id: 'code', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', pattern: '[0-9]*' }) : null;
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Save new password');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (p1.value.length < MIN_PASSWORD) return message(box, 'err', 'Use at least ' + MIN_PASSWORD + ' characters. A few random words work well.');
      if (p1.value !== p2.value) return message(box, 'err', 'The two passwords do not match.');
      await busy(btn, async () => {
        if (needCode) {
          const f = factors && factors.totp && factors.totp[0];
          if (!f) return message(box, 'err', 'No authenticator is set up on this account. Contact Tremcore.');
          const v = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.value.trim() });
          if (v.error) return message(box, 'err', 'That code was not right. Check your authenticator app and try again.');
        }
        const { error } = await sb.auth.updateUser({ password: p1.value });
        if (error) return message(box, 'err', error.message || 'Could not save the password. The link may have expired; request a new one.');
        recovering = false;
        suppressSignedOut = true;
        try { await sb.auth.signOut(); } finally { suppressSignedOut = false; }
        viewLogin('Password changed. Sign in with your new password.');
      });
    } },
      h('label', { for: 'p1' }, 'New password'), p1,
      h('label', { for: 'p2' }, 'Repeat new password'), p2,
      code && h('label', { for: 'code' }, '6-digit code from your authenticator app'), code,
      btn, box);
    show(h('div', { class: 'card' }, h('h1', {}, 'Choose a new password'),
      h('p', { class: 'muted' }, 'At least ' + MIN_PASSWORD + ' characters.'), form));
  }

  // Ask for the 6-digit code after the password.
  function viewVerify(factorId) {
    const box = h('div');
    const code = h('input', { id: 'code', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', pattern: '[0-9]*', required: true });
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Verify');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!/^\d{6}$/.test(code.value.trim())) return message(box, 'err', 'Enter the 6 digits shown in your authenticator app.');
      await busy(btn, async () => {
        const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.value.trim() });
        if (error) { message(box, 'err', 'That code was not right. Codes change every 30 seconds, so try the new one.'); code.value = ''; }
        else await route();
      });
    } }, h('label', { for: 'code' }, '6-digit code'), code, btn, box,
      h('p', { class: 'muted', style: null }, 'Lost your phone? Contact Tremcore and we will reset your 2FA once we have confirmed who you are.'),
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'linkbtn', onclick: signOut }, 'Use a different account')));
    show(h('div', { class: 'card' }, h('h1', {}, 'Two-step check'),
      h('p', { class: 'muted' }, 'Open your authenticator app and enter the code for Tremcore.'), form));
  }

  // First-time 2FA set-up: scan the QR code, then prove it works with a code.
  async function viewEnroll(required) {
    const box = h('div');
    // Remove any half-finished set-up so the user never ends up with duplicates.
    const existing = (await sb.auth.mfa.listFactors()).data;
    for (const f of (existing && existing.all) || []) if (f.factor_type === 'totp' && f.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator ' + new Date().toISOString() });
    if (error) {
      return show(h('div', { class: 'card' }, h('h1', {}, 'Set up 2FA'),
        h('div', { class: 'msg err', role: 'alert' }, 'Could not start 2FA set-up: ' + (error.message || 'unknown error') + '. Check that authenticator-app (TOTP) sign-in is switched on in Supabase.'),
        h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')));
    }
    const secret = (data.totp.secret || '').replace(/(.{4})/g, '$1 ').trim();
    const code = h('input', { id: 'code', class: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', pattern: '[0-9]*', required: true });
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Turn on 2FA');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!/^\d{6}$/.test(code.value.trim())) return message(box, 'err', 'Enter the 6 digits shown in your authenticator app.');
      await busy(btn, async () => {
        const v = await sb.auth.mfa.challengeAndVerify({ factorId: data.id, code: code.value.trim() });
        if (v.error) { message(box, 'err', 'That code was not right. Make sure you scanned the code on this page, then try the new code.'); code.value = ''; }
        else { wantEnroll = false; await route(); }
      });
    } }, h('label', { for: 'code' }, '6-digit code'), code, btn, box);
    show(h('div', { class: 'card' },
      h('h1', {}, 'Set up 2FA'),
      h('p', { class: 'muted' }, required ? '2FA is required on your account for security.' : 'Add a second step to protect your account.'),
      h('ol', { class: 'steps' },
        h('li', {}, 'Install an authenticator app (Microsoft Authenticator, Google Authenticator or similar).'),
        h('li', {}, 'Scan this code with the app.'),
        h('li', {}, 'Type the 6-digit code it shows.')),
      h('img', { class: 'qr', src: data.totp.qr_code, alt: 'QR code to scan with your authenticator app' }),
      h('p', { class: 'muted center' }, 'Cannot scan? Enter this key in the app instead:'),
      h('div', { class: 'secret' }, secret),
      form,
      !required && h('button', { class: 'btn ghost', onclick: () => { wantEnroll = false; route(); } }, 'Not now')));
  }

  const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const daysWord = (n) => n === 1 ? '1 day' : n + ' days';

  // ---------- Tremcore staff inside the hub: one managed client's real app (hub > Tremcore Managed, boxes 4 and 5, and the Clients tab) ----------
  // The same app and the same database rules; every question is narrowed to that one company, because staff can see them all.
  async function viewSetupApp(cid, mode, req) {
    if (!/^[0-9a-f-]{36}$/i.test(cid)) return viewNoAccount();
    const customer = mode === 'customer', core = mode === 'core';
    const co = ((await sb.from('companies').select('id,name,level,contact_name').eq('id', cid)).data || [])[0];
    if (!co) return show(h('div', { class: 'card' }, h('p', {}, 'That client could not be found.')));
    let ids = ((await sb.from('properties').select('id,managed').eq('company_id', cid)).data || []).filter((p) => !core || p.managed !== false).map((p) => p.id);
    const owned = ((await sb.from('company_extras').select('extra_code,status').eq('company_id', cid)).data || []).filter((e) => e.status !== 'cancelled').map((e) => e.extra_code);
    const BY_SITE = ['compliance_status', 'compliance_items', 'tasks', 'documents', 'staff_members', 'staff_attendance', 'staff_shifts', 'floor_plans', 'talk_sessions', 'site_emergency', 'emergency_contacts'];
    const only = (b, keep) => { const then = b.then.bind(b); b.then = (ok, no) => then((x) => (x && Array.isArray(x.data) ? Object.assign({}, x, { data: x.data.filter(keep) }) : x)).then(ok, no); return b; };
    const one = Object.create(sb); one.auth = sb.auth; one.storage = sb.storage;
    one.from = (t) => {
      const b = sb.from(t), select = b.select.bind(b);
      b.select = (...a) => { b.select = select; const r = select(...a);
        return t === 'companies' ? r.eq('id', cid) : t === 'properties' ? r.eq('company_id', cid).in('id', ids) : BY_SITE.includes(t) ? r.in('property_id', ids) : t === 'toolbox_talks' ? only(r, (x) => !x.company_id || x.company_id === cid) : r; };
      ['insert', 'update', 'delete', 'upsert'].forEach((k) => { const f = b[k].bind(b); b[k] = (...a) => { b.select = select; return f(...a); }; });
      return b;
    };
    one.rpc = async (name, args) => {
      if (name === 'passport_rights') return { data: [{ can_edit: true, can_manage: true, can_edit_compliance: !customer, can_manage_compliance: !customer, has_passport: true }] };
      if (name === 'my_extras' || name === 'my_add_site_eligibility') return { data: null };
      if (name === 'update_business') return sb.from('companies').update({ contact_phone: args.p_phone, address: args.p_address, postcode: args.p_postcode }).eq('id', cid);
      if (name === 'update_site') return sb.from('properties').update({ name: args.p_name, address: args.p_address, postcode: args.p_postcode }).eq('id', args.p_id);
      return sb.rpc(name, args);
    };
    return window.TCPassport.mount({ sb: one, h, show: showIn, message, busy, fmtDate, req: Object.assign({}, req, { role_name: 'client_super', level: co.level, full_name: co.contact_name || co.name }), banner: null, account: [], note: null, returned: {}, setup: { coreOnly: core, customer, owned } });
  }

  // ---------- The managed invitation: the page the emailed button opens. Everything is already in the passport; they choose a password and pay. ----------
  async function viewManagedInvite(token, preview) {
    show(h('div', { class: 'card' }, h('p', { class: 'muted center' }, 'Opening your passport\u2026')));
    let d = null; try { const r = await fetch(TCN().api('/api/managed-invite?t=' + encodeURIComponent(token))); if (r.ok) d = await r.json(); } catch (e) { d = null; }
    if (!d || !d.company) return show(h('div', { class: 'card' }, h('h1', {}, 'This invitation has ended'), h('p', {}, 'Please email info@tremcore.co.uk and we will send you a new one.'), h('button', { class: 'btn ghost', type: 'button', onclick: () => { history.replaceState(null, '', '/app/'); viewLogin(); } }, 'I already have a login')));
    const box = h('div'), price = (p) => pounds(p), pass = h('input', { id: 'mi-pass', type: 'password', autocomplete: 'new-password', required: true, minlength: String(MIN_PASSWORD) }), terms = h('input', { id: 'mi-terms', type: 'checkbox' }), free = !d.total_pence;
    const btn = h('button', { class: 'btn', type: 'submit', id: 'mi-go' }, free ? 'Open my passport' : 'Pay ' + price(d.total_pence) + ' and open my passport');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!preview && pass.value.length < MIN_PASSWORD) return message(box, 'err', 'Use at least ' + MIN_PASSWORD + ' characters for your password. A few random words work well.');
      if (!preview && !terms.checked) return message(box, 'err', 'Please tick the box to agree to the terms and privacy notice.');
      await busy(btn, async () => {
        if (preview) { const r = await fetch(TCN().api('/api/managed-accept'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, preview: true }) }).catch(() => null); const j = r && r.ok ? await r.json() : {}; if (j.next) location.search = j.next; return null; }
        const made = await sb.auth.signUp({ email: d.email, password: pass.value, options: { emailRedirectTo: TCN().origin() + '/app/', data: { signup_managed: token, signup_full_name: d.contact, terms_accepted_at: new Date().toISOString() } } });
        try { sessionStorage.setItem('tc_signup_email', d.email); } catch (e2) { /* ignore */ }
        if (made.error || (made.data && made.data.user && Array.isArray(made.data.user.identities) && !made.data.user.identities.length)) return message(box, 'err', !made.error || /already/i.test(made.error.message || '') ? 'That email already has a login. Press Sign in, use your usual password, and your passport will be waiting.' : 'Sorry, we could not create your login: ' + made.error.message);
        const r = await fetch(TCN().api('/api/managed-accept'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }).catch(() => null), j = r ? await r.json().catch(() => ({})) : {};
        if (r && r.ok && j.url) { location.href = j.url; return null; }
        return message(box, 'err', j.error || 'We could not open the payment page. Nothing has been charged. Please try again.');
      });
      return null;
    } }, h('label', { for: 'mi-email' }, 'Your email address'), h('input', { id: 'mi-email', type: 'email', value: d.email, readonly: true, autocomplete: 'username' }), h('label', { for: 'mi-pass' }, 'Choose a password'), pass,
      h('label', { class: 'check' }, terms, h('span', {}, 'I am signing up for a business and agree to the ', h('a', { href: '/terms/managed/', target: '_blank', rel: 'noopener' }, 'Tremcore Managed terms'), '. I have read the ', h('a', { href: '/privacy/', target: '_blank', rel: 'noopener' }, 'privacy notice'), '.')), btn, box);
    if (d.pending) return show(h('div', { class: 'card', id: 'managed-invite' }, h('h1', {}, 'Your Direct Debit is on its way'), h('p', {}, 'Your passport for ', h('strong', {}, d.company), ' opens as soon as the first payment clears, usually within a few working days. We will email you when it is open.')));
    show(h('div', { class: 'card', id: 'managed-invite' }, h('h1', {}, 'Welcome, ' + (d.contact || '').split(' ')[0]), h('p', {}, 'Your passport for ', h('strong', {}, d.company), ' is set up and ready to open.'),
      h('div', { class: 'mi-list' }, ...d.sites.map((s) => h('div', { class: 'kv' }, h('span', {}, s.name), h('span', {}, s.pence ? price(s.pence) : 'Free'))), h('div', { class: 'kv mi-total' }, h('strong', {}, 'Total a month'), h('strong', {}, free ? 'Nothing to pay' : price(d.total_pence)))),
      h('p', { class: 'muted small' }, 'Toolbox Talks and Clock In / Out are included.' + (free ? '' : ' No VAT is added. You choose card or Direct Debit on the next page, then it is taken monthly. Card opens your passport straight away. Direct Debit opens it once the first payment clears, in a few days.')), form,
      h('button', { class: 'linkbtn', type: 'button', id: 'mi-signin', onclick: () => { history.replaceState(null, '', '/app/'); viewLogin(); } }, 'I already have a login: sign in')));
  }

  // ---------- A landlord's invitation: Tremcore inviting a landlord, or a landlord inviting a tenant. The tenant is told exactly what their landlord will see before they agree. ----------
  async function viewLandlordInvite(token) {
    show(h('div', { class: 'card' }, h('p', { class: 'muted center' }, 'Opening your invitation\u2026')));
    const signIn = () => { history.replaceState(null, '', '/app/'); viewLogin(); };
    let d = null; try { const r = await fetch(TCN().api('/api/landlord-invite?t=' + encodeURIComponent(token))); if (r.ok) d = await r.json(); } catch (e) { d = null; }
    if (!d || !d.landlord) return show(h('div', { class: 'card' }, h('h1', {}, 'This invitation has ended'), h('p', {}, 'If you have already joined, just sign in. Otherwise email info@tremcore.co.uk and we will help.'), h('button', { class: 'btn', type: 'button', onclick: signIn }, 'Sign in')));
    const own = d.kind === 'landlord', pays = !own && d.paid_by === 'tenant', box = h('div'), pass = h('input', { id: 'li-pass', type: 'password', autocomplete: 'new-password', required: true, minlength: String(MIN_PASSWORD) }), terms = h('input', { id: 'li-terms', type: 'checkbox' });
    const btn = h('button', { class: 'btn', type: 'submit', id: 'li-go' }, own ? 'Open my landlord hub' : pays ? 'Pay ' + pounds(d.price_pence) + ' and open my passport' : 'Open my passport');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (pass.value.length < MIN_PASSWORD) return message(box, 'err', 'Use at least ' + MIN_PASSWORD + ' characters for your password. A few random words work well.');
      if (!terms.checked) return message(box, 'err', 'Please tick the box to agree to the terms and privacy notice.');
      await busy(btn, async () => {
        const made = await sb.auth.signUp({ email: d.email, password: pass.value, options: { emailRedirectTo: TCN().origin() + '/app/', data: { signup_landlord: token, signup_full_name: d.contact, terms_accepted_at: new Date().toISOString() } } });
        try { sessionStorage.setItem('tc_signup_email', d.email); } catch (e2) { /* ignore */ }
        // A second try with the same email gives an empty answer, so the server is still asked: it knows whether this invitation can go ahead.
        if (made.error && !/already/i.test(made.error.message || '')) return message(box, 'err', 'Sorry, we could not create your login: ' + made.error.message);
        if (made.error || (made.data && made.data.user && Array.isArray(made.data.user.identities) && !made.data.user.identities.length)) return message(box, 'err', 'That email already has a login. Press Sign in, use your usual password, and your invitation will be waiting.');
        const r = await fetch(TCN().api('/api/landlord-accept'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) }).catch(() => null), j = r ? await r.json().catch(() => ({})) : {};
        if (r && r.ok && j.url) { location.href = j.url; return null; }
        return message(box, 'err', j.error || 'Sorry, that did not work. Nothing has been charged. Please try again.');
      });
      return null;
    } }, h('label', { for: 'li-email' }, 'Your email address'), h('input', { id: 'li-email', type: 'email', value: d.email, readonly: true, autocomplete: 'username' }), h('label', { for: 'li-pass' }, 'Choose a password'), pass,
      h('label', { class: 'check' }, terms, h('span', {}, 'I am signing up for a business and agree to the ', h('a', { href: own ? '/terms/landlords/' : '/terms/', target: '_blank', rel: 'noopener' }, own ? 'landlord hub terms' : 'terms'), '. I have read the ', h('a', { href: '/privacy/', target: '_blank', rel: 'noopener' }, 'privacy notice'), '.')), btn, box);
    const first = (d.contact || '').split(' ')[0], again = h('button', { class: 'linkbtn', type: 'button', id: 'li-signin', onclick: signIn }, 'I already have a login: sign in');
    if (own) return show(h('div', { class: 'card', id: 'landlord-invite' }, h('h1', {}, 'Welcome' + (first ? ', ' + first : '')), h('p', {}, 'Your landlord hub for ', h('strong', {}, d.landlord), ' is ready. See how every site is doing on one page.'),
      h('div', { class: 'mi-list' }, h('div', { class: 'kv' }, h('span', {}, 'Your landlord hub'), h('span', {}, 'Free')), h('div', { class: 'kv' }, h('span', {}, 'Each site, paid by you or your tenant'), h('span', {}, pounds(d.price_pence) + ' a month'))), h('p', { class: 'muted small' }, 'You only pay for sites you choose to pay for. No VAT is added.'), form, again));
    const checks = d.checks || [], tick = (t) => h('li', {}, t);
    show(h('div', { class: 'card', id: 'landlord-invite' }, h('h1', {}, 'Welcome' + (first ? ', ' + first : '')), h('p', {}, h('strong', {}, d.landlord), ' has invited you to keep the compliance records for your premises in a Tremcore passport.'),
      h('div', { class: 'mi-list' }, h('div', { class: 'kv' }, h('span', {}, d.site), h('span', {}, [d.address, d.postcode].filter(Boolean).join(', '))), h('div', { class: 'kv mi-total' }, h('strong', {}, 'You pay'), h('strong', {}, pays ? pounds(d.price_pence) + ' a month' : 'Nothing'))),
      h('p', { class: 'muted small' }, pays ? 'No VAT is added. You choose card or Direct Debit on the next page, then it is taken monthly. You can cancel any time with 30 days\u2019 notice.' : d.landlord + ' pays for your passport.'),
      h('div', { class: 'li-sees', id: 'li-sees' }, h('h2', {}, 'What ' + d.landlord + ' will see'), h('p', {}, 'For these checks only, whether each one is in date and when it is due:'), h('ul', { class: 'llticks' }, checks.map(tick)), h('p', { class: 'muted small' }, 'They cannot open your certificates, notes, tasks or staff details. They can change which checks they see.')),
      form, again));
  }

  async function viewHome(req, hasFactor) {
    // Tremcore staff land in the management hub (hub.js). Everyone else sees the holding page until their passport is built.
    if ((req.role_name === 'tremcore_admin' || req.role_name === 'tremcore_staff') && window.TCHub) {
      const qs = new URLSearchParams(location.search); if (qs.has('setup')) return viewSetupApp(qs.get('setup'), qs.get('mode') || '', req);
      return window.TCHub.mount({ sb, root, req, hasFactor, signOut });
    }
    // If the account check fails we must not guess "all fine": an unpaid account would walk into an empty passport and never see the payment step.
    let a = null, why = '';
    try { const r = await sb.rpc('my_access'); if (r.error) why = r.error.message || 'error'; else if (r.data && r.data[0]) a = r.data[0]; else why = 'no account row'; } catch (e) { why = String((e && e.message) || e); }
    if (!a) return viewAccessProblem(why);
    if (a.state === 'awaiting_payment') return viewAwaitingPayment(a);
    if (a.state === 'stopped') return viewStopped(a);
    // A landlord opens their landlord hub. The passport of a site they run themselves opens from there (?mysite=), with a way back.
    const at = new URLSearchParams(location.search); let owner = null, shared = [];
    if (a.is_head && window.TCLandlord) { try { const l = await sb.rpc('my_landlord'); owner = (l && l.data && l.data.id && l.data) || null; } catch (e) { owner = null; } }
    if (owner && !at.get('mysite')) { root.replaceChildren(); return window.TCLandlord.mount({ sb, root, hasFactor, signOut }, owner); }
    if (owner && at.get('team')) { history.replaceState(null, '', location.pathname + '?mysite=' + encodeURIComponent(at.get('mysite'))); return viewTeam(); }
    if (!owner) { try { const l = await sb.rpc('my_landlord_link'); shared = l && Array.isArray(l.data) ? l.data.filter((x) => x && x.landlord) : []; } catch (e) { shared = []; } }
    if (a.is_head) {
      let co = null; try { co = (await sb.from('companies').select('name,setup_completed_at,billed_by').maybeSingle()).data; } catch { co = null; }
      if (co && co.setup_completed_at === null) return viewSetup(co, shared);
      billedBy = (co && co.billed_by) || 'stripe';
    }
    let banner = null;
    if (a.state === 'payment_failed') {
      banner = a.is_head
        ? h('div', { class: 'msg err', role: 'alert' }, h('strong', {}, 'Your latest payment did not go through. '), 'Please update your payment details. If it is not paid within ' + daysWord(a.days_left) + ' (by ' + fmtDate(a.ends_at) + '), your account will be put on stop and nobody at your company will be able to access anything.')
        : h('div', { class: 'msg err', role: 'alert' }, 'A payment for this account has failed. Please ask your head-office user to fix it, or the account will be put on stop by ' + fmtDate(a.ends_at) + '.');
    } else if (a.state === 'cancelling') {
      banner = h('div', { class: 'msg err', role: 'status' }, 'Your account is due to close on ' + fmtDate(a.ends_at) + '. After that you will not be able to sign in and your data will be removed.',
        a.is_head && h('div', {}, h('button', { class: 'btn ghost', onclick: async (e) => { e.target.disabled = true; const r = await cancellation('withdraw'); if (!r.ok) { e.target.disabled = false; e.target.after(h('div', { class: 'msg err', role: 'alert' }, r.error || 'We could not do that. Please contact Tremcore.')); return; } route(); } }, 'Keep my account')));
    }
    const returned = { extra: new URLSearchParams(location.search).get('extra'), paid: new URLSearchParams(location.search).get('paid') };   // coming back from paying for an add-on
    if (location.search.includes('paid=')) history.replaceState(null, '', '/app/');
    const account = [
      h('div', { class: 'kv' }, h('span', {}, 'Access'), h('span', {}, ROLE_LABEL[req.role_name] || req.role_name)),
      h('div', { class: 'kv' }, h('span', {}, '2FA'), h('span', { class: 'badge ' + (hasFactor ? 'on' : 'off') }, hasFactor ? 'On' : 'Off')),
      !hasFactor && h('button', { class: 'btn ghost', onclick: () => { wantEnroll = true; route(); } }, 'Set up 2FA'),
      a.is_head && h('button', { class: 'btn', id: 'team-open', onclick: () => viewTeam() }, 'Manage my team'),
      a.is_head && (billedBy === 'apple' || billedBy === 'google') ? h('button', { class: 'btn ghost', id: 'store-manage', onclick: () => TCN().storeManage() }, 'Manage my subscription') : null,
      a.is_head && (billedBy === 'apple' || billedBy === 'google') && TCN().native ? h('button', { class: 'btn ghost', id: 'store-restore-acct', onclick: async (e) => { await busy(e.target, () => TCN().storeRestore()); refreshApp(); } }, 'Restore purchases') : null,
      a.is_head && a.state !== 'cancelling' && billedBy !== 'apple' && billedBy !== 'google' && billedBy !== 'landlord' && !owner && h('button', { class: 'btn ghost', id: 'cancel-start', onclick: () => viewCancel() }, 'Cancel my subscription'),
      h('button', { class: 'btn ghost', id: 'refresh-app', onclick: (e) => { e.target.disabled = true; e.target.textContent = 'Refreshing…'; refreshApp(); } }, 'Refresh'),
      h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')];
    const note = setupNote; setupNote = null;
    return window.TCPassport.mount({ sb, h, show: showIn, message, busy, fmtDate, req, banner, account, note, returned, shared, ownHub: owner ? { site: at.get('mysite') } : null });
  }

  // Pay now: the server makes a Stripe payment page for THIS company (it looks the company up from the signed-in token), and we go there.
  // When Stripe confirms the payment (a message to our server, not the browser coming back) the account opens.
  let payChecks = 0;
  let billedBy = 'stripe';   // where the head-office user's subscription is paid: stripe, apple, google or none
  async function viewAwaitingPayment(a) {
    const q = new URLSearchParams(location.search).get('paid');
    const box = h('div', { id: 'pay-msg' });
    let auto = false; try { auto = sessionStorage.getItem('tc_autopay') === '1'; sessionStorage.removeItem('tc_autopay'); } catch (e) { auto = false; }   // just signed up: go straight to Stripe
    const confirming = q === '1' && payChecks < 20;
    let offerBad = false; try { offerBad = sessionStorage.getItem('tc_offer_bad') === '1'; } catch (e) { offerBad = false; }
    if (offerBad) auto = false;   // never charge the normal price without the person seeing that their code did not work
    auto = auto && a.is_head && !confirming && q !== '0';
    if (offerBad && !box.textContent) box.append(h('div', { class: 'msg err', role: 'alert', id: 'offer-bad' }, 'Your discount code was not valid, has already been used, or has expired, so it has not been applied. The normal price will be charged. If you think this is wrong, contact Tremcore before you pay.'));
    if (confirming) { payChecks += 1; setTimeout(route, 3000); }
    // Tremcore Managed: say what they pay, or that their Direct Debit is already on its way.
    let mp = null; try { const bp = await sb.rpc('billing_plan'); if (bp && bp.data && bp.data.managed) mp = bp.data; } catch (e) { mp = null; }
    if (TCN().native && !mp) return viewSubscribeInApp(a, confirming);
    if (mp && mp.pending) return showIn(h('div', { class: 'card' }, h('h1', {}, 'Your Direct Debit is on its way'), h('p', {}, 'Your passport opens as soon as the first payment clears, usually within a few working days. There is nothing else to do. We will email you when it is open.'), h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')));
    const btn = h('button', { class: 'btn', id: 'pay-now', onclick: async (e) => {
      await busy(e.target, async () => {
        try {
          const { data: { session } } = await sb.auth.getSession();
          const r = await fetch(TCN().api('/api/checkout'), { method: 'POST', headers: { Authorization: 'Bearer ' + ((session && session.access_token) || '') } });
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.url) { if (TCN().native) { await TCN().openExternal(j.url); return; } location.href = j.url; return; }
          message(box, 'err', j.error || 'Sorry, we could not start the payment. Please try again, or contact Tremcore.');
        } catch { message(box, 'err', 'Sorry, we could not start the payment. Please try again, or contact Tremcore.'); }
      });
    } }, mp ? (mp.managed_total ? 'Pay ' + pounds(mp.managed_total) + ' a month' : 'Open my passport') : 'Pay now');
    showIn(h('div', { class: 'card' }, h('h1', {}, confirming ? 'Confirming your payment' : 'One step left: payment'),
      confirming ? h('p', {}, 'Thank you. We are waiting for your payment to be confirmed. This page updates by itself, usually within a few seconds.')
        : h('p', {}, auto ? 'Taking you to our secure payment page…' : a.is_head ? 'Your account has been created. It opens as soon as your payment is confirmed.' : 'This account is waiting for its first payment. Please ask your head-office user.'),
      q === '0' && h('div', { class: 'msg err', role: 'status' }, 'The payment was not completed. You have not been charged. You can try again when you are ready.'),
      a.is_head && !confirming && btn, box,
      h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')));
    if (auto) btn.click();
  }

  // The phone app: subscribe to the passport through Apple or Google (site band = the sites asked for at sign-up). The store takes the
  // payment, RevenueCat tells our server, the database opens the account; this screen then checks again until it is open.
  let storeChecks = 0;
  async function viewSubscribeInApp(a, confirming) {
    const box = h('div', { id: 'pay-msg' });
    const card = (...kids) => showIn(h('div', { class: 'card', id: 'store-subscribe' }, ...kids, h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')));
    if (!a.is_head) return card(h('h1', {}, 'Waiting for the first payment'), h('p', {}, 'This account is waiting for its head-office user to subscribe.'));
    if (confirming) { storeChecks += 1; if (storeChecks <= 20) { setTimeout(route, 3000); return card(h('h1', {}, 'Confirming your subscription'), h('p', {}, 'Thank you. We are waiting for ' + (TCN().storeName || 'the store') + ' to confirm it. This page updates by itself, usually within a few seconds.')); }
      storeChecks = 0; return card(h('h1', {}, 'Nearly there'), h('p', { class: 'msg err' }, 'Your subscription is taking longer than usual to confirm. Please press Restore purchases, or check again in a few minutes. If it still has not appeared, contact Tremcore.'), h('button', { class: 'btn', id: 'store-restore', onclick: async (ev) => { await busy(ev.target, () => TCN().storeRestore()); route(); } }, 'Restore purchases')); }
    if (!storeKeys) return card(h('h1', {}, 'Nearly there'), h('p', {}, 'Subscribing inside the app is not switched on yet. Please contact Tremcore, or subscribe on the Tremcore website and then sign in here.'));
    let sites = 1; try { const pr = await sb.from('properties').select('id'); sites = (pr && pr.data && pr.data.length) || 1; } catch (e) { sites = 1; }
    const band = bandFor(sites);
    if (!band) return card(h('h1', {}, 'Nearly there'), h('p', {}, 'The app covers up to 10 sites. Please subscribe on the Tremcore website.'));
    let products = {}; try { products = await TCN().storeProducts(true); } catch (e) { products = {}; }
    const sp = products['tremcore_passport_' + band] || {};
    const buy = (period, label) => sp[period] ? h('button', { class: 'btn', id: 'store-buy-' + period, onclick: async (ev) => {
      await busy(ev.target, async () => {
        const r = await TCN().storeBuy('tremcore_passport_' + band, period);
        if (r.ok) { storeChecks = 1; return viewSubscribeInApp(a, true); }
        message(box, 'err', r.error === 'cancelled' ? 'The purchase was not completed. You have not been charged.' : 'Sorry, the purchase did not go through. Please try again, or contact Tremcore.');
      });
    } }, label + ' \u00b7 ' + sp[period].price) : null;
    card(h('h1', {}, 'One step left: subscribe'),
      h('p', {}, 'Your account has been created. It opens as soon as your subscription is confirmed. Your plan covers up to ' + band + (band === 1 ? ' site.' : ' sites.')),
      sp.month || sp.year ? h('div', { class: 'row', id: 'store-buttons' }, buy('year', 'Yearly, save 15%'), buy('month', 'Monthly')) : h('p', { class: 'msg err', id: 'store-none' }, 'The subscription is not available from ' + (TCN().storeName || 'the store') + ' just now. Please try again shortly, or contact Tremcore.'),
      h('p', { class: 'muted small', id: 'store-terms' }, 'Payment is taken by ' + (TCN().storeName || 'the store') + '. The subscription renews automatically unless you cancel it in your phone\'s subscription settings at least 24 hours before the end of the period. ', h('a', { href: TCN().origin() + '/terms/', target: '_blank', rel: 'noopener' }, 'Terms'), ' \u00b7 ', h('a', { href: TCN().origin() + '/privacy/', target: '_blank', rel: 'noopener' }, 'Privacy')),
      h('button', { class: 'linkbtn', type: 'button', id: 'store-restore', onclick: async (ev) => { await busy(ev.target, () => TCN().storeRestore()); storeChecks = 1; viewSubscribeInApp(a, true); } }, 'Already subscribed on this account? Restore purchases'),
      box);
  }

  function viewAccessProblem(why) {
    showIn(h('div', { class: 'card' }, h('h1', {}, 'We could not check your account'),
      h('p', {}, 'Something went wrong while checking your account, so we have not opened it. Please try again. If it keeps happening, contact Tremcore and quote the note below.'),
      h('p', { class: 'muted small', id: 'access-why' }, 'Note: ' + String(why).slice(0, 200)),
      h('button', { class: 'btn', id: 'access-retry', onclick: () => route() }, 'Try again'),
      h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')));
  }

  function viewStopped(a) {
    showIn(h('div', { class: 'card' }, h('h1', {}, 'Your account is on stop'),
      h('p', { class: 'muted' }, 'You cannot open anything in this account at the moment.'),
      h('p', {}, a.is_head ? 'If a payment failed, please contact Tremcore. If your notice period has ended, the account is closed and your data is being removed.'
        : 'Please ask your head-office user, or contact Tremcore.'),
      h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')));
  }

  // Cancelling goes through our server so that the Stripe subscription is ended (or kept) at the same time as our own records.
  async function cancellation(action) {
    try {
      const { data: { session } } = await sb.auth.getSession();
      const r = await fetch(TCN().api('/api/cancellation'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ((session && session.access_token) || '') }, body: JSON.stringify({ action }) });
      const j = await r.json().catch(() => ({}));
      return r.ok ? { ok: true } : { ok: false, error: j.error };
    } catch (e) { return { ok: false, error: 'Sorry, that did not go through. Please check your connection and try again.' }; }
  }

  function viewCancel() {
    const msg = h('div', { id: 'cancel-msg' });
    showIn(h('div', { class: 'card' }, h('h1', {}, 'Cancel my subscription'),
      h('p', {}, 'We need one month\u2019s notice. You keep full access until the notice ends. After that you will not be able to sign in and all your data will be removed.'),
      h('p', { class: 'muted' }, 'If you have paid for a year up front, you keep access to the end of the year you paid for and that payment is not refunded (see the Terms). Please download or save anything you need before the end date.'),
      msg,
      h('button', { class: 'btn', id: 'cancel-confirm', onclick: async () => {
        const r = await cancellation('request');
        if (!r.ok) { msg.replaceChildren(h('div', { class: 'msg err', role: 'alert' }, r.error || 'We could not record your notice. Please contact Tremcore.')); return; }
        route();
      } }, 'Give my notice'),
      h('button', { class: 'btn ghost', onclick: () => route() }, 'Go back')));
  }


  // ---------- First-run set-up: contact details, then tick the core checks that apply ----------
  async function viewSetup(co, shared) {
    const checks = ((await sb.from('core_checks').select('code,label').order('sort')).data) || [];
    const mySites = ((await sb.from('properties').select('id,name,address,postcode').order('name')).data) || [];
    const siteRows = mySites.map((x) => ({ id: x.id, name: tidy(h('input', { 'aria-label': 'Name of ' + x.name, maxlength: '160', value: /^Site \d+$/.test(x.name) ? '' : x.name, placeholder: x.name })), address: window.TCFormat.tidyBox(h('input', { 'aria-label': 'Address of ' + x.name, maxlength: '300', value: x.address || '', autocomplete: 'off' })), postcode: window.TCFormat.tidyBox(h('input', { 'aria-label': 'Postcode of ' + x.name, maxlength: '12', value: x.postcode || '', autocomplete: 'off', placeholder: 'ME3 8FX' }), 'postcode'), was: x.name }));
    const box = h('div', { id: 'setup-msg' });
    const F = window.TCFormat;
    const phone = F.tidyBox(h('input', { id: 'st-phone', required: 'required', 'aria-required': 'true', type: 'tel', autocomplete: 'tel', maxlength: '40', placeholder: '01634 123456' }), 'phone');
    const addr = F.tidyBox(h('input', { id: 'st-addr', required: 'required', 'aria-required': 'true', autocomplete: 'street-address', maxlength: '300' }));
    const pcode = F.tidyBox(h('input', { id: 'st-pc', required: 'required', 'aria-required': 'true', autocomplete: 'postal-code', maxlength: '12', placeholder: 'ME3 8FX' }), 'postcode');
    // A tenant's landlord has chosen some checks already: they are ticked and stay ticked.
    const chosen = (shared && shared[0]) || null, fixed = new Set((chosen && chosen.codes) || []);
    const boxes = checks.map((c) => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'core', value: c.code, checked: fixed.has(c.code), disabled: fixed.has(c.code) }), h('span', {}, c.label, fixed.has(c.code) ? h('span', { class: 'muted small block' }, 'Chosen by ' + chosen.landlord) : null)));
    const all = h('button', { type: 'button', class: 'linkbtn', id: 'st-all', onclick: () => root.querySelectorAll('input[name=core]').forEach((i) => { i.checked = true; }) }, 'Tick all');
    const btn = h('button', { class: 'btn', type: 'submit', id: 'st-go' }, 'Finish set-up');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const codes = [...root.querySelectorAll('input[name=core]:checked')].map((i) => i.value);
      const ph = F.phone(phone.value), bpc = F.postcode(pcode.value);
      if (!ph.value) return message(box, 'err', 'Please add your business phone number.');
      if (!ph.ok) return message(box, 'err', F.PHONE_HELP);
      if (!addr.value.trim()) return message(box, 'err', 'Please add your business address.');
      if (!bpc.value) return message(box, 'err', 'Please add your business postcode.');
      if (!bpc.ok) return message(box, 'err', 'Business postcode: ' + F.POSTCODE_HELP);
      for (let i = 0; i < siteRows.length; i++) {
        const x = siteRows[i];
        if (!x.name.value.trim()) return message(box, 'err', 'Please give site ' + (i + 1) + ' a name.');
        if (!x.address.value.trim()) return message(box, 'err', 'Please add the address of ' + (x.name.value.trim() || 'site ' + (i + 1)) + '.');
        if (!x.postcode.value.trim()) return message(box, 'err', 'Please add the postcode of ' + (x.name.value.trim() || 'site ' + (i + 1)) + '.');
      }
      const spcs = siteRows.map((x) => F.postcode(x.postcode.value)); if (spcs.some((q) => !q.ok)) return message(box, 'err', 'Site postcode: ' + F.POSTCODE_HELP);
      await busy(btn, async () => {
        const sitesOut = siteRows.map((x, i) => ({ id: x.id, name: titleCase(x.name.value.trim()) || x.was, address: F.cap(x.address.value.trim()) || null, postcode: spcs[i].value || null }));
        const r = await sb.rpc('finish_setup', { p_phone: ph.value || null, p_address: F.cap(addr.value.trim()) || null, p_postcode: bpc.value || null, p_codes: codes, p_sites: sitesOut });
        if (r.error) return message(box, 'err', 'Sorry, we could not save that. Please try again, or contact Tremcore.');
        if (siteRows.length > 1 && codes.length) setupNote = 'The checks you ticked were added to every site. Different sites need different checks, so open Compliance and use "Checks by site" to change what each site has.';
        route();
      });
    } },
      h('h3', {}, 'About your business'),
      h('label', { for: 'st-phone' }, 'Business phone number'), phone,
      h('label', { for: 'st-addr' }, 'Business address'), addr,
      h('label', { for: 'st-pc' }, 'Postcode'), pcode,
      h('h3', {}, mySites.length === 1 ? 'Your site' : 'Your sites'),
      h('p', { class: 'muted small' }, 'Give each site a name, its address and its postcode. You can change these later.'),
      ...siteRows.map((x, i) => h('div', { class: 'member', 'data-site-row': x.id }, h('label', {}, 'Site ' + (i + 1) + ' name'), x.name, h('label', {}, 'Address'), x.address, h('label', {}, 'Postcode'), x.postcode)),
      h('h3', {}, 'Which compliance checks apply to your premises?'),
      h('p', { class: 'muted small' }, 'Tick the ones you want to track. They are added to all of your sites with no dates yet, so they show as missing until you add a date or certificate. You can add your own checks and change these later. Which checks apply to your premises depends on your own circumstances and risk assessment.'),
      h('div', { class: 'checklist' }, ...boxes), all, btn, box, h('div', { class: 'row' }, h('button', { type: 'button', class: 'linkbtn', id: 'st-signout', onclick: signOut }, 'Sign out')));
    showForm(h('div', { class: 'card wide' }, h('h1', {}, 'Welcome to your passport' + (co && co.name ? ', ' + co.name : '')), h('p', { class: 'muted' }, 'Two quick things to set up.'), form));
  }

  // ---------- Team: the head-office user decides who can do what ----------
  const PERM_LABEL = { view: 'View only', update: 'Can update records', full: 'Full control of their sites' };
  const TEAM_ERR = (e) => { const m = (e && e.message) || '';
    return /user_limit_reached/.test(m) ? 'You have used all the users in your plan. Add another site to include one more user, or contact Tremcore.'
      : /already_member/.test(m) ? 'That person is already in your team.'
      : /invalid_details/.test(m) ? 'Please check the name, email, access level and that at least one site is ticked.'
      : /mfa_required|not_allowed/.test(m) ? 'You are not allowed to do that.' : 'Sorry, that did not work. Please try again.'; };

  async function viewTeam(note) {
    showForm(h('div', { class: 'card wide' }, h('p', { class: 'muted center' }, 'Loading…')));
    const [m, pend, sum, sites] = await Promise.all([sb.rpc('team_members'), sb.rpc('team_pending'), sb.rpc('team_summary'), sb.from('properties').select('id,name').order('name')]);
    if (m.error || !m.data) return viewHomeAgain();
    const members = m.data, pending = pend.data || [], s = (sum.data && sum.data[0]) || { used: members.length, allowed: members.length, require_mfa: false };
    const siteList = sites.data || [];
    const box = h('div', { id: 'team-msg' });
    if (note) message(box, 'ok', note);
    const siteChecks = (selected, idp) => h('div', { class: 'sites' }, siteList.map((x) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value: x.id, 'data-site': idp, checked: selected.includes(x.id) }), h('span', {}, x.name))));
    const picked = (root_) => [...root_.querySelectorAll('input[data-site]:checked')].map((i) => i.value);
    const permSelect = (val, id) => h('select', { id }, Object.keys(PERM_LABEL).map((k) => h('option', { value: k, selected: k === val }, PERM_LABEL[k])));

    const rows = members.map((u) => {
      if (u.role === 'client_super') return h('div', { class: 'member' }, h('strong', {}, u.full_name), ' ', h('span', { class: 'muted' }, u.email + ' · Head office, sees all sites'));
      const permSel = permSelect(u.perm, 'perm-' + u.user_id), active = h('input', { type: 'checkbox', checked: u.active });
      const card = h('div', { class: 'member', 'data-user': u.user_id }, h('strong', {}, u.full_name), ' ', h('span', { class: 'muted' }, u.email),
        h('div', {}, h('label', { for: 'perm-' + u.user_id }, 'Access'), permSel), siteChecks(u.property_ids || [], u.user_id),
        h('label', { class: 'check' }, active, h('span', {}, 'Can sign in')),
        h('button', { class: 'btn ghost', 'data-save': u.user_id, onclick: async (e) => {
          const ids = picked(card); if (!ids.length) return message(box, 'err', 'Tick at least one site for ' + u.full_name + '.');
          await busy(e.target, async () => { const r = await sb.rpc('team_set_access', { p_user: u.user_id, p_perm: permSel.value, p_property_ids: ids, p_active: active.checked });
            if (r.error) return message(box, 'err', TEAM_ERR(r.error)); viewTeam('Saved changes for ' + u.full_name + '.'); }); } }, 'Save'));
      return card;
    });

    const iname = tidy(h('input', { id: 'inv-name', maxlength: '120' })), imail = h('input', { id: 'inv-email', type: 'email', inputmode: 'email', maxlength: '200' });
    const iperm = permSelect('update', 'inv-perm'), isites = siteChecks([], 'new');
    const full = s.used >= s.allowed;
    const invite = h('form', { class: 'member', novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const ids = picked(isites); if (!iname.value.trim() || !imail.value.trim() || !ids.length) return message(box, 'err', 'Please add their name, email and at least one site.');
      const r = await sb.rpc('team_invite', { p_email: imail.value.trim(), p_full_name: iname.value.trim(), p_perm: iperm.value, p_property_ids: ids });
      if (r.error) return message(box, 'err', TEAM_ERR(r.error));
      viewTeam('Invitation saved for ' + imail.value.trim() + '. Send them this link: ' + TCN().origin() + '/app/?invite=1 . They must sign up with that same email address.');
    } }, h('h3', {}, 'Add a person'), full && h('p', { class: 'muted' }, 'All ' + s.allowed + ' users in your plan are in use. Each extra site includes one more user.'),
      h('label', { for: 'inv-name' }, 'Their name'), iname, h('label', { for: 'inv-email' }, 'Their email address'), imail,
      h('label', { for: 'inv-perm' }, 'What they can do'), iperm, h('p', { class: 'muted small' }, 'Which sites can they see?'), isites,
      h('button', { class: 'btn', type: 'submit', id: 'inv-go', disabled: full }, 'Save invitation'));

    const pendRows = pending.map((i) => h('div', { class: 'member' }, h('strong', {}, i.full_name), ' ', h('span', { class: 'muted' }, i.email + ' · waiting to sign up · ' + PERM_LABEL[i.perm]),
      h('button', { class: 'btn ghost', 'data-cancel': i.id, onclick: async () => { await sb.rpc('team_cancel_invite', { p_id: i.id }); viewTeam('Invitation cancelled.'); } }, 'Cancel')));

    const mfa = h('input', { type: 'checkbox', id: 'team-mfa', checked: s.require_mfa, onchange: async (e) => { const r = await sb.rpc('team_set_require_mfa', { p_on: e.target.checked }); viewTeam(r.error ? null : (e.target.checked ? '2FA is now required for everyone in your company.' : '2FA is now optional for your site users.')); } });
    showForm(h('div', { class: 'card wide' }, h('h1', {}, 'My team'),
      h('p', { class: 'muted' }, s.used + ' of ' + s.allowed + ' users in use. Your price includes one user for your first site and one more for each extra site.'),
      box, ...rows, pendRows.length ? h('h3', {}, 'Waiting to sign up') : null, ...pendRows, invite,
      h('label', { class: 'check' }, mfa, h('span', {}, 'Require 2FA (authenticator app) for everyone in my company. It is always required for head-office users.')),
      h('button', { class: 'btn ghost', onclick: () => route() }, 'Back')));
  }
  function viewHomeAgain() { route(); }

  // The invited person creates their own login here. Nothing is created in the company until they confirm their email and sign in.
  async function viewInviteSignup() {
    const box = h('div');
    const name = tidy(h('input', { id: 'iv-name', autocomplete: 'name', required: true, maxlength: '120' }));
    const email = h('input', { id: 'iv-email', type: 'email', autocomplete: 'username', required: true, inputmode: 'email' });
    const pass = h('input', { id: 'iv-pass', type: 'password', autocomplete: 'new-password', required: true, minlength: String(MIN_PASSWORD) });
    const terms = h('input', { id: 'iv-terms', type: 'checkbox' });
    const btn = h('button', { class: 'btn', type: 'submit' }, 'Create my login');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      if (!name.value.trim()) return message(box, 'err', 'Please enter your name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) return message(box, 'err', 'Please check your email address.');
      if (pass.value.length < MIN_PASSWORD) return message(box, 'err', 'Use at least ' + MIN_PASSWORD + ' characters for your password.');
      if (!terms.checked) return message(box, 'err', 'Please tick the box to agree to the terms and privacy notice.');
      await busy(btn, async () => {
        const { data, error } = await sb.auth.signUp({ email: email.value.trim(), password: pass.value, options: { emailRedirectTo: TCN().origin() + '/app/', data: { invited: true, signup_full_name: name.value.trim(), terms_accepted_at: new Date().toISOString() } } });
        if (error) return message(box, 'err', /already/i.test(error.message || '') ? 'That email already has a login. Try signing in.' : 'Sorry, we could not create the login: ' + error.message);
        pass.value = '';
        if (data && data.session) return route();
        viewCheckEmail(email.value.trim());
      });
    } }, h('label', { for: 'iv-name' }, 'Your name'), name, h('label', { for: 'iv-email' }, 'Your email address (the one you were invited on)'), email,
      h('label', { for: 'iv-pass' }, 'Choose a password'), pass,
      h('label', { class: 'check' }, terms, h('span', {}, 'I agree to the ', h('a', { href: '/terms/', target: '_blank', rel: 'noopener' }, 'terms and conditions'), ' and have read the ', h('a', { href: '/privacy/', target: '_blank', rel: 'noopener' }, 'privacy notice'), '.')),
      btn, box, h('div', { class: 'row' }, h('button', { type: 'button', class: 'linkbtn', onclick: () => viewLogin() }, 'I already have a login')));
    show(h('div', { class: 'card' }, h('h1', {}, 'Join your team'), h('p', { class: 'muted' }, 'Your head-office user has invited you. Sign up with the same email address they used.'), form));
  }

  // ---------- Self-Managed sign-up ----------
  // The details typed here are kept with the new login (as account details) until the emailed link is opened;
  // the first confirmed sign-in then creates the company through signup_company(), which only ever makes a Level 1 trial.
  async function viewSignup(typed) {
    show(h('div', { class: 'card' }, h('p', { class: 'muted center' }, 'Loading…')));
    let open = false;
    try { open = (await sb.rpc('signup_open')).data === true; } catch { open = false; }
    if (!open) {
      return show(h('div', { class: 'card' }, h('h1', {}, 'Sign-up is not open yet'),
        h('p', { class: 'muted' }, 'We are not taking new accounts online just yet. Please check back soon, or ask us a question.'),
        h('a', { class: 'btn', href: '/contact/' }, 'Ask a question'),
        h('button', { class: 'btn ghost', onclick: () => viewLogin() }, 'Back to sign in')));
    }
    try { sessionStorage.removeItem('tc_offer_bad'); } catch (e) { /* ignore */ }
    const box = h('div');
    const name = tidy(h('input', { id: 'su-name', autocomplete: 'name', required: true, maxlength: '120' }));
    const company = tidy(h('input', { id: 'su-company', autocomplete: 'organization', required: true, maxlength: '160' }));
    const sites = h('input', { id: 'su-sites', type: 'number', min: '1', max: '100', step: '1', value: '1', inputmode: 'numeric', required: true });
    const email = h('input', { id: 'su-email', type: 'email', autocomplete: 'username', required: true, inputmode: 'email' });
    const pass = h('input', { id: 'su-pass', type: 'password', autocomplete: 'new-password', required: true, minlength: String(MIN_PASSWORD) });
    const terms = h('input', { id: 'su-terms', type: 'checkbox' });
    // An introductory-offer code, usually already filled in from the link in the email Tremcore sent.
    let linkCode = ''; try { linkCode = (new URLSearchParams(location.search).get('code') || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30); } catch (e) { /* ignore */ }
    const offerBox = h('input', { id: 'su-code', autocomplete: 'off', maxlength: '30', value: linkCode, placeholder: 'For example TC-AB12CD' });
    const offerNote = h('p', { class: 'muted small', id: 'su-code-note' });
    const codeValue = () => offerBox.value.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    const showOfferNote = () => { offerNote.textContent = codeValue() ? 'The introductory offer is for monthly billing, so you will be charged monthly. We check your code when you press the button.' : ''; };
    offerBox.addEventListener('input', () => { showOfferNote(); if (codeValue()) { const m = document.querySelector('input[name=su-billing][value=monthly]'); if (m) m.checked = true; } }); showOfferNote();
    const count = () => { const n = Math.floor(Number(sites.value)); return n >= 1 && n <= 100 ? n : 0; };
    const monthlyTxt = h('span', { id: 'su-monthly' }), annualTxt = h('span', { id: 'su-annual' });
    // What to buy: the Compliance Passport (standard), a package built in the hub, or add-ons on their own.
    const yearlyOf = (pence) => Math.round(pence * 12 * 0.85 / 10) * 10;
    // A package is never listed: it is offered only through the link Tremcore emails (?package=<code>). The app offers the passport alone.
    let pkgParam = ''; try { pkgParam = String(new URLSearchParams(location.search).get('package') || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40); } catch (e) { pkgParam = ''; }
    if (!TCN().native && typed && typed.voucher) pkgParam = typed.voucher;
    if (!TCN().native && !pkgParam && linkCode && catalog.packages.some((pk) => pk.code === linkCode.toLowerCase())) { pkgParam = linkCode.toLowerCase(); linkCode = ''; offerBox.value = ''; }
    const offeredPackages = TCN().native || !pkgParam ? [] : catalog.packages.filter((pk) => pk.code === pkgParam);
    const offeredExtras = TCN().native ? [] : catalog.extras;
    const inApp = TCN().native, storeOn = inApp && !!storeKeys;
    let storePrices = {}; if (storeOn) { try { storePrices = await TCN().storeProducts(); } catch (e) { storePrices = {}; } }
    // With a voucher, the voucher is the only choice shown.
    const planOpts = (offeredPackages.length ? [] : [['passport', 'Compliance Passport', 'Self-Managed: your compliance records, certificates, reminders, tasks and emergency information.']])
      .concat(offeredPackages.map((pk) => ['package:' + pk.code, pk.name, (pk.description ? pk.description + ' ' : '') + 'Includes ' + (pk.includes_passport ? ['the Compliance Passport'] : []).concat(Array.isArray(pk.extra_names) ? pk.extra_names : []).join(', ') + '.']))
      .concat(offeredExtras.length && !offeredPackages.length ? [['addons', 'Add-ons only', 'Just the tools you pick, without the Compliance Passport.']] : []);
    const extraBoxes = offeredExtras.map((e) => h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'su-extra', value: e.code, id: 'su-extra-' + e.code }), h('span', {}, e.name + ': ' + pounds(e.price_pence) + (e.charged_per === 'site' ? ' per site' : '') + ' a month')));
    const addonsBox = h('div', { id: 'su-addons', hidden: true }, h('p', { class: 'muted small' }, 'Choose the add-ons you want:'), ...extraBoxes);
    const planBox = planOpts.length > 1 || offeredPackages.length ? h('fieldset', { class: 'choices', id: 'su-plans' }, h('legend', {}, offeredPackages.length ? 'Your voucher' : 'What would you like?'),
      ...planOpts.map(([val, title, detail], i) => h('label', { class: 'check plan' }, h('input', { type: 'radio', name: 'su-plan', value: val, checked: i === 0 }), h('span', {}, h('strong', {}, title), ' ', h('span', { class: 'muted small' }, detail)))), addonsBox) : null;
    const planValue = () => (planBox && (planBox.querySelector('input[name=su-plan]:checked') || {}).value) || 'passport';
    const chosenExtras = () => [...addonsBox.querySelectorAll('input[name=su-extra]:checked')].map((x) => x.value);
    // In the app the price is the store's own price for the site band (text from the store), never per site.
    const bandPrice = (n, interval) => { const b = bandFor(n); const sp = b && storePrices['tremcore_passport_' + b]; return sp && sp[interval === 'annual' ? 'year' : 'month'] ? sp[interval === 'annual' ? 'year' : 'month'].price : null; };
    const totals = (n, interval) => {
      const v = planValue();
      if (v.startsWith('package:')) { const pk = catalog.packages.find((x) => x.code === v.slice(8)); const pr = pk ? (interval === 'annual' ? pk.annual : pk.monthly) : [0, 0]; return (pr[0] || 0) + (pr[1] || 0) * Math.max(0, n - 1); }
      if (v === 'addons') return chosenExtras().reduce((sum, c) => { const e = catalog.extras.find((x) => x.code === c); if (!e) return sum; return sum + (interval === 'annual' ? (e.yearly_pence || yearlyOf(e.price_pence)) : e.price_pence) * (e.charged_per === 'site' ? n : 1); }, 0);
      return totalFor(n, interval);
    };
    const refresh = () => { const n = count(), none = planValue() === 'addons' && !chosenExtras().length;
      addonsBox.hidden = planValue() !== 'addons';
      if (inApp) {
        const b = bandFor(n);
        monthlyTxt.textContent = !n ? 'Choose 1 to 10 sites' : !b ? 'For more than 10 sites, sign up on the Tremcore website' : (bandPrice(n, 'monthly') || pounds(totals(b, 'monthly'))) + ' a month (up to ' + b + (b === 1 ? ' site)' : ' sites)');
        annualTxt.textContent = !n || !b ? '' : (bandPrice(n, 'annual') || pounds(totals(b, 'annual'))) + ' a year';
        return;
      }
      monthlyTxt.textContent = !n ? 'Choose 1 to 100 sites' : none ? 'Choose at least one add-on' : pounds(totals(n, 'monthly')) + ' a month';
      annualTxt.textContent = !n || none ? '' : pounds(totals(n, 'annual')) + ' a year'; };
    sites.addEventListener('input', refresh); if (planBox) planBox.addEventListener('change', refresh); refresh();
    const bill = (val, checked, title, detail) => h('label', { class: 'check plan' }, h('input', { type: 'radio', name: 'su-billing', value: val, checked }), h('span', {}, h('strong', {}, title), ' ', detail));
    const billing = h('fieldset', { class: 'plans' }, h('legend', {}, 'How would you like to pay?'),
      bill('monthly', !!linkCode || !!offeredPackages.length, 'Monthly', monthlyTxt),
      bill('annual', !linkCode && !offeredPackages.length, 'Yearly, save 15%', annualTxt),
      inApp ? h('p', { class: 'muted small', id: 'su-store-note' }, 'Priced by the number of sites: up to 1, 3, 6 or 10. Paid through ' + (TCN().storeName || 'the app store') + ' on the next screen; the subscription renews automatically until you cancel it in your phone\'s subscription settings.')
        : offeredPackages.length ? h('p', { class: 'muted small', id: 'su-voucher-price' }, 'With your voucher: ' + pounds(offeredPackages[0].monthly[0]) + ' a month for your first site' + (offeredPackages[0].monthly[1] ? ' and ' + pounds(offeredPackages[0].monthly[1]) + ' a month for each extra site' : '') + ' (yearly: ' + pounds(offeredPackages[0].annual[0]) + (offeredPackages[0].annual[1] ? ' and ' + pounds(offeredPackages[0].annual[1]) : '') + '). No VAT is added. Payment is taken when you sign up and your account opens as soon as it is confirmed.')
        : h('p', { class: 'muted small' }, pounds(PRICE.monthly[0]) + ' a month for your first site and ' + pounds(PRICE.monthly[1]) + ' a month for each extra site (yearly: ' + pounds(PRICE.annual[0]) + ' and ' + pounds(PRICE.annual[1]) + '). No VAT is added to these prices. Your first site includes a head-office user and one manager; each extra site includes one more user. Payment is taken when you sign up and your account opens as soon as it is confirmed.'));
    const btn = h('button', { class: 'btn', type: 'submit' }, inApp ? 'Sign up' : 'Sign up and pay');
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault();
      const v = { name: titleCase(name.value.trim()), company: titleCase(company.value.trim()), sites: count(), email: email.value.trim() };
      if (!v.name || !v.company) return message(box, 'err', 'Please fill in your name and your business name.');
      if (!v.sites) return message(box, 'err', 'Please choose how many sites you want to sign up, from 1 to 100.');
      if (inApp && !bandFor(v.sites)) return message(box, 'err', 'The app covers up to 10 sites. For more, please sign up on the Tremcore website.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) return message(box, 'err', 'Please check your email address.');
      if (pass.value.length < MIN_PASSWORD) return message(box, 'err', 'Use at least ' + MIN_PASSWORD + ' characters for your password. A few random words work well.');
      if (!terms.checked) return message(box, 'err', 'Please tick the box to agree to the terms and privacy notice.');
      if (planValue() === 'addons' && !chosenExtras().length) return message(box, 'err', 'Please choose at least one add-on, or pick the Compliance Passport.');
      if (useVoucher()) return;
      if (planValue() !== 'passport' && codeValue()) return message(box, 'err', 'Discount and access codes apply to the Compliance Passport on its own. Clear the code, or choose the Compliance Passport.');
      await busy(btn, async () => {
        const { data, error } = await sb.auth.signUp({ email: v.email, password: pass.value, options: {
          emailRedirectTo: TCN().origin() + '/app/',
          data: { signup_company: v.company, signup_full_name: v.name, signup_sites: v.sites, terms_accepted_at: new Date().toISOString(), signup_billing: (form.querySelector('input[name=su-billing]:checked') || {}).value === 'annual' && !codeValue() ? 'annual' : 'monthly', signup_offer_code: codeValue() || undefined,
            signup_package: planValue().startsWith('package:') ? planValue().slice(8) : undefined, signup_extras: planValue() === 'addons' ? chosenExtras().join(',') : undefined, signup_store: inApp ? '1' : undefined } } });
        if (error) {
          const m = error.message || '';
          return message(box, 'err', error.status === 429 ? 'Too many attempts. Please wait a few minutes and try again.'
            : /already/i.test(m) ? 'That email already has an account. Try signing in, or reset your password.'
            : /signups? .*(not allowed|disabled)/i.test(m) ? 'Sign-up is not available right now. Please contact Tremcore and we will help.'
            : /password/i.test(m) ? m : 'Sorry, we could not create the account: ' + m);
        }
        // Supabase hides whether an email is already registered: it "succeeds" but the new user has no identities. Say so plainly.
        if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) return message(box, 'err', 'That email already has an account, so we have not taken a payment. Try signing in, or reset your password. To start a new business, use a different email address.');
        pass.value = '';
        if (data && data.session) { try { sessionStorage.setItem('tc_autopay', '1'); } catch (e) { /* ignore */ } return route(); }     // email confirmation is off: carry straight on, and on to the payment
        if (inApp) return viewCheckEmail(v.email);   // the app: confirm the email, sign in, then subscribe through the store on the next screen
        // Money first: go straight to Stripe. The login exists but nothing opens until the payment is confirmed.
        const billingChoice = (form.querySelector('input[name=su-billing]:checked') || {}).value === 'annual' && !codeValue() ? 'annual' : 'monthly';
        let pay = null, why = '';
        try {
          const r = await fetch(TCN().api('/api/signup-checkout'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: v.email, company: v.company, name: v.name, sites: v.sites, billing: billingChoice, code: codeValue(), plan: planValue().startsWith('package:') ? 'package' : planValue(), package: planValue().startsWith('package:') ? planValue().slice(8) : undefined, extras: planValue() === 'addons' ? chosenExtras() : undefined }) });
          const j = await r.json().catch(() => ({})); if (r.ok && j.url) pay = j.url; else why = j.error || '';
        } catch { why = ''; }
        if (pay) { try { sessionStorage.setItem('tc_signup_email', v.email); } catch (e) { /* ignore */ } location.href = pay; return; }
        viewCheckEmail(v.email, why || 'We could not open the payment page just now. Nothing has been charged. Confirm your email, sign in, and you will be taken to the payment step.');
      });
    } },
      h('label', { for: 'su-name' }, 'Your name'), name,
      h('label', { for: 'su-company' }, 'Business name'), company,
      h('label', { for: 'su-sites' }, 'How many sites do you want to sign up?'), sites,
      h('p', { class: 'muted small' }, 'You can name your sites and add their addresses after you sign up.'),
      h('label', { for: 'su-email' }, 'Email address'), email,
      h('label', { for: 'su-pass' }, 'Password'), pass,
      planBox,
      billing,
      inApp ? null : offeredPackages.length ? h('div', { class: 'msg ok', id: 'su-voucher' }, 'Voucher ', h('strong', {}, pkgParam.toUpperCase()), ' is applied.') : [h('label', { for: 'su-code' }, 'Voucher or discount code (if you have one)'), offerBox, offerNote],
      h('label', { class: 'check' }, terms, h('span', {}, 'I am signing up for a business and agree to the ', h('a', { href: '/terms/', target: '_blank', rel: 'noopener' }, 'terms and conditions'), '. I have read the ', h('a', { href: '/privacy/', target: '_blank', rel: 'noopener' }, 'privacy notice'), '. (Both open in a new tab.)')),
      btn, box,
      h('div', { class: 'row' }, h('button', { type: 'button', class: 'linkbtn', onclick: () => viewLogin() }, 'I already have an account')));
    // A voucher typed by hand: show what it unlocks and its price, keeping whatever has been filled in so far.
    const useVoucher = () => { const pk = !inApp && !offeredPackages.length && catalog.packages.find((x) => x.code === codeValue().toLowerCase()); if (pk) viewSignup({ voucher: pk.code, name: name.value, company: company.value, sites: sites.value, email: email.value, terms: terms.checked }); return !!pk; };
    offerBox.addEventListener('change', useVoucher);
    if (typed) { name.value = typed.name; company.value = typed.company; sites.value = typed.sites; email.value = typed.email; terms.checked = typed.terms; refresh(); }
    show(h('div', { class: 'card' }, h('h1', {}, 'Sign up'),
      h('p', { class: 'muted' }, (offeredPackages.length ? 'Your voucher is ready to use. ' : offeredExtras.length ? 'The Compliance Passport, or add-ons on their own, for businesses. ' : 'Self-Managed Compliance Passport, for businesses. ') + 'You can add more sites and people after you sign in.'), form));
  }

  // "Send it again": the sign-up email is sometimes slow or lands in spam.
  function resendButton(email) {
    const note = h('div', { id: 'resend-msg' });
    return h('div', {}, h('button', { class: 'linkbtn', id: 'resend', type: 'button', onclick: async (e) => { await busy(e.target, async () => {
      const r = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: TCN().origin() + '/app/' } });
      message(note, r.error ? 'err' : 'ok', r.error ? (r.error.status === 429 ? 'Please wait a minute before asking for another email.' : 'Sorry, that did not send. Please try again, or contact Tremcore.') : 'Sent again. Please check your inbox and spam folder.');
    }); } }, 'Send the email again'), note);
  }

  // Back from Stripe after paying at sign-up (signed out: the email still has to be confirmed).
  function viewWelcome(paid, free) {
    let email = ''; try { email = sessionStorage.getItem('tc_signup_email') || ''; } catch (e) { /* ignore */ }
    show(h('div', { class: 'card', id: 'welcome' }, h('h1', {}, free ? 'You are all set' : paid ? 'Payment received. Thank you' : 'Payment not completed'),
      paid ? h('p', {}, 'One last step: we have emailed you a link' + (email ? ' at ' : '. '), email ? h('strong', {}, email) : null, email ? '. ' : '', 'Open it to confirm your address, then sign in. ' + (free ? 'Your account is already open: no payment is needed.' : 'Your account opens as soon as your payment is confirmed, usually within seconds.'))
        : h('p', {}, 'You have not been charged. Your sign-up is saved but nothing opens until you pay. Open the link we emailed you to confirm your address, sign in, and you will be taken to the payment step.'),
      h('p', { class: 'muted' }, 'You will be asked to set up 2FA with an authenticator app the first time you sign in. Nothing arrived? Check your spam folder.'),
      email ? resendButton(email) : null,
      h('button', { class: 'btn', onclick: () => viewLogin() }, 'Go to sign in'),
      paid ? getTheApp() : null));
  }

  // After sign-up: the hand-off to the phone app. Store buttons once it is published ("coming soon" until then), and an
  // "open the app" link for a phone that already has it. Not shown inside the app itself.
  function getTheApp() {
    if (TCN().native) return null;
    const ua = navigator.userAgent || '', onIos = /iPhone|iPad|iPod/i.test(ua), onAndroid = /Android/i.test(ua), onPhone = onIos || onAndroid;
    const store = (href, id, label) => h('a', { class: 'btn ghost storebtn', id, href, target: '_blank', rel: 'noopener' }, label);
    const buttons = [appLinks.appStore && (!onPhone || onIos) ? store(appLinks.appStore, 'get-ios', 'Download on the App Store') : null,
                     appLinks.playStore && (!onPhone || onAndroid) ? store(appLinks.playStore, 'get-android', 'Get it on Google Play') : null].filter(Boolean);
    return h('div', { class: 'getapp', id: 'get-the-app' }, h('h2', {}, 'Get the app'),
      h('p', { class: 'muted' }, 'The Tremcore Passport app for iPhone and Android gives you your reminders as notifications and your passport in your pocket. Sign in with the same email and password.'),
      buttons.length ? h('div', { class: 'row' }, ...buttons) : h('p', { class: 'muted', id: 'get-soon' }, 'Coming soon to the App Store and Google Play. Until then, sign in here on your phone and add this page to your home screen.'),
      onPhone ? h('p', { class: 'muted small' }, 'Already installed? ', h('a', { id: 'open-app', href: 'co.uk.tremcore.passport://app' }, 'Open the app')) : null);
  }

  function viewCheckEmail(email, extra) {
    show(h('div', { class: 'card' }, h('h1', {}, 'Check your email'),
      extra ? h('div', { class: 'msg err', role: 'status', id: 'pay-later' }, extra) : null,
      h('p', {}, 'We have sent a link to ', h('strong', {}, email), '. Open it to confirm your address, then sign in.'),
      h('p', { class: 'muted' }, 'You will be asked to set up 2FA with an authenticator app the first time you sign in. It keeps your records safe. Nothing arrived? Check your spam folder.'),
      resendButton(email),
      h('button', { class: 'btn ghost', onclick: () => viewLogin() }, 'Go to sign in')));
  }

  function viewSignupProblem(err) {
    const m = (err && err.message) || '';
    const text = /signup_closed/.test(m) ? 'Sign-up is not open at the moment. Please contact Tremcore and we will get you started.'
      : /email_not_confirmed/.test(m) ? 'Your email address has not been confirmed yet. Open the link we emailed you, then sign in again.'
      : /invalid_details/.test(m) ? 'Some of the details were not accepted. Please contact Tremcore and we will set you up.'
      : 'We could not finish setting up your account. Please contact Tremcore.';
    show(h('div', { class: 'card' }, h('h1', {}, 'Almost there'), h('div', { class: 'msg err', role: 'alert' }, text),
      h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')));
  }

  function viewNoAccount() {
    show(h('div', { class: 'card' }, h('h1', {}, 'No access yet'),
      h('p', { class: 'muted' }, 'You are signed in, but this account has not been set up for the Passport. Please contact Tremcore.'),
      h('button', { class: 'btn ghost', onclick: signOut }, 'Sign out')));
  }

  async function signOut() { wantEnroll = false; recovering = false; try { await TCN().pushForget(sb); } catch (e) { /* ignore */ } await sb.auth.signOut(); viewLogin(); }

  // ---------- routing: decide which screen the current session should see ----------
  async function route() {
    { const mq = new URLSearchParams(location.search); if (mq.get('landlord')) return viewLandlordInvite(mq.get('landlord').replace(/[^\w-]/g, '').slice(0, 80)); if (mq.get('managed')) return viewManagedInvite(mq.get('managed').replace(/[^\w-]/g, '').slice(0, 80), mq.has('preview')); }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { const q = new URLSearchParams(location.search);
      if (q.get('welcome') === '1' || q.get('welcome') === '0') { const paid = q.get('welcome') === '1', free = q.get('free') === '1'; history.replaceState(null, '', '/app/'); return viewWelcome(paid, free); }
      return q.has('invite') ? viewInviteSignup() : q.has('signup') ? viewSignup() : viewLogin(); }
    if (TCN().native && storeKeys && session.user) TCN().storeInit(storeKeys, session.user.id).catch(() => {});
    if (recovering) return viewReset();
    let { data: rows, error } = await sb.rpc('auth_requirements');
    let req = rows && rows[0];
    const meta = (session.user && session.user.user_metadata) || {};
    if (!error && !req && meta.signup_company && !finishingSignup) {
      finishingSignup = true;
      try {
        const made = await sb.rpc('signup_company', { p_company: meta.signup_company, p_full_name: meta.signup_full_name, p_sites: Number(meta.signup_sites) || 1, p_billing: meta.signup_billing === 'annual' ? 'annual' : 'monthly', p_package: meta.signup_package || null, p_extras: meta.signup_extras ? String(meta.signup_extras).split(',').filter(Boolean) : null });
        if (made.error) return viewSignupProblem(made.error);
        if (meta.signup_offer_code) {
          let bad = true; try { const att = await sb.rpc('attach_my_offer', { p_code: meta.signup_offer_code }); bad = !!att.error; } catch (e) { bad = true; }
          if (bad) { try { sessionStorage.setItem('tc_offer_bad', '1'); sessionStorage.removeItem('tc_autopay'); } catch (e) { /* ignore */ } }
        }
        ({ data: rows, error } = await sb.rpc('auth_requirements'));
        req = rows && rows[0];
      } finally { finishingSignup = false; }
    }
    if (!error && !req && meta.invited && !finishingSignup) {
      finishingSignup = true;
      try {
        const got = await sb.rpc('accept_invitation', { p_full_name: meta.signup_full_name || null });
        if (got.error) return viewSignupProblem(got.error);
        if (got.data) { ({ data: rows, error } = await sb.rpc('auth_requirements')); req = rows && rows[0]; }
      } finally { finishingSignup = false; }
    }
    // Invited to Tremcore Managed, but the login was already there or the page closed half way: pick the invitation up again.
    if (!error && !req) { try { const mj = await sb.rpc('join_managed_invite'); if (mj && mj.data === true) { ({ data: rows, error } = await sb.rpc('auth_requirements')); req = rows && rows[0]; } } catch (e) { /* no invitation */ } }
    if (!error && !req) { try { const lj = await sb.rpc('join_landlord_invite'); if (lj && lj.data === true) { ({ data: rows, error } = await sb.rpc('auth_requirements')); req = rows && rows[0]; } } catch (e) { /* no invitation */ } }
    if (error || !req) return viewNoAccount();
    contactLevel = Number(req.level) || 1;
    // A client may have their own prices (set by Tremcore); show them what they really pay.
    try { const mp = await sb.rpc('my_prices'); const v = mp && mp.data; if (v && Array.isArray(v.monthly) && Array.isArray(v.annual) && [...v.monthly, ...v.annual].every((n) => Number.isInteger(n) && n > 0)) { PRICE.monthly = v.monthly.slice(); PRICE.annual = v.annual.slice(); } } catch (e) { /* standard prices stay */ }
    // Money first: a new, unpaid account goes to the payment step before 2FA set-up (2FA comes right after the payment is confirmed).
    try { const ac = await sb.rpc('my_access'); if (ac && ac.data && ac.data[0] && ac.data[0].state === 'awaiting_payment') return viewHome(req, false); } catch (e) { /* the normal path below decides */ }
    const aal = (await sb.auth.mfa.getAuthenticatorAssuranceLevel()).data || {};
    const factors = (await sb.auth.mfa.listFactors()).data || {};
    const verified = factors.totp || [];
    // The switch in Hub > Settings: when 2FA is not being enforced, staff and head-office users are not asked for a code (a company that asked for 2FA still is).
    let enforced = true; try { const en = await sb.rpc('mfa_enforced'); if (en && en.data === false) enforced = false; } catch (e) { enforced = true; }
    if (verified.length && aal.currentLevel !== 'aal2' && (enforced || req.mfa_required)) return viewVerify(verified[0].id);
    if ((req.mfa_required && !verified.length) || wantEnroll) return viewEnroll(req.mfa_required);
    if (TCN().native) TCN().pushRegister(sb).catch(() => {});   // phone app: reminders also arrive as notifications
    return viewHome(req, verified.length > 0);
  }


  // ---------- start ----------
  async function start() {
    let cfg;
    try { cfg = await (await fetch(TCN().api('/config.json'), { cache: 'no-store' })).json(); } catch { cfg = {}; }
    if (!cfg.url || !cfg.anonKey || !window.supabase) {
      return show(h('div', { class: 'card' }, h('h1', {}, 'Not available'),
        h('p', { class: 'muted' }, 'The sign-in service is not configured yet. Please try again later.')));
    }
    try {   // standard prices from the hub; if anything is wrong the built-in ones stay
      const pr = await (await fetch(TCN().api('/api/prices'), { headers: { Accept: 'application/json' } })).json();
      const ok = (a, max) => Array.isArray(a) && a.length === 2 && a.every((n) => Number.isInteger(n) && n >= 100 && n <= max);
      if (ok(pr.monthly, 100000) && ok(pr.annual, 1000000)) { PRICE.monthly = pr.monthly.slice(); PRICE.annual = pr.annual.slice(); }
      catalog = { packages: Array.isArray(pr.packages) ? pr.packages.filter((x) => x && x.code && Array.isArray(x.monthly) && Array.isArray(x.annual)) : [], extras: Array.isArray(pr.extras) ? pr.extras.filter((x) => x && x.code && Number.isInteger(x.price_pence)) : [] };
    } catch (e) { /* keep the built-in prices */ }
    appLinks = { appStore: String(cfg.appStore || ''), playStore: String(cfg.playStore || '') };
    storeKeys = (cfg.rcIos || cfg.rcAndroid) ? { ios: String(cfg.rcIos || ''), android: String(cfg.rcAndroid || '') } : null;
    if (TCN().native && storeKeys) TCN().storeInit(storeKeys, null).catch(() => {});   // prices for the sign-up page; the person is attached after sign-in
    sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    // Never call Supabase directly inside this callback (it can deadlock); hand off to the next tick.
    sb.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') { recovering = true; setTimeout(route, 0); }
      else if (event === 'SIGNED_OUT' && !suppressSignedOut) { setTimeout(viewLogin, 0); }
    });
    // The website's Login button always shows the login page: if someone is still signed in on this device, they are signed out first.
    if (new URLSearchParams(location.search).has('login')) {
      history.replaceState(null, '', '/app/');
      suppressSignedOut = true;
      try { await sb.auth.signOut(); } catch (e) { /* ignore */ } finally { suppressSignedOut = false; }
    }
    await route();
  }

  // Installed on a phone, there is no browser refresh button, so the app offers its own: clear the saved copy of the app and reload.
  async function refreshApp() {
    try { if ('caches' in window) { const ks = await caches.keys(); await Promise.all(ks.map((k) => caches.delete(k))); } } catch (e) { /* carry on */ }
    try { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map((x) => x.update())); } catch (e) { /* carry on */ }
    location.reload();
  }
  window.TCRefresh = refreshApp;

  // Pull down from the top of the page to refresh: an installed phone app has no refresh button of its own. Touch screens only.
  (function pullToRefresh() {
    if (!('ontouchstart' in window) && !(navigator.maxTouchPoints > 0)) return;
    let startY = null, dist = 0, busyNow = false, bar = null;
    const THRESH = 80;
    const make = () => { if (!bar) { bar = h('div', { class: 'pullind', id: 'pull-ind', role: 'status', 'aria-live': 'polite' }, 'Pull to refresh'); document.body.append(bar); } return bar; };
    const reset = () => { if (bar) { bar.classList.remove('show'); bar.style.transform = ''; } startY = null; dist = 0; };
    const blocked = (el) => { for (let n = el; n && n !== document.body; n = n.parentElement) { if (/^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName) || (n.scrollTop > 0 && /(auto|scroll)/.test(getComputedStyle(n).overflowY))) return true; } return false; };
    document.addEventListener('touchstart', (e) => { startY = (!busyNow && window.scrollY <= 0 && e.touches.length === 1 && !blocked(e.target)) ? e.touches[0].clientY : null; dist = 0; }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (startY === null) return;
      dist = e.touches[0].clientY - startY;
      if (dist <= 10 || window.scrollY > 0) { if (dist <= 0) reset(); return; }
      const b = make(); b.classList.add('show'); b.textContent = dist >= THRESH ? 'Release to refresh' : 'Pull to refresh';
      b.style.transform = 'translate(-50%,' + (Math.min(dist, 140) - 52) + 'px)';
    }, { passive: true });
    document.addEventListener('touchend', () => {
      if (startY !== null && dist >= THRESH && !busyNow) { busyNow = true; make().classList.add('show'); bar.textContent = 'Refreshing…'; bar.style.transform = 'translate(-50%,16px)'; refreshApp(); return; }
      reset();
    }, { passive: true });
    document.addEventListener('touchcancel', reset, { passive: true });
  })();

  // "Update now": when a new version of the site has been deployed, a bar appears so people choose when to refresh (nothing reloads under them).
  (function watchForUpdates() {
    if (TCN().native) return;   // the phone app carries its own copy of the code; a website deploy does not change it
    let loaded = null, shown = false;
    const check = async () => {
      try {
        const r = await fetch(TCN().api('/api/version'), { cache: 'no-store' }); if (!r.ok) return;
        const v = (await r.json()).v; if (!v) return;
        if (loaded === null) { loaded = v; return; }
        if (v !== loaded && !shown) {
          shown = true;
          const go = h('button', { type: 'button', class: 'btn small', id: 'update-now', onclick: async () => {
            go.disabled = true; go.textContent = 'Updating…';
            await refreshApp();
          } }, 'Update now');
          document.body.append(h('div', { class: 'updatebar', role: 'status', id: 'update-bar' }, h('span', {}, 'A new version is ready.'), go));
        }
      } catch (e) { /* offline: try again later */ }
    };
    check();
    setInterval(check, 180000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  })();

  if ('serviceWorker' in navigator && !TCN().native) navigator.serviceWorker.register('/app/sw.js').catch(() => {});
  start();
})();
