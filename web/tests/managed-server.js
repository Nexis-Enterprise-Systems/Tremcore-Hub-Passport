'use strict';
// Tremcore Managed on the server: the invitation, the sign-up payment, Direct Debits, and price changes. Everything outside is pretend; no browser needed.
const SVC = 'SERVICE-KEY', TOK = 'ab'.repeat(32), CID = '10000000-0000-4000-8000-000000000001', P1 = '20000000-0000-4000-8000-000000000001', P2 = '20000000-0000-4000-8000-000000000002';
Object.assign(process.env, { SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'anon', SUPABASE_SERVICE_ROLE_KEY: SVC, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: 'whsec_x', EMAIL_API_KEY: 'mail', EMAIL_FROM: 'Tremcore <info@tremcore.co.uk>' });
const crypto = require('crypto'), real = global.fetch; let n = 0, bad = 0; const check = (t, ok) => { n++; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + t); };
const S = { co: { id: CID, name: 'The Test Inn', level: 2, subscription: 'trial', contact_name: 'Ann Owner', contact_email: 'ann@inn.t', source: 'managed_setup' }, setup: { company_id: CID, token: TOK, done: ['customer', 'pricing', 'floor', 'core', 'app'], invited_at: null, invited_to: null },
  props: [{ id: P1, name: 'Inn', address: '1 High St', postcode: 'ME1 1AA', managed: true, managed_pence: 4999, passport_pence: 1499 }, { id: P2, name: 'Annexe', address: '2 High St', postcode: 'ME1 1AA', managed: false, managed_pence: 0, passport_pence: 799 }], staff: true, accept: null, info: null, price: null, free: true, mailOk: true, stripeOk: true, lines: 1, plan: null };
let calls = []; const J = (x, s) => Promise.resolve(new Response(JSON.stringify(x), { status: s || 200 }));
global.fetch = (u, o) => { u = String(u); o = o || {}; if (u.startsWith('http://127.0.0.1')) return real(u, o);
  const body = o.body ? (/json/.test(JSON.stringify(o.headers || {})) ? JSON.parse(o.body) : new URLSearchParams(o.body)) : null, auth = (o.headers || {}).Authorization; calls.push({ u, m: o.method || 'GET', body, auth });
  if (u.includes('api.resend.com')) return J({ id: 'm' }, S.mailOk ? 200 : 500);
  if (u.includes('api.stripe.com')) { if (u.endsWith('/checkout/sessions')) return S.stripeOk ? J({ url: 'https://pay.stripe/x' }) : J({ error: { message: 'no' } }, 402); if ((o.method || 'GET') === 'GET') return J({ items: { data: Array.from({ length: S.lines }, (_, i) => ({ id: 'si_' + i, quantity: 3, price: { unit_amount: 999, recurring: { interval: 'month' }, product: { id: 'prod_' + i, name: 'x' } } })) } }); return S.stripeOk ? J({}) : J({ error: { message: 'no' } }, 402); }
  const fn = (/rpc\/(\w+)/.exec(u) || [])[1];
  if (fn === 'is_tremcore') return J(S.staff);
  if (fn === 'managed_invite_info') return J(body.p_token === TOK ? S.info : null);
  if (fn === 'managed_accept') return S.accept ? J({ message: S.accept }, 400) : J(S.info);
  if (fn === 'managed_open_free') return J(S.free); if (fn === 'managed_pending' || fn === 'undo_managed_prices') return J(null); if (fn === 'apply_stripe_event') return J('applied');
  if (fn === 'set_managed_prices') return typeof S.price === 'string' ? J({ message: S.price }, 400) : J(S.price);
  if (fn === 'billing_info') return J([{ company_id: CID, sites: 2, billing_interval: 'monthly', email: 'ann@inn.t', subscription: 'trial' }]); if (fn === 'my_offer') return J([]); if (fn === 'billing_plan') return J(S.plan);
  if (u.includes('/companies?')) return J([S.co]); if (u.includes('/managed_setups?')) { if (o.method === 'PATCH') { Object.assign(S.setup, body); return Promise.resolve(new Response(null, { status: 204 })); } return J([S.setup]); }
  if (u.includes('/properties?')) return J(S.props); if (u.includes('/floor_plans?')) return J([{ data: [{ published: {} }] }]); if (u.includes('/compliance_items?')) return J([{ is_core: true }, { is_core: false }]);
  return J([]); };
