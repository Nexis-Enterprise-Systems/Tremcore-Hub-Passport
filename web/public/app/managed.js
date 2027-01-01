// Tremcore Managed (hub): three tabs. New client = six gold bars worked through on site with the owner; Clients = each managed client's core doughnut and
// name, opening their core checks only; Financial = income and projections. The customer's app shown in here is the real app (app.js ?setup=<company>), not a copy.
(function () {
  'use strict';
  const TCN = () => window.TCNative;
  let K = null, live = () => true, floorOpen = null, openBar = 0;
  const TOP = [['', 'New client'], ['clients', 'Clients'], ['money', 'Financial']];
  const STEPS = ['customer', 'pricing', 'floor', 'core', 'app', 'invite'];
  const waited = (s) => Math.floor((Date.now() - new Date(s.invited_at)) / 864e5), stale = (s) => !!s.invited_at && !s.payment_pending_at && waited(s) >= 3;   // invited 3 days ago or more, and nothing yet
  const DRAFT = 'tc_managed_draft';
  let ready = false, fresh = false;   // true while "Start a new one" is taking them to an empty box 1
  const h = (...a) => K.h(...a), q = (p) => K.q(p), sb = () => K.ctx().sb;
  const gbp = (p) => '\u00a3' + (p / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const toP = (v) => { const s = String(v).replace(/[\u00a3,\s]/g, ''); if (!/^\d+(\.\d{1,2})?$/.test(s)) return null; const n = Math.round(parseFloat(s) * 100); return n <= 1000000 ? n : null; };
  const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const sitePence = (p) => (p.managed === false ? 0 : p.managed_pence || 0) + (p.passport_pence || 0);
  const total = (props) => props.reduce((t, p) => t + sitePence(p), 0);
  const input = (id, v, extra) => K.text(v == null ? '' : v, Object.assign({ id, autocomplete: 'off' }, extra));
  const tick = () => { const el = Object.assign(document.createElement('span'), { className: 'gtick' }); el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Complete'); el.innerHTML = '<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M5 12.6l4.6 4.6L19 7.4" fill="none" stroke="#fff" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'; return el; };

  function shell(on, ...body) {
    K.chrome('managed', h('h1', {}, 'Tremcore Managed'),
      h('nav', { class: 'mtabs3', 'aria-label': 'Tremcore Managed' }, TOP.map(([k, l]) => h('a', { href: '#/managed' + (k ? '/' + k : ''), 'data-mt': k || 'new', class: on === k ? 'on' : null, 'aria-current': on === k ? 'page' : null }, l))), ...body);
  }

  async function page(kit, parts, stillLive) {
    K = kit; live = stillLive; closeFloor();
    if (!ready) {   // needs database update 0055
      const r = await sb().from('managed_setups').select('company_id').limit(1); if (!live()) return null;
      if (r.error && (/PGRST205|42P01/.test(r.error.code || '') || /managed_setups/.test(r.error.message || ''))) return shell('', h('div', { class: 'card', id: 'm-wait' }, h('h2', {}, 'Nearly ready'), h('p', {}, 'This page is waiting for one database update (0055). It switches on by itself as soon as that has been run.')));
      ready = !r.error;
    }
    const [, a, b] = parts;
    if (a === 'clients' && b) return pageCore(b);
    if (a === 'clients') return pageClients();
    if (a === 'money') return pageMoney();
    return pageSetup(a === 'setup' ? b : null);
  }

  // Ask our own server to do something (prices that must match the payment provider, and the invitation).
  async function api(path, body) {
    const { data } = await sb().auth.getSession();
    const r = await fetch(TCN().api(path), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ((data && data.session && data.session.access_token) || '') }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'that did not work'); return j;
  }
  // Certificates are files, kept apart from the database: clear them out before the client or building they belong to goes.
  async function dropFiles(ids) {
    if (!ids.length) return; const docs = await q(sb().from('documents').select('storage_path,property_id').in('property_id', ids));
    for (let i = 0; i < docs.length; i += 100) await q(sb().storage.from('documents').remove(docs.slice(i, i + 100).map((d) => d.storage_path)));
  }
  // Started by mistake, or they changed their mind: a client who has not signed up can be deleted. The database refuses it once they have.
  function delButton(c, s) {
    const spot = h('div', { class: 'delspot' }), out = h('div', {});
    const rest = () => spot.replaceChildren(h('button', { type: 'button', class: 'dellink', 'data-del': c.id, 'aria-label': 'Delete ' + c.name, onclick: ask }, 'Delete'));
    function ask() {
      const yes = h('button', { type: 'button', class: 'btn danger small', 'data-del-yes': c.id, onclick: () => K.busy(yes, async () => {
        try { await dropFiles((await q(sb().from('properties').select('id').eq('company_id', c.id))).map((p) => p.id)); await q(sb().rpc('delete_managed_setup', { p_company: c.id })); } catch (e) { K.note(out, 'err', 'Not deleted: ' + e.message); return; }
        openBar = 0; K.queueCounts(true);
        if (location.hash === '#/managed') await pageSetup(null); else location.hash = '#/managed';
      }) }, 'Yes, delete');
      spot.replaceChildren(h('div', { class: 'delask', role: 'group', 'aria-label': 'Delete ' + c.name }, h('strong', {}, 'Delete ' + c.name + '?'),
        h('p', {}, 'Their details, buildings, prices, floor plans and anything added to their app all go.' + (s && s.invited_at ? ' The link in the invitation you sent them stops working.' : '') + ' This cannot be undone.'),
        h('div', { class: 'actions' }, yes, h('button', { type: 'button', class: 'btn ghost small', onclick: () => { rest(); spot.firstChild.focus(); } }, 'Keep')), out));
      yes.focus();
    }
    rest(); return spot;
  }

  // ───────────── Tab 1: new client ─────────────
  async function pageSetup(cid) {
    shell('', K.loading());
    const [setups, companies, prices] = await Promise.all([q(sb().from('managed_setups').select('*')), q(sb().from('companies').select('*').in('level', [2, 3])), q(sb().rpc('public_prices')).catch(() => null)]);
    if (!live()) return;
    const std = { managed: 4999, first: (prices && prices.monthly && prices.monthly[0]) || 1499, extra: (prices && prices.monthly && prices.monthly[1]) || 799 };
    const co = cid ? companies.find((c) => c.id === cid) : null;
    if (cid && !co) return shell('', h('div', { class: 'msg err' }, 'That client could not be found.'));
    let setup = co ? setups.find((s) => s.company_id === cid) || { company_id: cid, done: ['customer', 'pricing', 'core', 'app', 'invite'], missing: true } : null;
    let props = co ? await q(sb().from('properties').select('*').eq('company_id', cid).order('created_at')) : [];
    let plans = co && props.length ? await q(sb().from('floor_plans').select('property_id,data,public_key').in('property_id', props.map((p) => p.id))) : [];
    let picked = co && props.length ? (await q(sb().from('compliance_items').select('property_id,is_core').in('property_id', props.map((p) => p.id)))).filter((i) => i.is_core !== false).length : 0;
    if (!live()) return;
    const paying = co && co.subscription !== 'trial' && co.subscription !== 'cancelled';
    const isDone = (k) => !!(setup && (setup.done || []).includes(k));
    const S = { picked, co, setup, props, plans, std, paying, isDone };
    // Set-ups not finished yet, and invitations not taken up yet
    const waiting = cid ? [] : setups.map((s) => ({ s, c: companies.find((c) => c.id === s.company_id) })).filter((x) => x.c && x.c.subscription === 'trial');
    const carry = waiting.length ? h('section', { class: 'carry', id: 'm-carry' }, h('h2', {}, 'Carry on with'),
      ...waiting.map(({ s, c }) => h('div', { class: 'carrybox', 'data-row': c.id }, h('a', { class: 'carryrow', href: '#/managed/setup/' + c.id, 'data-carry': c.id }, h('strong', {}, c.name), h('span', { class: 'muted' }, s.invited_at ? (s.payment_pending_at ? 'Direct Debit on its way, set up ' + day(s.payment_pending_at) : stale(s) ? 'Invited ' + waited(s) + ' days ago and not signed up yet. Open to send a chaser' : 'Invitation sent ' + day(s.invited_at) + ', waiting for them to sign up') : (s.done || []).length + ' of ' + STEPS.length + ' done'), h('i', { class: 'garrow' })), delButton(c, s)))) : null;
    const holder = h('div', { class: 'gbars', id: 'gbars' });
    const who = co ? h('div', { class: 'settingup', id: 'm-who' }, h('span', { class: 'muted small' }, paying ? 'Edit set-up' : 'Setting up'), h('strong', {}, co.name), h('span', { class: 'muted small' }, paying ? 'Changes are saved when you press Segment complete.' : 'Saved. You can stop and come back any time.'),
      paying ? h('a', { class: 'btn ghost small', href: '#/managed/clients/' + co.id }, 'Back to core') : h('a', { class: 'btn ghost small', id: 'm-new', href: '#/managed', onclick: () => { try { localStorage.removeItem(DRAFT); } catch (e) { /* ignore */ } openBar = { key: 'customer', cid: null }; fresh = true; } }, 'Start a new one'), co.subscription === 'trial' ? delButton(co, setup) : null) : null;
    const DEF = [
      ['customer', 'Set up customer', () => (co ? [co.name, props[0] && props[0].address].filter(Boolean).join(', ') : 'Details, buildings and contacts'), boxCustomer],
      ['pricing', 'Pricing', () => (isDone('pricing') ? gbp(total(props)) + ' a month' : 'Starts at ' + gbp(std.managed + std.first) + ' a month'), boxPricing],
      ['floor', 'Add floor plan', () => { const n = S.plans.filter((p) => published(p).length).length; return n ? (props.length > 1 ? n + ' of ' + props.length + ' buildings drawn' : 'Drawn and locked') : 'Shows locked in their app'; }, boxFloor],
      ['core', 'Select core', () => (isDone('core') ? S.picked + (S.picked === 1 ? ' check chosen' : ' checks chosen') + (props.length > 1 ? ' across ' + props.length + ' buildings' : '') : 'The checks that go in their app'), boxCore],
      ['app', 'App creation', () => (isDone('app') ? 'Set up and ready' : 'Add everything to their real app'), boxApp],
      ['invite', 'Email invitation', () => (setup && setup.invited_at ? 'Sent ' + day(setup.invited_at) : 'Opens when boxes 1 to 5 are done'), boxInvite]];
    if (cid && openBar && openBar.cid !== cid) openBar = 0;
    if (cid && !openBar && !paying && setup && stale(setup)) openBar = { key: 'invite', cid };   // straight to the chaser
    const draw = (scrollTo) => {
      holder.replaceChildren(...DEF.map(([k, title, sub, build], i) => {
        const open = openBar && openBar.key === k && openBar.cid === (cid || null), done = isDone(k), bid = 'gb-' + k;
        const body = open ? h('div', { class: 'gbody', id: bid + '-body' }) : null;
        const head = h('button', { type: 'button', class: 'gbar', id: bid, 'aria-expanded': String(!!open), 'aria-controls': bid + '-body', onclick: () => {
          if (open) { openBar = 0; return draw(k); }
          openBar = { key: k, cid: cid || null }; draw(k);
        } }, h('b', { class: 'gno' }, String(i + 1)), h('span', { class: 'gtxt' }, h('strong', {}, title), h('small', {}, sub())), done ? tick() : null, h('i', { class: 'garrow' + (open ? ' up' : '') }));
        const wrap = h('section', { class: 'gsec' + (open ? ' open' : '') + (done ? ' done' : ''), 'data-step': k }, head, body);
        if (open) {
          const need = k === 'customer' ? null : !co ? 'Fill in box 1 first. Everything else is saved under that client.' : k === 'invite' && !paying && !setup.missing && ['customer', 'pricing', 'floor', 'core', 'app'].some((x) => !isDone(x)) ? 'Finish boxes 1 to 5 first, so nothing is missing when they open it.' : null;
          if (need) body.append(h('p', { class: 'gneed' }, need)); else build(body, Object.assign(S, { props, plans, setup, complete }));
        }
        return wrap;
      }));
      if (scrollTo) { const el = document.getElementById('gb-' + scrollTo); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    };
    // Segment complete: save the tick, close the box, show the green tick.
    async function complete(k, extra) {
      const done = STEPS.filter((x) => x === k || isDone(x)), row = Object.assign({ done, updated_at: new Date().toISOString() }, extra || {});
      if (setup.missing) { await q(sb().from('managed_setups').insert(Object.assign({ company_id: co.id }, row))); delete setup.missing; } else await q(sb().from('managed_setups').update(row).eq('company_id', co.id));
      Object.assign(setup, row);
      props = S.props; plans = S.plans; openBar = 0; draw(k); K.queueCounts(true);
      const t = document.querySelector('[data-step=' + k + '] .gtick'); if (t) t.classList.add('pop');
    }
    S.draw = draw;
    shell('', carry, who, holder); draw();
    if (fresh && !cid) { const b = document.getElementById('gb-customer'), n = document.getElementById('m-name'); if (n) n.focus({ preventScroll: true }); if (b) b.scrollIntoView({ block: 'center' }); }   // Start a new one: straight to an empty box 1
    fresh = false;
  }

  const put = (el, ...kids) => el.append(...kids.flat(2).filter((k) => k != null && k !== false));
  const doneBtn = (id, fn, label) => { const b = h('button', { type: 'button', class: 'btn gdone', id, onclick: () => K.busy(b, fn) }, label || 'Segment complete'); return b; };
  const F = () => window.TCFormat;

  // Box 1: the customer and their buildings
  function boxCustomer(el, S) {
    const { co, std } = S, out = h('div', { id: 'm1-out' });
    let draft = {}; if (!co) { try { draft = JSON.parse(localStorage.getItem(DRAFT) || '{}') || {}; } catch (e) { draft = {}; } }
    const val = (k, v) => (co ? v : draft[k]) || '';
    const f = { name: input('m-name', val('name', co && co.name), { maxlength: '160' }), contact: input('m-contact', val('contact', co && co.contact_name), { maxlength: '120' }),
      phone: input('m-phone', val('phone', co && co.contact_phone), { type: 'tel', maxlength: '40' }), email: input('m-email', val('email', co && co.contact_email), { type: 'email', inputmode: 'email', maxlength: '200' }) };
    const notes = h('textarea', { id: 'm-notes', rows: '3', maxlength: '2000', placeholder: 'Access, keys, best time to call' }); notes.value = val('notes', co && co.notes);
    const list = h('div', { id: 'm-buildings' }), rows = [], gone = [], unsold = !co || co.subscription === 'trial';
    const addRow = (p) => {
      const n = rows.length, r = { id: p && p.id, was: p || null, name: input('m-b' + n + '-name', p && p.name, { maxlength: '120' }), addr: input('m-b' + n + '-addr', p && p.address, { maxlength: '300' }), pc: input('m-b' + n + '-pc', p && p.postcode, { maxlength: '12' }),
        managed: h('input', { type: 'checkbox', id: 'm-b' + n + '-managed', checked: !p || p.managed !== false ? true : null }) };
      rows.push(r);
      const box = h('div', { class: 'bld', 'data-building': String(n) }, h('div', { class: 'titlerow' }, h('h3', {}, n ? 'Building ' + (n + 1) : 'Building'),
        n && (!r.id || unsold) ? h('button', { type: 'button', class: 'linkbtn', 'data-remove': String(n), onclick: () => { rows.splice(rows.indexOf(r), 1); box.remove(); keep(); if (r.id) { gone.push(r.id); K.note(out, 'warn', 'Press Segment complete to remove that building for good.'); } } }, 'Remove this building') : null),
        K.field('m-b' + n + '-name', 'Building name', r.name), h('div', { class: 'grid2' }, K.field('m-b' + n + '-addr', 'Building address', r.addr), K.field('m-b' + n + '-pc', 'Postcode', r.pc)),
        n ? h('label', { class: 'tick' }, r.managed, h('span', {}, 'Managed by Tremcore')) : null);
      list.append(box); return r;
    };
    (co ? S.props : draft.buildings && draft.buildings.length ? draft.buildings : [null]).forEach((p) => addRow(p));
    // Before the client is saved, what has been typed is kept on this device, so a dropped signal or a closed page loses nothing.
    function keep() { if (co) return; try { localStorage.setItem(DRAFT, JSON.stringify({ name: f.name.value, contact: f.contact.value, phone: f.phone.value, email: f.email.value, notes: notes.value, buildings: rows.map((r) => ({ name: r.name.value, address: r.addr.value, postcode: r.pc.value, managed: r.managed.checked })) })); } catch (e) { /* the page still works */ } }
    el.addEventListener('input', keep);
    const done = doneBtn('m1-done', async () => {
      const name = F().cap(f.name.value.trim()), contact = K.titleCase(f.contact.value.trim()), email = f.email.value.trim().toLowerCase(), ph = F().phone(f.phone.value);
      const bad = (id, msg) => { K.note(out, 'err', msg); const x = document.getElementById(id); if (x) x.focus(); return null; };
      if (!name) return bad('m-name', 'Enter the business name.');
      if (!contact) return bad('m-contact', 'Enter the name of the owner or main contact.');
      if (!ph.ok) return bad('m-phone', F().PHONE_HELP);
      if (!K.EMAIL.test(email)) return bad('m-email', 'Enter their email address. The invitation is sent to it.');
      const clean = [];
      for (const [i, r] of rows.entries()) {
        const pc = F().postcode(r.pc.value);
        if (!r.name.value.trim()) return bad(r.name.id, 'Enter a name for building ' + (i + 1) + '.');
        if (!r.addr.value.trim()) return bad(r.addr.id, 'Enter the address of ' + r.name.value.trim() + '.');
        if (!r.pc.value.trim() || !pc.ok) return bad(r.pc.id, F().POSTCODE_HELP);
        clean.push({ r, row: { name: F().cap(r.name.value.trim()), address: F().cap(r.addr.value.trim()), postcode: pc.value, managed: i === 0 || r.managed.checked } });
      }
      try {
        const coRow = { name, contact_name: contact, contact_phone: ph.value, contact_email: email, address: clean[0].row.address, postcode: clean[0].row.postcode, notes: notes.value.trim() };
        let id = co && co.id;
        if (!co) {
          const same = await q(sb().from('companies').select('id,name').eq('contact_email', email));
          if (same.length) return bad('m-email', same[0].name + ' already uses that email address. Use another one, or open them from the Clients page.');
          const made = await q(sb().from('companies').insert(Object.assign({ level: 2, subscription: 'trial', source: 'managed_setup', billing_interval: 'monthly', monthly_value_pence: 0, require_mfa: false, has_passport: true, setup_completed_at: new Date().toISOString() }, coRow)).select());
          id = made[0].id;
          await q(sb().from('managed_setups').insert({ company_id: id, done: ['customer'], created_at: new Date().toISOString() }));
          const ex = await q(sb().from('extras').select('code').in('code', ['toolbox_talks', 'staff_signin']));
          await q(sb().from('company_extras').insert(ex.map((e) => ({ company_id: id, extra_code: e.code, status: 'active', price_pence: 0, quantity: clean.length, billing_interval: 'month', source: 'tremcore' }))));
        } else { await q(sb().from('companies').update(coRow).eq('id', id)); Object.assign(co, coRow); }
        for (const x of gone.splice(0)) { await dropFiles([x]); await q(sb().rpc('delete_managed_building', { p_property: x })); }
        let added = false;
        if (S.paying) {   // they already pay, so a new building, or one switched to or from managed, goes through our server: their payment changes with it
          const price = (c) => { const w = c.r.was, same = w && (w.managed !== false) === c.row.managed; return { managed: c.row.managed, managed_pence: !c.row.managed ? 0 : same && w.managed_pence != null ? w.managed_pence : std.managed, passport_pence: w && w.passport_pence != null ? w.passport_pence : w && S.props[0] && S.props[0].id === w.id ? std.first : std.extra }; };
          if (clean.some((c) => !c.r.id || (c.r.was.managed !== false) !== c.row.managed)) { await api('/api/managed-price', { company: id, sites: clean.map((c) => Object.assign(c.r.id ? { id: c.r.id } : { name: c.row.name, address: c.row.address, postcode: c.row.postcode }, price(c))) }); added = clean.some((c) => !c.r.id); }
          for (const c of clean) if (c.r.id) { const row = Object.assign({}, c.row); delete row.managed; await q(sb().from('properties').update(row).eq('id', c.r.id)); }
          clean.length = 0;
        }
        for (const [i, c] of clean.entries()) {
          if (c.r.id) {   // an existing building: its price only changes when managed is switched on or off
            const was = c.r.was; if ((was.managed !== false) !== c.row.managed) c.row.managed_pence = c.row.managed ? std.managed : 0;
            await q(sb().from('properties').update(c.row).eq('id', c.r.id)); continue;
          }
          added = true; await q(sb().from('properties').insert(Object.assign({ company_id: id, managed_pence: c.row.managed ? std.managed : 0, passport_pence: i === 0 ? std.first : std.extra }, c.row)));
        }
        if (!co) { try { localStorage.removeItem(DRAFT); } catch (e) { /* ignore */ } openBar = 0; K.queueCounts(true); location.hash = '#/managed/setup/' + id; return null; }
        S.props = await q(sb().from('properties').select('*').eq('company_id', id).order('created_at'));
        const w = document.querySelector('#m-who strong'); if (w) w.textContent = name;
        if (added) S.setup.done = (S.setup.done || []).filter((k) => k !== 'floor' && k !== 'core');   // the new building still needs its plan and its checks
        await S.complete('customer');
      } catch (err) { K.note(out, 'err', 'Not saved: ' + err.message + '. What you typed is still here.'); }
      return null;
    });
    el.append(K.field('m-name', 'Business name', f.name), h('div', { class: 'grid2' }, K.field('m-contact', 'Owner or main contact', f.contact), K.field('m-phone', 'Phone', f.phone)), K.field('m-email', 'Email', f.email),
      list, h('button', { type: 'button', class: 'btn ghost small', id: 'm-add-building', onclick: () => { addRow(null); keep(); rows[rows.length - 1].name.focus(); } }, 'Add another building'),
      K.field('m-notes', 'Notes (only Tremcore sees these)', notes), h('div', { class: 'gfoot' }, done, co ? null : h('button', { type: 'button', class: 'linkbtn', id: 'm-clear', onclick: () => { try { localStorage.removeItem(DRAFT); } catch (e) { /* ignore */ } S.draw('customer'); } }, 'Clear what I have typed')), out);
  }

  // Box 2: what they pay, building by building
  function boxPricing(el, S) {
    const { std } = S, out = h('div', { id: 'm2-out' }), sum = h('strong', { id: 'm-total' }), free = h('p', { class: 'hint', id: 'm-free' });
    const many = S.props.length > 1;
    const rows = S.props.map((p, i) => ({ p, m: p.managed === false ? null : input('m-p' + i + '-managed', ((p.managed_pence == null ? std.managed : p.managed_pence) / 100).toFixed(2), { inputmode: 'decimal' }),
      s: input('m-p' + i + '-passport', ((p.passport_pence == null ? (i ? std.extra : std.first) : p.passport_pence) / 100).toFixed(2), { inputmode: 'decimal' }) }));
    const read = () => rows.map((r) => [r.m ? toP(r.m.value) : 0, toP(r.s.value)]);
    const show = () => { const v = read(), bad = v.some((x) => x[0] == null || x[1] == null), t = bad ? 0 : v.reduce((a, x) => a + x[0] + x[1], 0); sum.textContent = bad ? 'Check the prices' : gbp(t) + ' a month'; free.textContent = !bad && t === 0 ? 'Nothing to pay, so they will not be asked for a card.' : 'They choose card or Direct Debit when they open their invitation, then it is taken monthly. No VAT is added.'; };
    el.addEventListener('input', show); show();
    put(el, ...rows.map((r, i) => h('div', { class: many ? 'bld' : null, 'data-price': String(i) }, many ? h('h3', {}, r.p.name) : null, many && !r.m ? h('p', { class: 'hint' }, 'Not managed by Tremcore: passport only.') : null,
      h('div', { class: 'grid2' }, r.m ? K.field('m-p' + i + '-managed', 'Tremcore Managed, a month (\u00a3)', r.m) : null, K.field('m-p' + i + '-passport', 'Compliance Passport, a month (\u00a3)', r.s)))),
      h('ul', { class: 'incl' }, ['Toolbox Talks', 'Clock In / Out'].map((t) => h('li', {}, h('strong', {}, t), h('span', { class: 'muted' }, 'Included')))),
      h('div', { class: 'mtotal' }, h('span', {}, 'Total'), sum), free, S.paying ? h('p', { class: 'hint' }, 'This client already pays. A new price starts with their next monthly payment.') : null,
      h('div', { class: 'gfoot' }, doneBtn('m2-done', async () => {
        const v = read(), i = v.findIndex((x) => x[0] == null || x[1] == null), sum2 = v.reduce((a, x) => a + (x[0] || 0) + (x[1] || 0), 0);
        if (i >= 0) return K.note(out, 'err', 'Enter each price as pounds, for example 49.99. It can be 0.');
        if (sum2 > 0 && sum2 < 100) return K.note(out, 'err', 'The total needs to be \u00a31.00 a month or more, or nothing at all.');
        try {
          if (S.paying) await api('/api/managed-price', { company: S.co.id, sites: rows.map((r, n) => ({ id: r.p.id, managed: r.p.managed !== false, managed_pence: v[n][0], passport_pence: v[n][1] })) });
          for (const [n, r] of rows.entries()) { const u = { managed_pence: v[n][0], passport_pence: v[n][1] }; if (!S.paying) await q(sb().from('properties').update(u).eq('id', r.p.id)); Object.assign(r.p, u); }
          await S.complete('pricing');
        } catch (err) { K.note(out, 'err', 'Not saved: ' + err.message); }
        return null;
      })), out);
  }

  // Box 3: the floor plan of each building
  const published = (row) => (row && Array.isArray(row.data) ? row.data : []).filter((p) => p && p.published);
  function boxFloor(el, S) {
    const out = h('div', { id: 'm3-out' }), list = h('div', { class: 'planlist' });
    const draw = () => list.replaceChildren(...S.props.map((p, i) => {
      const row = S.plans.find((x) => x.property_id === p.id), pub = published(row), started = row && (row.data || []).length;
      return h('div', { class: 'planrow', 'data-plan': String(i) }, h('div', { class: 'grow' }, h('strong', {}, p.name), h('span', { class: 'muted block' }, pub.length ? pub.map((x) => x.name || 'Floor').join(', ') + ' finished' : started ? 'Started. Press Finish on the plan when it is ready.' : 'No floor plan yet')),
        h('button', { type: 'button', class: 'btn small' + (pub.length ? ' ghost' : ''), id: 'm-plan-' + i, onclick: () => { out.replaceChildren(); openFloor(p, S, draw, out); } }, started ? 'Open floor plan' : 'Draw floor plan'));
    }));
    draw();
    el.append(h('p', { class: 'hint' }, 'Draw each floor, drop in the fire panel, gas, water and electrics, then add a photo and a note to each one. Press Finish on the plan to lock it.'), list,
      h('p', { class: 'hint' }, 'In their app it sits in the middle of the bottom bar. They can tap anything on it to see its photo and notes, but they cannot change it.'),
      h('div', { class: 'gfoot' }, doneBtn('m3-done', async () => {
        const missing = S.props.filter((p) => !published(S.plans.find((x) => x.property_id === p.id)).length);
        if (missing.length) return K.note(out, 'err', (S.props.length > 1 ? missing.map((p) => p.name).join(', ') + ': ' : '') + 'open the floor plan and press Finish on it first. They only ever see finished floors.');
        try { await S.complete('floor'); } catch (err) { K.note(out, 'err', 'Not saved: ' + err.message); }
        return null;
      })), out);
  }
  function closeFloor() { if (!floorOpen) return; const f = floorOpen; floorOpen = null; f.box.remove(); if (f.done) f.done(); }
  async function openFloor(p, S, after, out) {
    try {
      const read = async () => (await q(sb().from('floor_plans').select('property_id,data,public_key').eq('property_id', p.id)))[0];
      let row = await read(); if (!row) { await q(sb().from('floor_plans').insert({ property_id: p.id, data: [] })); row = await read(); }
      if (!row) throw new Error('the plan could not be created');
      const { data: { session } } = await sb().auth.getSession();
      const r = await fetch(TCN().api('/api/addon-ticket'), { method: 'POST', headers: { Authorization: 'Bearer ' + ((session && session.access_token) || ''), 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'floorplan' }) }), j = await r.json().catch(() => ({}));
      if (!r.ok || !j.url) throw new Error(j.error || 'please try again');
      const i = S.plans.findIndex((x) => x.property_id === p.id); if (i < 0) S.plans.push(row); else S.plans[i] = row;
      const link = TCN().origin() + '/f/' + row.public_key, st = h('span', { class: 'muted small', id: 'floor-status', role: 'status' }, 'Changes save by themselves.');
      const f = h('iframe', { class: 'posterframe', id: 'floor-frame', title: 'Floor plan of ' + p.name, sandbox: 'allow-scripts allow-downloads allow-modals allow-popups', referrerpolicy: 'no-referrer',
            name: JSON.stringify({ site: { id: row.public_key.slice(0, 6), name: p.name }, plans: Array.isArray(row.data) ? row.data : [], planUrl: link }), src: TCN().api(j.url) });
      const box = h('div', { class: 'floorbox full', id: 'floor-box', role: 'dialog', 'aria-label': 'Floor plan of ' + p.name }, h('div', { class: 'floorbar' }, h('strong', {}, p.name), st, h('button', { class: 'btn small', type: 'button', id: 'floor-close', onclick: closeFloor }, 'Close floor plan')), f);
      floorOpen = { box, el: f, prop: p.id, row, st, done: after }; document.body.append(box);
    } catch (err) { K.note(out, 'err', 'The floor plan could not be opened: ' + err.message); }
  }
  window.addEventListener('message', async (ev) => {
    const fo = floorOpen; if (!fo || ev.source !== fo.el.contentWindow || !ev.data || ev.data.tc !== 'fp-save' || !Array.isArray(ev.data.plans)) return;
    fo.st.textContent = 'Saving\u2026'; fo.row.data = ev.data.plans;
    try { await q(sb().from('floor_plans').update({ data: ev.data.plans }).eq('property_id', fo.prop)); fo.st.textContent = 'Saved at ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
    catch (err) { fo.st.textContent = 'Not saved: ' + err.message + '. Keep this open and make a small change to try again.'; }
  });

  // The customer's real app inside the hub. mode: '' = everything can be added; 'core' = their core checks only; 'customer' = exactly what they will see.
  function appFrame(cid, mode, title) { return h('iframe', { class: 'appframe' + (mode ? ' ' + mode : ''), id: 'app-frame', title, src: './?setup=' + encodeURIComponent(cid) + (mode ? '&mode=' + mode : '') }); }

  // Box 4: the core checks, ticked building by building. What is ticked is what their app opens with in the next box.
  async function boxCore(el, S) {
    el.append(K.loading());
    let list, items, docs;
    try {
      const ids = S.props.map((p) => p.id);
      [list, items, docs] = await Promise.all([q(sb().from('core_checks').select('*').order('sort')), q(sb().from('compliance_items').select('*').in('property_id', ids)), q(sb().from('documents').select('item_id,property_id').in('property_id', ids))]);
    } catch (err) { return el.replaceChildren(h('div', { class: 'msg err' }, 'The checks could not be read: ' + err.message)); }
    list = list.filter((k) => k.grp !== 'Insurance');
    const out = h('div', { id: 'mc-out' }), many = S.props.length > 1;
    const rows = S.props.map((p, i) => ({ p, ticks: list.map((k) => { const was = items.find((x) => x.property_id === p.id && x.title === k.label) || null;
      return { k, was, box: h('input', { type: 'checkbox', id: 'mc-' + i + '-' + k.code, checked: was && was.is_core !== false ? true : null }) }; }) }));
    el.replaceChildren(); put(el, h('p', { class: 'hint' }, 'Tick what applies to ' + (many ? 'each building' : 'this building') + '. These go straight into their app in the next box, ready for dates and certificates.'),
      ...rows.map((r, i) => h('div', { class: many ? 'bld' : null, 'data-core': String(i) }, h('fieldset', { class: 'ticks coreticks' }, h('legend', {}, many ? r.p.name : 'Core checks'), r.ticks.map((t) => h('label', { class: 'tick' }, t.box, h('span', {}, t.k.label)))))),
      h('div', { class: 'gfoot' }, doneBtn('mc-done', async () => {
        const none = rows.filter((r) => !r.ticks.some((t) => t.box.checked));
        if (none.length) return K.note(out, 'err', (many ? none.map((r) => r.p.name).join(', ') + ': t' : 'T') + 'ick at least one check.');
        try {
          const add = [], drop = [];
          for (const r of rows) for (const t of r.ticks) {
            const on = t.box.checked, w = t.was;
            if (on && !w) add.push({ property_id: r.p.id, grp: t.k.grp, title: t.k.label, basis: t.k.basis, frequency_months: t.k.frequency_months, is_core: true });   // no date yet, so never green until one is entered
            else if (on && w.is_core === false) await q(sb().from('compliance_items').update({ is_core: true }).eq('id', w.id));
            else if (!on && w && w.is_core !== false) {
              // Never throw away something already filled in: a check with a date, a note or a certificate moves to Other instead.
              if (w.due_date || w.last_done || w.notes || docs.some((d) => d.item_id === w.id)) await q(sb().from('compliance_items').update({ is_core: false }).eq('id', w.id)); else drop.push(w.id);
            }
          }
          if (add.length) await q(sb().from('compliance_items').insert(add));
          if (drop.length) await q(sb().from('compliance_items').delete().in('id', drop));
          S.picked = (await q(sb().from('compliance_items').select('property_id,is_core').in('property_id', S.props.map((p) => p.id)))).filter((x) => x.is_core !== false).length;
          await S.complete('core');
        } catch (err) { K.note(out, 'err', 'Not saved: ' + err.message); }
        return null;
      })), out);
    return null;
  }

  // Box 5: their app
  function boxApp(el, S) {
    const out = h('div', { id: 'm4-out' }), f = appFrame(S.co.id, '', 'The app for ' + S.co.name);
    const go = (what) => { f.contentWindow.postMessage({ tcGo: what }, '*'); f.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    el.append(h('p', { class: 'hint' }, 'This is their real app. Anything you add here is there when they sign in.'),
      h('div', { class: 'quick', role: 'group', 'aria-label': 'Add to their app' }, [['documents', 'Documents'], ['check', 'Check'], ['task', 'Task'], ['staff', 'Staff'], ['talks', 'Toolbox Talks'], ['emergency', 'Emergency info']].map(([k, l]) => h('button', { type: 'button', class: 'btn ghost small', 'data-add': k, onclick: () => go(k) }, '+ ' + l))),
      h('div', { class: 'phoneframe' }, f), h('div', { class: 'gfoot' }, doneBtn('m4-done', async () => { try { await S.complete('app'); } catch (err) { K.note(out, 'err', 'Not saved: ' + err.message); } return null; })), out);
  }

  // Box 6: the invitation
  async function boxInvite(el, S) {
    if (S.paying) return el.append(h('div', { class: 'msg ok' }, S.co.name + ' has already signed up, so there is nothing to send.'));
    el.append(K.loading());
    const post = (body) => api('/api/send-managed', Object.assign({ company: S.co.id }, body));
    const chase = stale(S.setup); let mail; try { mail = await post(chase ? { preview: true, chase: true } : { preview: true }); } catch (err) { return el.replaceChildren(h('div', { class: 'msg err' }, 'The email could not be written: ' + err.message)); }
    const out = h('div', { id: 'm5-out' }), to = input('m-to', S.setup.invited_to || S.co.contact_email, { type: 'email', inputmode: 'email' }), subj = input('m-subject', mail.subject, { maxlength: '150' });
    const body = h('textarea', { id: 'm-body', rows: '16', maxlength: '5000' }); body.value = mail.text;
    const send = h('button', { type: 'button', class: 'btn gdone', id: 'm5-send', onclick: () => K.busy(send, async () => {
      if (!K.EMAIL.test(to.value.trim())) return K.note(out, 'err', 'Enter their email address.');
      if (!subj.value.trim() || !body.value.trim()) return K.note(out, 'err', 'The email needs a subject and a message.');
      try {
        const j = await post({ to: to.value.trim(), subject: subj.value.trim(), text: body.value.trim() });
        if (!j.sent) return out.replaceChildren(h('div', { class: 'msg err', role: 'status' }, j.note || 'The email was not sent.'));
        await S.complete('invite', { invited_at: new Date().toISOString(), invited_to: to.value.trim() });
      } catch (err) { K.note(out, 'err', 'Not sent: ' + err.message); }
      return null;
    }) }, chase ? 'Approve and send chaser' : S.setup.invited_at ? 'Send it again' : 'Send invitation');
    el.replaceChildren(); put(el, chase ? h('div', { class: 'msg warn', id: 'm5-chase' }, 'Sent to ' + (S.setup.invited_to || S.co.contact_email) + ' ' + waited(S.setup) + ' days ago and they have not signed up yet. Here is a friendly chaser. It only goes when you approve it.') : S.setup.invited_at ? h('div', { class: 'msg ok' }, 'Sent to ' + (S.setup.invited_to || S.co.contact_email) + ' on ' + day(S.setup.invited_at) + '.') : null,
      K.field('m-to', 'Send to', to), K.field('m-subject', 'Subject', subj), K.field('m-body', 'Message (change anything you like)', body),
      h('p', { class: 'hint' }, 'A gold \u201cOpen my passport\u201d button goes under the message. It opens their own sign-up page, with everything you have added waiting behind it.'),
      h('div', { class: 'gfoot' }, send, h('button', { type: 'button', class: 'btn ghost', id: 'm5-look', onclick: () => look(mail.link, S) }, 'See what they will see')), out);
    return null;
  }
  function look(link, S) {
    const tokenPart = (/[?&]managed=([\w-]+)/.exec(link) || [])[1] || '';
    const close = () => { box.remove(); document.removeEventListener('keydown', esc); K.rerender(); }, esc = (e) => { if (e.key === 'Escape') close(); };
    const box = h('div', { class: 'lookbox', id: 'look-box', role: 'dialog', 'aria-label': 'What the customer sees' }, h('div', { class: 'floorbar' }, h('strong', {}, 'What ' + S.co.name + ' will see'), h('span', { class: 'small' }), h('button', { type: 'button', class: 'btn small', id: 'look-close', onclick: close }, 'Close')),
      h('div', { class: 'phoneframe tall' }, h('iframe', { class: 'appframe', id: 'look-frame', title: 'What the customer sees', src: './?managed=' + encodeURIComponent(tokenPart) + '&preview=1' })));
    document.addEventListener('keydown', esc); document.body.append(box);
  }

  // ───────────── Tab 2: clients ─────────────
  const pctOf = (rows) => { const c = { green: 0, amber: 0, red: 0, missing: 0, total: rows.length }; rows.forEach((r) => { c[r.status] += 1; }); c.pct_in_date = c.total ? Math.round(100 * (c.green + c.amber) / c.total) : null; return c; };
  async function loadClients() {
    const companies = (await q(sb().from('companies').select('*').in('level', [2, 3]))).filter((c) => c.subscription !== 'trial' && c.subscription !== 'cancelled');
    const props = companies.length ? await q(sb().from('properties').select('*').in('company_id', companies.map((c) => c.id))) : [], mine = props.filter((p) => p.managed !== false);
    const items = mine.length ? (await q(sb().from('compliance_status').select('*').in('property_id', mine.map((p) => p.id)))).filter((i) => i.is_core !== false) : [];
    return { companies, props, core: (cid) => { const ids = new Set(mine.filter((p) => p.company_id === cid).map((p) => p.id)); return pctOf(items.filter((i) => ids.has(i.property_id))); } };
  }
  async function pageClients() {
    shell('clients', K.loading());
    const d = await loadClients(); if (!live()) return;
    const rows = d.companies.map((c) => ({ c, s: d.core(c.id) })).sort((a, b) => a.c.name.localeCompare(b.c.name));
    shell('clients', rows.length ? h('ul', { class: 'mclients', id: 'm-clients' }, rows.map(({ c, s }) => h('li', {}, h('a', { href: '#/managed/clients/' + c.id, 'data-client': c.name }, K.donut3d(s), h('strong', {}, c.name), h('i', { class: 'garrow' }))))) : h('div', { class: 'card' }, h('p', { class: 'muted' }, 'No managed clients yet. They appear here as soon as they have signed up.')));
  }
  async function pageCore(cid) {
    shell('clients', K.loading());
    const c = (await q(sb().from('companies').select('*').eq('id', cid)))[0]; if (!live()) return;
    if (!c) return shell('clients', h('div', { class: 'msg err' }, 'That client could not be found.'));
    shell('clients', h('div', { class: 'corehead' }, h('h2', {}, c.name), h('a', { class: 'btn small', id: 'edit-setup', href: '#/managed/setup/' + c.id }, 'Edit set-up')), appFrame(c.id, 'core', 'Core checks for ' + c.name));
  }

  // ───────────── Tab 3: financial ─────────────
  let more = 1;
  async function pageMoney() {
    shell('money', K.loading());
    const [d, setups, all, prices] = await Promise.all([loadClients(), q(sb().from('managed_setups').select('*')), q(sb().from('companies').select('*').in('level', [2, 3])), q(sb().rpc('public_prices')).catch(() => null)]);
    const waitIds = all.filter((c) => c.subscription === 'trial' && setups.some((s) => s.company_id === c.id)).map((c) => c.id), waitProps = waitIds.length ? await q(sb().from('properties').select('*').in('company_id', waitIds)) : [];
    if (!live()) return;
    const start = (c) => new Date((setups.find((s) => s.company_id === c.id) || {}).accepted_at || c.created_at), val = (c) => c.monthly_value_pence || 0;
    const paying = d.companies.filter((c) => c.subscription === 'active' && val(c) > 0), late = d.companies.filter((c) => c.subscription === 'past_due'), leaving = (c) => (c.access_ends_at ? new Date(c.access_ends_at) : null);
    const now = paying.reduce((t, c) => t + val(c), 0), avg = paying.length ? Math.round(now / paying.length) : 0, lateSum = late.reduce((t, c) => t + val(c), 0), waitSum = total(waitProps), each = 4999 + ((prices && prices.monthly && prices.monthly[0]) || 1499);   // a new client at the starting price
    const m0 = new Date(); m0.setDate(1); m0.setHours(0, 0, 0, 0);
    const months = Array.from({ length: 12 }, (_, i) => new Date(m0.getFullYear(), m0.getMonth() + i - 5, 1));
    const inMonth = (m) => { const end = new Date(m.getFullYear(), m.getMonth() + 1, 1); return paying.filter((c) => start(c) < end && !(leaving(c) && leaving(c) < m)).reduce((t, c) => t + val(c), 0); };
    const chart = h('div', { id: 'm-chart' }), what = h('p', { class: 'big', id: 'm-whatif' }), stepN = h('strong', { id: 'm-more' });
    const draw = () => {
      const vals = months.map((m, i) => ({ m, v: inMonth(m) + (i > 5 ? (i - 5) * more * each : 0), soon: i > 5 })), top = Math.max(...vals.map((x) => x.v), 1);
      chart.replaceChildren(h('div', { class: 'mbars', role: 'img', 'aria-label': 'Monthly income: ' + vals.map((x) => x.m.toLocaleDateString('en-GB', { month: 'short' }) + ' ' + gbp(x.v)).join(', ') }, vals.map((x) => { const bar = h('i', { class: x.soon ? 'soon' : null }); bar.style.height = Math.max(2, Math.round(x.v / top * 150)) + 'px'; return h('div', { class: 'mbar' }, h('b', {}, '\u00a3' + Math.round(x.v / 100)), bar, h('span', {}, x.m.toLocaleDateString('en-GB', { month: 'short' }))); })));
      stepN.textContent = String(more);
      what.replaceChildren('In 12 months you would have ', h('strong', {}, gbp(now + 12 * more * each) + ' a month'), ' coming in' + (more ? ', from ' + 12 * more + ' more clients.' : '.'));
    };
    const step = (n, l) => h('button', { type: 'button', class: 'btn ghost small', 'aria-label': l, onclick: () => { more = Math.max(0, Math.min(50, more + n)); draw(); } }, n > 0 ? '+' : '\u2212');
    const ofSite = (c, k) => d.props.filter((p) => p.company_id === c.id).reduce((t, p) => t + (k === 'managed' && p.managed === false ? 0 : p[k + '_pence'] || 0), 0);
    const t = (label, v, id) => h('div', { class: 'tile', id }, h('span', { class: 'tv' }, v), h('span', { class: 'tl' }, label));
    shell('money',
      h('div', { class: 'tiles', id: 'm-tiles' }, t('Coming in each month', gbp(now)), t('Next 12 months at this rate', gbp(now * 12)), t('Paying clients', String(paying.length)), t('Average per client', gbp(avg)), late.length ? t('Payment overdue (' + late.length + ')', gbp(lateSum)) : null, waitIds.length ? t('Being set up (' + waitIds.length + '), a month', gbp(waitSum)) : null),
      h('section', { class: 'card' }, h('h2', {}, 'Income by month'), chart, h('p', { class: 'hint' }, h('i', { class: 'key' }), ' So far, at each client\u2019s current price from the month they started. ', h('i', { class: 'key soon' }), ' Projected.')),
      h('section', { class: 'card' }, h('h2', {}, 'What if'), h('div', { class: 'stepper' }, h('span', {}, 'If I sign up'), step(-1, 'One fewer'), stepN, step(1, 'One more'), h('span', {}, 'more a month at ' + gbp(each))), what),
      h('section', { class: 'card' }, h('h2', {}, 'Where it comes from'), h('div', { class: 'kv' }, h('span', {}, 'Tremcore Managed'), h('strong', {}, gbp(paying.reduce((a, c) => a + ofSite(c, 'managed'), 0)))), h('div', { class: 'kv' }, h('span', {}, 'Compliance Passport'), h('strong', {}, gbp(paying.reduce((a, c) => a + ofSite(c, 'passport'), 0))))),
      h('section', { class: 'card' }, h('h2', {}, 'Who pays what'), d.companies.length ? h('ul', { class: 'list', id: 'm-who-pays' }, d.companies.slice().sort((a, b) => val(b) - val(a)).map((c) => h('li', { class: 'kv' }, h('span', {}, h('strong', {}, c.name), h('span', { class: 'muted block small' }, (c.subscription === 'past_due' ? 'Payment overdue' : 'Since ' + start(c).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })) + ' \u00b7 ' + (d.props.filter((p) => p.company_id === c.id).length === 1 ? '1 building' : d.props.filter((p) => p.company_id === c.id).length + ' buildings'))), h('strong', {}, val(c) ? gbp(val(c)) : 'Free')))) : h('p', { class: 'muted' }, 'Nobody is paying yet.')));
    draw();
  }

  window.TCManaged = { page, close: closeFloor, tick };
})();
