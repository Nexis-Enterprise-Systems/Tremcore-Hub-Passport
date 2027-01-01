'use strict';
// Landlord sub-hubs on the server: invitations, tenant sign-up, and the landlord's own payments. The database decides who may do what (migration 0056); this sends
// the emails and keeps the payment provider in step. k = helpers handed over by server.js.
const { landlordInvite, tenantInvite, tenantReleased } = require('./landlord-mail');
const ID = /^[0-9a-f-]{36}$/i, TOKEN = /^[0-9a-f]{64}$/, MAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SORRY = 'Sorry, that did not work. Please try again.', NOPAY = 'Sorry, we could not open the payment page. Nothing has been charged. Please try again.';
const WHY = { not_allowed: [403, 'You are not allowed to do that.'], invalid_details: [422, 'Please fill in the site name, address and postcode, and the tenant\u2019s name and email.'], choose_checks: [409, 'Choose the checks you want to see first, then add a site.'],
  already_added: [409, 'You have already invited that tenant to that site.'], too_many: [409, 'You have reached 500 sites. Please email info@tremcore.co.uk.'], invite_ended: [410, 'This invitation has ended. Please email info@tremcore.co.uk and we will help.'],
  no_login: [409, 'We could not create your login. Please try again.'], email_in_use: [409, 'That email already has a Tremcore account. Please use a different email, or email info@tremcore.co.uk and we will sort it out.'] };