const server = require('../server.js');
(async () => {
  await new Promise((r) => (server.listening ? r() : server.listen(0, r))); const base = 'http://127.0.0.1:' + server.address().port; let ip = 0;
  const post = async (p, b, auth) => { calls = []; const r = await real(base + p, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Origin: base, 'X-Forwarded-For': '9.9.9.' + (++ip) }, auth ? { Authorization: 'Bearer ' + auth } : {}), body: JSON.stringify(b) }); return { s: r.status, j: await r.json() }; };
  const get = async (p) => { const r = await real(base + p, { headers: { 'X-Forwarded-For': '9.9.8.' + (++ip) } }); return { s: r.status, j: await r.json() }; };
  let r = await post('/api/send-managed', { company: CID, preview: true }, 'staff');
  check('invitation: the preview names both buildings, the price and the link', r.s === 200 && /Inn, 1 High St/.test(r.j.text) && /72\.97 a month/.test(r.j.text) && /1 core check\b/.test(r.j.text) && r.j.link.endsWith('/app/?managed=' + TOK));
  check('invitation: everything is read as the member of staff, never with the server key', calls.length > 4 && calls.every((c) => c.auth !== 'Bearer ' + SVC));
  check('invitation: nobody signed out can use it', (await post('/api/send-managed', { company: CID, preview: true })).s === 401);
  S.staff = false; check('invitation: a customer cannot use it', (await post('/api/send-managed', { company: CID, preview: true }, 'cust')).s === 403 && !calls.some((c) => c.u.includes('managed_setups'))); S.staff = true;
  const mail = { company: CID, to: 'Ann@Inn.t', subject: 'Hi', text: 'Hello Ann,\n\nKind regards,\nTremcore Ltd' };
  S.setup.done = ['customer']; r = await post('/api/send-managed', mail, 'staff'); check('invitation: not sent until boxes 1 to 5 are done', r.s === 409 && !calls.some((c) => c.u.includes('resend'))); S.setup.done = ['customer', 'pricing', 'floor', 'core', 'app'];
  r = await post('/api/send-managed', mail, 'staff'); const em = calls.find((c) => c.u.includes('resend'));
  check('invitation: sent with the gold button, and the address is remembered as their login', r.j.sent === true && em.body.to[0] === 'ann@inn.t' && em.body.html.includes('managed=' + TOK) && em.body.html.includes('Open my passport') && S.setup.invited_to === 'ann@inn.t' && !!S.setup.invited_at);
  S.setup.invited_at = null; S.setup.invited_to = null; S.mailOk = false; r = await post('/api/send-managed', mail, 'staff'); check('invitation: if the email fails it is not marked as sent', r.j.sent === false && S.setup.invited_at === null); S.mailOk = true;
  r = await post('/api/send-managed', { company: CID, preview: true, chase: true }, 'staff'); check('chaser: a short friendly message with their name, building and price, and nothing is sent', r.s === 200 && /still waiting/.test(r.j.subject) && /Inn/.test(r.j.text) && /72\.97/.test(r.j.text) && /button below/.test(r.j.text) && !calls.some((c) => c.u.includes('resend')));
  S.co.subscription = 'active'; check('invitation: not sent to someone who has signed up', (await post('/api/send-managed', mail, 'staff')).s === 409); S.co.subscription = 'trial';

  S.info = { company_id: CID, company: 'The Test Inn', contact: 'Ann Owner', email: 'ann@inn.t', total_pence: 7297, sent: true, pending: false, sites: [{ name: 'Inn', pence: 6498 }, { name: 'Annexe', pence: 799 }] };
  r = await get('/api/managed-invite?t=' + TOK); check('invitation page: shows the price, and gives away no internal number', r.s === 200 && r.j.total_pence === 7297 && r.j.sites.length === 2 && !JSON.stringify(r.j).includes(CID));
  check('invitation page: a wrong link has ended', (await get('/api/managed-invite?t=' + 'cd'.repeat(32))).s === 404 && (await get('/api/managed-invite?t=x')).s === 404);
  r = await post('/api/managed-accept', { token: TOK }); let st = calls.find((c) => c.u.endsWith('/checkout/sessions'));
  check('accepting: goes to Stripe for one monthly line of exactly 72.97, listing both buildings', r.j.url === 'https://pay.stripe/x' && st.body.get('line_items[0][price_data][unit_amount]') === '7297' && st.body.get('line_items[0][quantity]') === '1' && st.body.get('line_items[0][price_data][recurring][interval]') === 'month' && !st.body.has('line_items[1][quantity]') && /Inn £64\.98, Annexe £7\.99/.test(st.body.get('line_items[0][price_data][product_data][description]')) && st.body.get('client_reference_id') === CID && st.body.get('metadata[kind]') === 'managed_setup' && /welcome=1/.test(st.body.get('success_url')));
  S.accept = 'payment_pending'; r = await post('/api/managed-accept', { token: TOK }); check('accepting: cannot pay twice while a Direct Debit is on its way', r.s === 409 && !calls.some((c) => c.u.includes('stripe')));
  S.accept = 'email_in_use'; r = await post('/api/managed-accept', { token: TOK }); check('accepting: an email that belongs to another account is explained', r.s === 409 && /already has/.test(r.j.error)); S.accept = null;
  S.stripeOk = false; r = await post('/api/managed-accept', { token: TOK }); check('accepting: if Stripe is down they are told nothing was charged', r.s === 502 && /Nothing has been charged/.test(r.j.error)); S.stripeOk = true;
  r = await post('/api/managed-accept', { token: TOK, preview: true }); check('accepting: looking as staff joins nobody and charges nothing', /^\?setup=/.test(r.j.next) && !calls.some((c) => /managed_accept|stripe/.test(c.u)));
  S.info.total_pence = 0; r = await post('/api/managed-accept', { token: TOK }); check('accepting: nothing to pay opens with no payment page', r.j.free === true && /free=1/.test(r.j.url) && !calls.some((c) => c.u.includes('stripe')));

  S.plan = { managed: true, managed_total: 7297, pending: false }; r = await post('/api/checkout', {}, 'ann'); st = calls.find((c) => c.u.endsWith('/checkout/sessions')); check('pay later: signing in first charges the agreed price, not the website price', r.j.url && st.body.get('line_items[0][price_data][unit_amount]') === '7297' && /paid=1/.test(st.body.get('success_url')));
  S.plan.pending = true; r = await post('/api/checkout', {}, 'ann'); check('pay later: and not while a Direct Debit is on its way', r.s === 409 && !calls.some((c) => c.u.includes('stripe')));

  const hook = async (ev) => { calls = []; const b = JSON.stringify(ev), t = Math.floor(Date.now() / 1000); const x = await real(base + '/api/stripe-webhook', { method: 'POST', headers: { 'stripe-signature': 't=' + t + ',v1=' + crypto.createHmac('sha256', 'whsec_x').update(t + '.' + b).digest('hex') }, body: b }); return { s: x.status, j: await x.json() }; };
  const sess = (type, ps) => ({ id: 'evt_' + type + ps, type, data: { object: { client_reference_id: CID, customer: 'cus', subscription: 'sub', payment_status: ps, metadata: { company_id: CID, kind: 'managed_setup' } } } });
  await hook(sess('checkout.session.completed', 'unpaid')); let pd = calls.find((c) => c.u.includes('managed_pending')); check('Direct Debit: on its way is noted, and nothing opens yet', pd && pd.body.p_on === true && !calls.some((c) => c.u.includes('apply_stripe_event')));
  await hook(sess('checkout.session.async_payment_failed', 'unpaid')); pd = calls.find((c) => c.u.includes('managed_pending')); check('Direct Debit: if it bounces they can try again', pd && pd.body.p_on === false && !calls.some((c) => c.u.includes('apply_stripe_event')));
  const note = () => calls.filter((c) => c.u.includes('resend')).find((c) => c.body.to[0] === 'info@tremcore.co.uk');
  await hook(sess('checkout.session.completed', 'unpaid')); check('note to Tremcore: a Direct Debit has been set up', /^Direct Debit set up: The Test Inn/.test((note() || { body: {} }).body.subject)); await hook(sess('checkout.session.async_payment_failed', 'unpaid')); check('note to Tremcore: a Direct Debit did not go through', /did not go through/.test((note() || { body: {} }).body.subject));
  await hook(sess('checkout.session.async_payment_succeeded', 'paid')); check('note to Tremcore: a managed client has paid', /^Managed client paid: The Test Inn/.test((note() || { body: {} }).body.subject)); const wm = calls.find((c) => c.u.includes('resend')); check('Direct Debit: once it clears the account opens and they are emailed', calls.some((c) => c.u.includes('apply_stripe_event') && c.body.p_action === 'paid') && wm && /already in there/.test(wm.body.text));

  const sites = [{ id: P1, managed: true, managed_pence: 3999, passport_pence: 1499 }];
  S.price = { total: 6297, was: 7297, subscription: 'sub_M', previous: [{ id: P1 }], added: [] }; r = await post('/api/managed-price', { company: CID, sites }, 'admin'); st = calls.find((c) => c.u.includes('/subscriptions/') && c.m === 'POST');
  check('price change: Stripe is moved to the new total from the next payment, with no part-charge', r.j.ok && st.body.get('items[0][price_data][unit_amount]') === '6297' && st.body.get('items[0][quantity]') === '1' && st.body.get('proration_behavior') === 'none' && !calls.some((c) => c.u.includes('undo_')));
  S.stripeOk = false; r = await post('/api/managed-price', { company: CID, sites }, 'admin'); let un = calls.find((c) => c.u.includes('undo_managed_prices')); check('price change: if Stripe refuses, the database is put back and staff are told', r.s === 502 && un && un.body.p_was === 7297 && un.auth === 'Bearer ' + SVC); S.stripeOk = true;
  S.lines = 2; r = await post('/api/managed-price', { company: CID, sites }, 'admin'); check('price change: a subscription that does not look right is never touched', r.s === 502 && calls.some((c) => c.u.includes('undo_')) && !calls.some((c) => c.u.includes('/subscriptions/') && c.m === 'POST')); S.lines = 1;
  S.price = 'not_allowed'; r = await post('/api/managed-price', { company: CID, sites }, 'staff'); check('price change: only an administrator', r.s === 403 && !calls.some((c) => c.u.includes('stripe')));
  S.price = 'no_payment_method'; r = await post('/api/managed-price', { company: CID, sites }, 'admin'); check('price change: a client with no card or Direct Debit is explained', r.s === 409 && /no card/.test(r.j.error));
  console.log((n - bad) + '/' + n + ' managed server checks passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