module.exports = (k) => {
  const site = (req) => (req.headers['x-forwarded-proto'] || 'http').split(',')[0] + '://' + req.headers.host;
  const out = (res) => (status, obj) => k.send(res, status, JSON.stringify(obj), { 'Content-Type': k.JSON_TYPE, 'Cache-Control': 'no-store' });
  const svc = async (name, body) => { const r = await k.svcRpc(name, body); const j = await r.json().catch(() => null); if (!r.ok) { const e = new Error(String((j && j.message) || name + ' ' + r.status)); e.code = String((j && j.message) || ''); throw e; } return j; };
  const say = (o, e) => { const hit = WHY[e.code]; if (!hit) console.error('landlord error', e.message); return hit ? o(hit[0], { error: hit[1] }) : o(502, { error: SORRY }); };

  async function mail(req, to, m, link, label, title, why) {
    if (!k.EMAIL_API_KEY || !k.EMAIL_FROM) return false;
    const lines = m.text.split('\n');
    if (link) { let at = lines.findIndex((l) => /button below/i.test(l)); if (at < 0) { const e = lines.lastIndexOf('Kind regards,'); at = (e < 0 ? lines.length : e) - 1; } lines.splice(at + 1, 0, '', link); }
    const html = k.fromLines(lines, { link, label, title, subject: m.subject, siteUrl: site(req), why });
    const r = await fetch(k.EMAIL_API + '/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + k.EMAIL_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: k.EMAIL_FROM, reply_to: k.COMPANY.email, to: [to], subject: m.subject, text: lines.join('\n'), html }), signal: AbortSignal.timeout(10000) }).catch(() => ({ ok: false, status: 0 }));
    if (!r.ok) console.error('landlord email failed', r.status);
    return r.ok;
  }
  // Emails one tenant their private link. to: a different address if it was typed wrongly the first time.
  async function inviteTenant(req, landlord, id, to) {
    const t = await svc('landlord_link', { p_landlord: landlord, p_site: id, p_email: to }); if (!t) { const e = new Error('invite_ended'); e.code = 'invite_ended'; throw e; }
    const info = await svc('landlord_invite_info', { p_token: t });
    return mail(req, info.email, tenantInvite(info), site(req) + '/app/?landlord=' + t, 'Open my passport', 'An invitation from ' + info.landlord, 'You are receiving this email because your landlord, ' + info.landlord + ', uses Tremcore and invited you.');
  }
  const stripe = (path, body) => fetch(k.STRIPE_API + path, { method: body ? 'POST' : 'GET', headers: Object.assign({ Authorization: 'Basic ' + Buffer.from(k.STRIPE_SECRET_KEY + ':').toString('base64') }, body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}), body: body ? body.toString() : undefined, signal: AbortSignal.timeout(10000) });
  // How many sites their subscription covers, from the next payment on. It is one line at their fixed price.
  async function setSites(b, n) {
    const r = await stripe('/v1/subscriptions/' + encodeURIComponent(b.subscription)); if (!r.ok) throw new Error('stripe read ' + r.status);
    const items = ((await r.json()).items || {}).data || []; if (items.length !== 1 || items[0].price.unit_amount !== b.price) throw new Error('unexpected landlord subscription');
    if (items[0].quantity === n) return;
    const s = await stripe('/v1/subscriptions/' + encodeURIComponent(b.subscription), k.billing.landlordSitesParams({ itemId: items[0].id, sites: n })); if (!s.ok) throw new Error('stripe update ' + s.status);
  }
  async function checkout(req, b) {
    if (!k.STRIPE_SECRET_KEY) return [503, { error: 'Online payment is not switched on yet.' }];
    if (b.pending) return [200, { ok: true, waiting: true }];
    const r = await stripe('/v1/checkout/sessions', k.billing.landlordCheckoutParams({ companyId: b.company_id, landlordId: b.landlord, name: b.name, sites: b.with_drafts, pricePence: b.price, email: b.email, customer: b.customer, origin: site(req), methods: k.STRIPE_METHODS }));
    const j = await r.json().catch(() => ({})); if (!r.ok || !j.url) { console.error('landlord checkout failed', r.status, j.error && j.error.message); return [502, { error: NOPAY }]; }
    return [200, { ok: true, url: j.url }];
  }
  // Paid: open what was waiting, email those tenants, and make sure the payment covers every site. Safe to run twice.
  async function release(req, landlord) {
    const list = await svc('landlord_release', { p_landlord: landlord }); let sent = 0;
    for (const x of list) { try { const r = await fetch(k.SUPABASE_URL + '/rest/v1/landlord_sites?id=eq.' + x.id + '&select=tenant_email', { headers: k.svcHead(), signal: AbortSignal.timeout(8000) }); const row = (await r.json())[0]; if (row && await inviteTenant(req, landlord, x.id, row.tenant_email)) sent++; } catch (e) { console.error('landlord tenant email error', e.message); } }
    const b = await svc('landlord_billing', { p_landlord: landlord }); if (b && b.subscription) await setSites(b, b.paid).catch((e) => console.error('landlord sites sync', e.message));
    return { opened: list.length, sent };
  }

  async function handle(req, res) {
    const o = out(res);
    if (!k.originAllowed(req)) return o(403, { error: 'Not allowed.' });
    if (!k.SUPABASE_URL || !k.SUPABASE_ANON_KEY || !k.SUPABASE_SERVICE_ROLE_KEY) return o(503, { error: 'Not switched on yet.' });
    const m = /^Bearer (.+)$/.exec(req.headers.authorization || ''); if (!m) return o(401, { error: 'Please sign in again.' });
    let d; try { d = JSON.parse(await k.readBody(req, 12000)); } catch { return o(400, { error: 'Sorry, that could not be read.' }); }
    const mine = { apikey: k.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + m[1], 'Content-Type': 'application/json' };
    const rpc = async (name, body) => { const r = await fetch(k.SUPABASE_URL + '/rest/v1/rpc/' + name, { method: 'POST', headers: mine, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(8000) }); const j = await r.json().catch(() => null); if (!r.ok) { const e = new Error(name + ' ' + r.status + ' ' + String((j && j.message) || '').slice(0, 120)); e.code = r.status === 401 ? 'signin' : String((j && j.message) || ''); throw e; } return j; };
    const a = String((d && d.action) || ''), id = String((d && d.landlord) || ''), sid = String((d && d.site_id) || '');
    try {
      if (a === 'invite') {   // Tremcore staff invite the landlord
        if (!ID.test(id)) return o(422, { error: 'That landlord was not found.' });
        if ((await rpc('is_tremcore')) !== true) return o(403, { error: 'Only signed-in Tremcore staff can do that.' });
        const r = await fetch(k.SUPABASE_URL + '/rest/v1/landlords?id=eq.' + id + '&select=*', { headers: mine, signal: AbortSignal.timeout(8000) }), l = r.ok ? (await r.json())[0] : null;
        if (!l) return o(404, { error: 'That landlord was not found.' });
        if (l.joined_at) return o(409, { error: 'They have already joined, so there is nothing to send.' });
        if (d.preview) return o(200, Object.assign({ ok: true }, landlordInvite(l)));
        const to = k.clip(d.to, 200).toLowerCase(), subject = k.clip(d.subject, 150), text = String(d.text || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, 5000);
        if (!MAIL.test(to) || !subject || !text) return o(422, { error: 'The email needs an address, a subject and a message.' });
        if (k.limited(k.gate(req))) return o(429, { error: 'Too many emails in a short time. Please wait a few minutes.' });
        const t = await svc('landlord_link', { p_landlord: id, p_site: null, p_email: to }); if (!t) return o(409, { error: 'They have already joined, so there is nothing to send.' });
        const ok = await mail(req, to, { subject, text }, site(req) + '/app/?landlord=' + t, 'Open my landlord hub', 'Your landlord hub is ready', 'You are receiving this email because you agreed for Tremcore to set up a landlord hub for ' + l.name + '.');
        return o(200, { ok: true, sent: ok, note: ok ? undefined : 'The email could not be sent. Please check the address and try again.' });
      }
      if (k.limited(k.gate(req))) return o(429, { error: 'Too many tries in a short time. Please wait a few minutes.' });
      const me = await rpc('my_landlord'); if (!me || !me.id) return o(403, { error: 'You are not allowed to do that.' });
      if (a === 'add') {
        const x = await rpc('landlord_add_site', { p_landlord: me.id, p: d.site || {} });
        if (x.status === 'invited') { const ok = await inviteTenant(req, me.id, x.id, String(d.site.email || '')); return o(200, { ok: true, id: x.id, sent: ok }); }
        const b = await svc('landlord_billing', { p_landlord: me.id });
        if (!b.subscription) { const c = await checkout(req, b); return o(c[0], Object.assign({ id: x.id, saved: true }, c[1])); }
        const undo = () => rpc('landlord_drop_draft', { p_site: x.id }).catch((e) => console.error('landlord draft left behind', e.message));
        if (b.state !== 'active') { await undo(); return o(409, { error: 'Your last payment did not go through. Please put that right first, then add the site.' }); }
        try { await setSites(b, b.with_drafts); } catch (e) { console.error(e.message); await undo(); return o(502, { error: 'Sorry, we could not add this site to your payment, so it has not been added. Please try again.' }); }
        const r = await release(req, me.id); return o(200, { ok: true, id: x.id, sent: r.opened > 0 && r.sent === r.opened, open: r.opened === 0 });
      }
      if (a === 'pay') {
        const b = await svc('landlord_billing', { p_landlord: me.id }); if (b.with_drafts <= b.paid) return o(409, { error: 'There is nothing waiting to be paid for.' });
        if (b.subscription) { if (b.state !== 'active') return o(409, { error: 'Your last payment did not go through. Please put that right first.' }); await setSites(b, b.with_drafts); const r = await release(req, me.id); return o(200, { ok: true, sent: r.sent === r.opened }); }
        const c = await checkout(req, b); return o(c[0], c[1]);
      }
      if (a === 'resend') {
        const to = k.clip(d.to, 200).toLowerCase(); if (!ID.test(sid) || !MAIL.test(to)) return o(422, { error: 'Please check the email address.' });
        const r = await fetch(k.SUPABASE_URL + '/rest/v1/landlord_sites?id=eq.' + sid + '&select=id,landlord_id', { headers: mine, signal: AbortSignal.timeout(8000) }), row = r.ok ? (await r.json())[0] : null;   // read as the landlord: only their own sites come back
        if (!row || row.landlord_id !== me.id) return o(404, { error: 'That site was not found.' });
        return o(200, { ok: true, sent: await inviteTenant(req, me.id, sid, to) });
      }
      if (a === 'remove') {
        if (!ID.test(sid)) return o(422, { error: 'That site was not found.' });
        const r = await rpc('landlord_remove_site', { p_site: sid });
        const b = await svc('landlord_billing', { p_landlord: me.id });
        if (b && b.subscription && r.paid_by === 'landlord') await setSites(b, b.paid).catch((e) => { console.error('landlord sites sync', e.message); return k.tell(req, 'Check a landlord\u2019s payment: ' + me.name, 'A site was taken off but their payment could not be updated. In Stripe, their subscription should cover ' + b.paid + ' sites.', [], 'landlords'); });
        if (r.joined && r.paid_by === 'landlord' && r.managed_by === 'tenant' && r.email) await mail(req, r.email, tenantReleased(r), null, null, 'Your Tremcore passport', 'You are receiving this email because you have a Tremcore passport.');
        return o(200, { ok: true });
      }
      return o(400, { error: 'Sorry, that could not be read.' });
    } catch (e) { if (e.code === 'signin') return o(401, { error: 'Please sign in again.' }); return say(o, e); }
  }

  async function invite(req, res, q) {   // what the emailed button's page shows. Gives away no internal numbers.
    const o = out(res), t = String(q.get('t') || ''); if (!TOKEN.test(t)) return o(404, { error: WHY.invite_ended[1] });
    if (k.lookupLimited(k.gate(req))) return o(429, { error: 'Too many tries. Please wait a few minutes.' });
    try { const d = await svc('landlord_invite_info', { p_token: t }); if (!d) return o(404, { error: WHY.invite_ended[1] });
      return o(200, { kind: d.kind, landlord: d.landlord, contact: d.contact, email: d.email, price_pence: d.price_pence, site: d.site, address: d.address, postcode: d.postcode, paid_by: d.paid_by, checks: d.checks, started: !!d.company_id }); } catch (e) { return say(o, e); }
  }
  async function accept(req, res) {
    const o = out(res); if (!k.originAllowed(req)) return o(403, { error: 'Not allowed.' });
    if (k.payLimited(k.gate(req))) return o(429, { error: 'Too many attempts. Please wait a few minutes.' });
    let d; try { d = JSON.parse(await k.readBody(req, 2000)); } catch { return o(400, { error: 'Sorry, that could not be read.' }); }
    const t = String((d && d.token) || ''); if (!TOKEN.test(t)) return o(410, { error: WHY.invite_ended[1] });
    try {
      const i = await svc('landlord_accept', { p_token: t });
      if (i.kind === 'landlord') await k.tell(req, 'Landlord joined: ' + i.landlord, i.landlord + ' has opened their landlord hub.', [['Contact', i.contact], ['Email', i.email]], 'landlords');
      if (!i.pay) return o(200, { ok: true, url: site(req) + '/app/?welcome=1&free=1' });
      if (!k.STRIPE_SECRET_KEY) return o(503, { error: 'Online payment is not switched on yet.' });
      const r = await stripe('/v1/checkout/sessions', k.billing.checkoutParams({ prices: { monthly: [Math.max(i.price_pence, 100), Math.max(i.price_pence, 100)] }, companyId: i.company_id, sites: 1, interval: 'monthly', email: i.email, origin: site(req), methods: k.STRIPE_METHODS, welcome: true }));
      const j = await r.json().catch(() => ({})); if (!r.ok || !j.url) { console.error('tenant checkout failed', r.status, j.error && j.error.message); return o(502, { error: NOPAY }); }
      return o(200, { ok: true, url: j.url });
    } catch (e) { return say(o, e); }
  }
  // The payment provider's messages about a landlord's subscription. Returns a result when it has dealt with the message, otherwise nothing.
  const about = (ev) => { const x = ev && ev.data && ev.data.object; return x && x.metadata && x.metadata.kind === 'landlord' && x.metadata.landlord_id ? { company: x.client_reference_id || x.metadata.company_id, landlord: x.metadata.landlord_id, unpaid: x.payment_status === 'unpaid', type: ev.type } : null; };
  async function pending(ev) {
    const a = about(ev); if (!a) return null;
    const on = a.type === 'checkout.session.completed' && a.unpaid ? true : a.type === 'checkout.session.async_payment_failed' ? false : null; if (on === null) return null;
    await svc('landlord_pending', { p_company: a.company, p_on: on }); return on ? 'pending' : 'not_paid';
  }
  async function paid(ev, req) { const a = about(ev); if (a && /^checkout\.session\.(completed|async_payment_succeeded)$/.test(a.type)) await release(req, a.landlord); }
  return { handle, invite, accept, pending, paid };
};
