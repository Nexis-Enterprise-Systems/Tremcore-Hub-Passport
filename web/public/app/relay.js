// Relay (hub > Dashboard > Tools): the contractor referral scheme. Contractors share a discount code, customers sign up with it, Tremcore approves rewards.
// It shares its whole look with Clive (stage.js). So far it is a working demo with made-up people, kept in this browser only: no accounts, payments or
// messages. The demo runs only where window.TCRelayDemo is set (the test hub); the real hub shows a Coming soon stage and never the made-up figures.
(function () {
  'use strict';
  let ctx = null, S = null, armed = '', lastCustomer = null, shareAs = null;
  const KEY = 'relay-demo-v2', DAY = 864e5, TRADES = ['Electrical', 'Gas', 'Fire alarm', 'Emergency lighting', 'Fire door', 'Legionella', 'Asbestos', 'HVAC', 'General maintenance'];
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) { if (v === false || v == null) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  const money = (n) => '\u00a3' + Number(n).toFixed(2), day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), cap = (s) => s[0].toUpperCase() + s.slice(1), many = (n, one, more) => n + ' ' + (n === 1 ? one : more || one + 's');

  // ---------- the made-up data ----------
  function seed(sample) {
    const s = { now: Date.now(), seq: 100, contractors: [], refs: [], notes: [], audit: [], fails: [], cfg: { price: 13.99, standard: '', hold: 60, per: 20, bonus: 50, every: 10, rewards: true } }; if (!sample) return s;
    const c = (id, name, biz, trade, area, email, code, visits) => ({ id, name, biz, trade, area, email, code, status: code ? 'approved' : 'pending', codeStatus: 'active', visits });
    s.contractors = [c('c1', 'Sam Carter', 'ABC Electrical', 'Electrical', 'Kent', 'sam@abc-electrical.example', 'ABC1399', 9), c('c2', 'Priya Shah', 'Medway Gas Solutions', 'Gas', 'Medway', 'priya@medwaygas.example', 'MEDGAS1399', 4), c('c3', 'Tom Reed', 'Kent Fire Services', 'Fire alarm', 'Kent', 'tom@kentfire.example', null, 0)];
    const r = (cid, business, premises, ago) => ({ id: 'r' + s.seq++, cid, code: s.contractors.find((x) => x.id === cid).code, business, email: 'owner@' + business.toLowerCase().replace(/[^a-z]/g, '') + '.example', premises, start: s.now - ago * DAY, payments: 1 + Math.floor(ago / 30), status: 'active', reward: null });
    s.refs = [r('c1', 'The Anchor', '1 High Street, Rochester ME1 1AA', 70), r('c1', 'Bloom Salon', '22 Station Road, Chatham ME4 4AA', 10), r('c2', 'Harbour Cafe', '5 Quay Lane, Gillingham ME7 1AA', 25)]; return s;
  }
  function load() { if (S) return; try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.contractors) S = v; } catch (e) { /* start fresh */ } S = S || seed(true); earn(); }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* the page still works */ } };
  const who = (id) => S.contractors.find((c) => c.id === id) || { biz: 'Someone removed' }, log = (t) => S.audit.unshift({ at: S.now, t }), tell = (to, t) => S.notes.unshift({ to, at: S.now, t });
  const paid = (r) => r.payments > 0 && r.status !== 'refunded', active = (r) => r.status === 'active' && r.payments > 0, revenue = (r) => (r.status === 'refunded' ? 0 : r.payments) * S.cfg.price, sum = (l, f) => l.reduce((a, r) => a + f(r), 0);
  const link = (c) => 'https://www.tremcore.co.uk/r/' + c.code, mine = (c) => S.refs.filter((r) => r.cid === c.id);
  // A reward is earned once the customer is still paying after the waiting time
  function earn() {
    if (S.cfg.rewards) S.refs.filter((r) => active(r) && S.now - r.start >= S.cfg.hold * DAY && !r.reward).forEach((r) => {
      const n = S.refs.filter((x) => x.cid === r.cid && x.reward && x.reward.status !== 'void').length + 1, bonus = S.cfg.every > 0 && n % S.cfg.every === 0 ? +S.cfg.bonus : 0;
      r.reward = { amt: +S.cfg.per + bonus, status: 'pending' }; tell(r.cid, 'Reward of ' + money(r.reward.amt) + ' is now due for ' + r.business + '.'); tell('admin', who(r.cid).biz + ': reward to approve for ' + r.business + '.');
    });
    save();
  }
  function check(code, email, premises) {
    const c = S.contractors.find((x) => x.code && x.code === code.trim().toUpperCase()), norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, ''), dom = (e) => (e.split('@')[1] || '').toLowerCase(), free = ['gmail.com', 'outlook.com', 'hotmail.com', 'yahoo.com', 'icloud.com', 'btinternet.com'];
    if (!c) return { err: 'That code is not recognised.' };
    if (c.status !== 'approved' || c.codeStatus === 'suspended') return { c, err: 'That code is no longer available.' };
    if (c.codeStatus === 'expired') return { c, err: 'That code has expired.' };
    if (email.toLowerCase() === c.email.toLowerCase() || (dom(email) === dom(c.email) && !free.includes(dom(c.email)))) return { c, err: 'You cannot use your own referral code.' };
    if (S.refs.some((r) => r.email.toLowerCase() === email.toLowerCase())) return { c, err: 'This email already has a Tremcore subscription, so it cannot count as a new referral.' };
    if (S.refs.some((r) => norm(r.premises) === norm(premises))) return { c, err: 'These premises already have a Tremcore subscription.' };
    return { c };
  }

  // ---------- pieces ----------
  let toastTimer = 0;
  function toast(t) { let e = document.getElementById('ctoast'); if (!e) { e = h('div', { id: 'ctoast', class: 'ctoast', role: 'status' }); document.body.append(e); } e.textContent = t; e.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.classList.remove('on'), 3000); }
  const btn = (label, onclick, kind) => h('button', { class: 'cbtn' + (kind ? ' ' + kind : ''), type: 'button', onclick }, label), card = (title, ...b) => h('section', { class: 'ccard' }, h('h2', {}, title), ...b);
  const stats = (...l) => h('div', { class: 'cstats' }, l.map(([v, t]) => h('div', { class: 'cstat' }, h('b', {}, String(v)), h('span', {}, t)))), none = (t) => h('p', { class: 'chint' }, t), pill = (s) => h('span', { class: 'cbadge ' + ({ active: 'new', approved: 'new', paid: 'new', pending: 'warm', suspended: 'hot', expired: 'hot', rejected: 'hot', cancelled: 'hot', refunded: 'hot', void: 'hot' }[s] || '') }, cap(s));
  const row = (title, sub, ...extra) => h('div', { class: 'clist' }, h('div', { class: 'cgrow' }, h('strong', {}, title), sub ? h('span', { class: 'chint' }, sub) : null), ...extra), notes = (to, n) => { const l = S.notes.filter((x) => x.to === to).slice(0, n); return l.length ? l.map((x) => row(x.t, day(x.at))) : none('Nothing yet.'); };
  const box = (id, label, type, v) => { const i = h('input', { id, type: type || 'text', value: v == null ? '' : v, autocomplete: 'off', inputmode: type === 'number' ? 'decimal' : null, step: type === 'number' ? 'any' : null }); return Object.assign(h('div', { class: 'cf' }, h('label', { for: id }, label), i), { val: () => i.value.trim() }); };
  const pick = (id, label, opts, v) => { const s = h('select', { id }, opts.map(([k, t]) => h('option', { value: k, selected: k === v }, t))); return Object.assign(h('div', { class: 'cf' }, h('label', { for: id }, label), s), { val: () => s.value, sel: s }); };
  async function copy(t) { try { await navigator.clipboard.writeText(t); toast('Copied'); } catch (e) { const a = h('textarea', { class: 'visually-hidden' }, t); document.body.append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); toast(ok ? 'Copied' : 'Could not copy. Press and hold the words to copy them.'); } }
  const NAV = [['', 'Home'], ['contractors', 'Contractors'], ['signups', 'Sign-ups'], ['rewards', 'Rewards'], ['share', 'Share kit'], ['join', 'Customer page'], ['settings', 'Settings']];
  function shell(at, ...content) {
    window.TCStage.open();
    ctx.root.replaceChildren(window.TCStage.bar(h, { name: 'RELAY', home: '#/relay', nav: window.TCRelayDemo ? NAV.map(([k, l]) => ['#/relay' + (k ? '/' + k : ''), l, k === at]) : [], right: window.TCRelayDemo ? h('span', { class: 'cpill', title: 'Made-up contractors and customers. Nothing here is real.' }, 'Demo') : null }), h('div', { class: 'cwrap' }, ...content));
  }
  const again = () => { save(); const y = window.scrollY; go(true); window.scrollTo(0, y); };

  // ---------- pages ----------
  function home() {
    const C = S.contractors, R = S.refs, A = R.filter(active), wait = C.filter((c) => c.status === 'pending').length, due = R.filter((r) => r.reward && r.reward.status === 'pending'), ok = C.filter((c) => c.status === 'approved'), visits = sum(C, (c) => c.visits), P = window.TCStage.plate;
    const league = (k) => { const m = {}; ok.forEach((c) => { m[c[k]] = (m[c[k]] || 0) + mine(c).filter(active).length; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); }, top = league('biz'), best = Math.max(1, ...top.map((x) => x[1]));
    shell('', window.TCStage.home(h, 'relay', { tag: 'They recommend you. You reward them.', status: many(ok.length, 'contractor') + ' \u00b7 ' + A.length + ' paying', orbs: [
      [1, 'Contractors', ok.length + ' approved', '#/relay/contractors'], [2, 'Sign-ups', R.length + ' total', '#/relay/signups'], [3, 'Customer', 'their page', '#/relay/join'], [4, 'Share kit', 'codes & QR', '#/relay/share', true], [5, 'Settings', money(S.cfg.price), '#/relay/settings'], [6, 'Rewards', due.length + ' due', '#/relay/rewards']] }),
      P(h, 'gold', '#/relay/contractors', wait ? many(wait, 'contractor') + ' waiting' : 'Contractors', wait ? 'Approve them to give them a discount code to share' : 'Everyone is approved. See who is bringing in customers'),
      P(h, '', '#/relay/signups', 'Live sign-ups', many(A.length, 'customer') + ' paying \u00b7 ' + money(A.length * S.cfg.price) + ' a month from Relay'),
      P(h, 'phone', '#/relay/rewards', 'Rewards to pay', due.length ? many(due.length, 'reward') + ' to approve \u00b7 ' + money(sum(due, (r) => r.reward.amt)) : 'Nothing to approve today'),
      card('How it is going', stats([money(A.length * S.cfg.price), 'a month from Relay'], [R.filter(paid).length, 'customers brought in'], [visits, 'link visits'], [visits ? Math.round(R.filter(paid).length / visits * 100) + '%' : '\u2013', 'visits that sign up'])),
      card('Top contractors', top.length ? top.map(([n, v]) => h('div', { class: 'cteamrow' }, h('span', { class: 'cinit' }, n[0]), h('span', {}, n), h('span', { class: 'cmeter m' + Math.round(v / best * 10) }, h('i', {})), h('b', {}, String(v)))) : none('No approved contractors yet.')), card('Latest', notes('admin', 6)));
  }
  const newCode = (biz) => { const base = (biz.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8) || 'PARTNER') + '1399'; let c = base, n = 2; while (S.contractors.some((x) => x.code === c)) c = base + '-' + n++; return c; };
  function contractors() {
    const list = S.contractors.slice().sort((a, b) => (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1));
    const nm = box('a-name', 'Their name'), bz = box('a-biz', 'Business name'), em = box('a-email', 'Work email', 'email'), tr = pick('a-trade', 'Trade', TRADES.map((t) => [t, t])), ar = box('a-area', 'Area they cover');
    shell('contractors', h('h1', { class: 'ctitle' }, 'Contractors'), ...list.map((c) => {
      const R = mine(c), code = box('code-' + c.id, 'Code', 'text', c.code || '');
      return h('section', { class: 'ccard' + (c.status === 'pending' ? ' hotcard' : '') }, h('div', { class: 'cleadtop' }, h('h3', {}, c.biz), pill(c.status)), h('p', { class: 'chint' }, [c.name, c.trade, c.area].join(' \u00b7 ')),
        c.status === 'pending' ? h('div', { class: 'crow' }, btn('Approve and give a code', () => { c.code = newCode(c.biz); c.status = 'approved'; log('Approved ' + c.biz + ', code ' + c.code); toast('Code given: ' + c.code); again(); }, 'gold'), btn('Say no', () => { c.status = 'rejected'; log('Turned down ' + c.biz); again(); }))
          : !c.code ? null : [h('p', { class: 'ccode' }, c.code, ' ', c.codeStatus !== 'active' ? pill(c.codeStatus) : null), stats([R.filter(active).length, 'paying'], [R.length, 'signed up'], [S.fails.filter((f) => f.cid === c.id).length, 'failed tries'], [money(sum(R, revenue)), 'earned for you']),
            h('details', { class: 'cmore' }, h('summary', {}, 'Change code or access'), code, h('div', { class: 'crow' }, btn('Save code', () => { const n = code.val().toUpperCase(); if (!/^[A-Z0-9-]{4,20}$/.test(n)) return toast('Use 4 to 20 letters, numbers or hyphens.'); if (S.contractors.some((x) => x.id !== c.id && x.code === n) || S.refs.some((r) => r.code === n && r.cid !== c.id)) return toast('That code belongs to someone else.'); log(c.biz + ' code ' + c.code + ' is now ' + n); c.code = n; toast('Code saved'); return again(); }, 'gold'),
              btn(c.codeStatus === 'active' ? 'Pause code' : 'Switch code on', () => { c.codeStatus = c.codeStatus === 'active' ? 'suspended' : 'active'; log(c.biz + ' code ' + c.codeStatus); again(); }), btn(c.status === 'suspended' ? 'Give access back' : 'Remove access', () => { c.status = c.status === 'suspended' ? 'approved' : 'suspended'; log(c.biz + ' access ' + c.status); again(); })))]);
    }), card('Add a contractor', h('p', { class: 'chint' }, 'This is the form a contractor fills in to join. It is free for them.'), h('div', { class: 'cgrid3' }, nm, bz, em, tr, ar), btn('Send for approval', () => {
      if (!nm.val() || !bz.val() || !ar.val() || !/^\S+@\S+\.\S+$/.test(em.val())) return toast('Fill in every box with a proper email address.'); if (S.contractors.some((x) => x.email.toLowerCase() === em.val().toLowerCase())) return toast('That email has already joined.');
      S.contractors.push({ id: 'c' + S.seq++, name: nm.val(), biz: bz.val(), trade: tr.val(), area: ar.val(), email: em.val(), code: null, status: 'pending', codeStatus: 'active', visits: 0 }); tell('admin', 'New contractor: ' + bz.val() + '.'); log('Application from ' + bz.val()); toast('Added. Approve them at the top of this page.'); again(); return window.scrollTo(0, 0);
    }, 'gold')));
  }
  function signups() {
    const stop = (r, st, word) => btn(word, () => { r.status = st; if (r.reward && r.reward.status !== 'paid') r.reward.status = 'void'; log(word + ' ' + r.business); again(); }, 'small');
    shell('signups', h('h1', { class: 'ctitle' }, 'Sign-ups'), stats([S.refs.filter(active).length, 'paying now'], [money(sum(S.refs, revenue)), 'taken so far'], [S.fails.length, 'failed tries']),
      ...(S.refs.length ? S.refs.slice().reverse().map((r) => h('section', { class: 'ccard' }, h('div', { class: 'cleadtop' }, h('h3', {}, r.business), pill(r.status)), h('p', { class: 'chint' }, 'Brought in by ' + who(r.cid).biz + ' with ' + r.code), h('p', {}, day(r.start) + ' \u00b7 ' + many(r.payments, 'payment') + ' \u00b7 ' + money(revenue(r))), r.status === 'active' ? h('div', { class: 'crow' }, stop(r, 'cancelled', 'Cancel'), stop(r, 'refunded', 'Refund')) : null)) : [card('No sign-ups yet', none('They appear here as soon as a customer uses a code.'))]),
      card('Tries that failed', S.fails.length ? S.fails.map((f) => row(f.code + ': ' + f.why, f.email + ' \u00b7 ' + day(f.at))) : none('None.')));
  }
  function rewards() {
    const R = S.refs.filter((r) => r.reward), f = S.cfg, tot = (s) => money(sum(R.filter((r) => r.reward.status === s), (r) => r.reward.amt)), set = (r, st) => () => { r.reward.status = st; if (st === 'approved') tell(r.cid, 'Your ' + money(r.reward.amt) + ' reward was approved.'); log('Reward ' + st + ' for ' + r.business); again(); }, soon = S.refs.filter((r) => active(r) && !r.reward);
    shell('rewards', h('h1', { class: 'ctitle' }, 'Rewards'), h('p', { class: 'clead' }, money(f.per) + ' for each customer still paying after ' + f.hold + ' days, plus ' + money(f.bonus) + ' for every ' + f.every + 'th.'), stats([tot('pending'), 'to approve'], [tot('approved'), 'to pay'], [tot('paid'), 'paid']),
      ...(R.length ? R.map((r) => h('section', { class: 'ccard' + (r.reward.status === 'pending' ? ' hotcard' : '') }, h('div', { class: 'cleadtop' }, h('h3', {}, money(r.reward.amt) + ' to ' + who(r.cid).biz), pill(r.reward.status)), h('p', { class: 'chint' }, 'For bringing in ' + r.business), h('div', { class: 'crow' }, r.reward.status === 'pending' ? btn('Approve', set(r, 'approved'), 'gold') : null, r.reward.status === 'approved' ? btn('Mark as paid', set(r, 'paid'), 'gold') : null, ['pending', 'approved'].includes(r.reward.status) ? btn('Do not pay', set(r, 'void')) : null))) : [card('No rewards yet', none('They appear here when a customer has paid for long enough.'))]),
      soon.length ? card('On the way', soon.map((r) => row(who(r.cid).biz + ' \u00b7 ' + r.business, S.cfg.rewards ? 'Earned in ' + many(Math.max(0, Math.ceil(f.hold - (S.now - r.start) / DAY)), 'day') : 'Rewards are switched off'))) : null);
  }
  // Codes, cards and stickers a contractor can hand out
  function qr(x, text, px, py, size) { const m = window.TCQr.matrix(text), n = m.length, u = size / (n + 8); x.fillStyle = '#fff'; x.fillRect(px, py, size, size); x.fillStyle = '#000'; m.forEach((r, a) => r.forEach((d, b) => { if (d) x.fillRect(px + (b + 4) * u, py + (a + 4) * u, u + .5, u + .5); })); }
  function art(kind, c, logo) {
    const [w, t] = { qr: [600, 600], card: [1000, 600], sticker: [800, 1000], banner: [900, 220] }[kind], cv = h('canvas', { width: w, height: t, class: 'cart k-' + kind, role: 'img', 'aria-label': 'Picture with the code ' + c.code }), x = cv.getContext('2d'); if (kind === 'qr') { qr(x, link(c), 0, 0, 600); return cv; }
    const bg = x.createRadialGradient(w * .8, 0, 0, w * .8, 0, w); bg.addColorStop(0, '#2c220e'); bg.addColorStop(.6, '#0d0b08'); bg.addColorStop(1, '#050505'); x.fillStyle = bg; x.fillRect(0, 0, w, t); const gd = x.createLinearGradient(0, 0, w, t); gd.addColorStop(0, '#f8e3a3'); gd.addColorStop(.5, '#b98a33'); gd.addColorStop(1, '#f0cf7a'); x.strokeStyle = gd; x.lineWidth = 6; x.strokeRect(12, 12, w - 24, t - 24);
    const say = (s, px, py, size, col, max, bold) => { x.fillStyle = col || '#f4efe4'; x.font = (bold ? '700 ' : '600 ') + size + 'px ' + (bold ? 'Cinzel,Georgia,serif' : 'Manrope,system-ui,sans-serif'); x.fillText(s, px, py, max); }, L = (px, py, hh) => logo && x.drawImage(logo, px, py, hh * logo.naturalWidth / logo.naturalHeight, hh), offer = money(S.cfg.price) + ' a month for your first year';
    if (kind === 'card') { L(56, 40, 170); say('Your premises records, in one place.', 60, 268, 27, null, 560); say(offer, 60, 314, 27, null, 560); say('Use code', 60, 384, 22, '#b9ae95'); say(c.code, 60, 456, 60, gd, 560, true); say('Recommended by ' + c.biz + ', who may earn a reward.', 60, 535, 20, '#b9ae95', 580); qr(x, link(c), 650, 150, 300); }
    if (kind === 'sticker') { L(400 - 117, 38, 180); say('Scan to organise your records', 130, 262, 36, null, 660); qr(x, link(c), 140, 292, 520); say(c.code, 80, 884, 58, gd, 640, true); say('Fitted and serviced by ' + c.biz, 80, 940, 27, '#b9ae95', 640); }
    if (kind === 'banner') { L(30, 30, 160); say(offer, 270, 86, 26, null, 420); say('Code ' + c.code, 270, 134, 32, gd, 420, true); say('We may earn a referral reward.', 270, 174, 19, '#b9ae95', 420); qr(x, link(c), 710, 30, 160); }
    return cv;
  }
  function share() {
    const ok = S.contractors.filter((c) => c.status === 'approved' && c.code), c = ok.find((x) => x.id === shareAs) || ok[0]; if (!c) return shell('share', h('h1', { class: 'ctitle' }, 'Share kit'), card('No contractors yet', none('Approve a contractor first. Their code, cards and messages appear here.')));
    const p = pick('share-as', 'Show the kit for', ok.map((x) => [x.id, x.biz]), c.id), arts = h('div', { class: 'carts' }), R = mine(c); p.sel.addEventListener('change', () => { shareAs = p.val(); again(); });
    const msg = 'Hi, thanks for having me at your premises.\n\nIf you\u2019d like a simple way to keep your certificates and inspection dates in one place, take a look at Tremcore.\n\nWith my code ' + c.code + ' you pay ' + money(S.cfg.price) + ' a month for your first year' + (S.cfg.standard ? ', then ' + money(S.cfg.standard) + ' a month' : '') + '. I may earn a reward if you subscribe.\n\n' + link(c), mail = 'Subject: Keeping your premises records organised\n\n' + msg + '\n\nKind regards,\n' + c.name + '\n' + c.biz;
    shell('share', h('h1', { class: 'ctitle' }, 'Share kit'), h('p', { class: 'clead' }, 'What each contractor sees and hands out.'), p,
      h('section', { class: 'ccard hotcard ccodecard' }, h('p', { class: 'chint' }, 'Discount code'), h('p', { class: 'ccode big' }, c.code), h('div', { class: 'crow' }, btn('Copy code', () => copy(c.code), 'gold'), btn('Copy link', () => copy(link(c))), btn('See what their customer sees', () => { c.visits++; lastCustomer = null; save(); location.hash = '#/relay/join/' + c.code; })), h('p', { class: 'chint' }, link(c) + ' (demo link, not live yet)')),
      stats([c.visits, 'link visits'], [R.length, 'used the code'], [R.filter(active).length, 'paying'], [money(sum(R.filter((r) => r.reward && r.reward.status !== 'void'), (r) => r.reward.amt)), 'rewards earned']), card('Cards, stickers and QR', arts), card('WhatsApp message', h('pre', { class: 'cpre' }, msg), btn('Copy', () => copy(msg), 'gold')), card('Email', h('pre', { class: 'cpre' }, mail), btn('Copy', () => copy(mail), 'gold')), card('Their notifications', notes(c.id, 6)));
    const logo = new Image(), draw = () => arts.replaceChildren(...[['card', 'Referral card'], ['sticker', 'QR sticker'], ['qr', 'QR code'], ['banner', 'Email banner']].map(([k, t]) => { const cv = art(k, c, logo.naturalWidth ? logo : null); return h('figure', { class: 'k-' + k }, cv, h('figcaption', {}, h('strong', {}, t), btn('Save picture', () => cv.toBlob((b) => { const a = h('a', { href: URL.createObjectURL(b), download: c.code + '-' + k + '.png' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 9000); }), 'small'))); }));
    logo.onload = logo.onerror = () => (document.fonts && document.fonts.load ? Promise.all([document.fonts.load('700 40px Cinzel'), document.fonts.load('600 20px Manrope')]).catch(() => {}) : Promise.resolve()).then(draw); logo.src = '/img/logo-3d.webp'; return null;
  }
  function join(code) {
    if (lastCustomer) { const r = S.refs.find((x) => x.id === lastCustomer); if (r) return shell('join', h('section', { class: 'ccard hotcard cthanks' }, h('h1', { class: 'ctitle' }, 'You\u2019re in'), h('p', { class: 'clead' }, r.business + ' is set up at ' + money(S.cfg.price) + ' a month for the first year.'), none('Demo only: no account was made and no money was taken.'), h('div', { class: 'crow' }, btn('Do another sign-up', () => { lastCustomer = null; again(); }, 'gold'), h('a', { class: 'cbtn', href: '#/relay/signups' }, 'See it in Sign-ups')))); }
    const b = box('s-biz', 'Business name'), e = box('s-email', 'Email', 'email'), p = box('s-prem', 'Premises address'), k = box('s-code', 'Contractor\u2019s discount code', 'text', code || ''), o = pick('s-pay', 'Demo: what the payment does', [['ok', 'Goes through'], ['fail', 'Fails']], 'ok'), msg = h('div', {});
    const fail = (c, why) => { S.fails.unshift({ cid: c && c.id, code: k.val().toUpperCase(), email: e.val(), why, at: S.now }); if (c && S.fails.filter((f) => f.cid === c.id && S.now - f.at < DAY).length === 3) tell('admin', 'Worth a look: 3 failed tries on ' + c.code + '.'); save(); msg.replaceChildren(h('div', { class: 'msg err', role: 'alert' }, why)); };
    return shell('join', h('section', { class: 'chero small' }, h('img', { class: 'clogo', src: '/img/logo-3d.webp', alt: 'Tremcore' }), h('h1', { class: 'ctitle' }, 'Organise your premises'), h('p', { class: 'clead' }, 'Every certificate and due date in one place.')), h('section', { class: 'ccard cjoin' }, h('p', { class: 'cprice' }, money(S.cfg.price), h('span', {}, ' a month for 12 months, then ' + (S.cfg.standard ? money(S.cfg.standard) : 'the standard price'))), b, e, p, k, o, btn('Subscribe (pretend)', () => {
      if (!b.val() || !p.val() || !k.val() || !/^\S+@\S+\.\S+$/.test(e.val())) return msg.replaceChildren(h('div', { class: 'msg err', role: 'alert' }, 'Fill in every box with a proper email address.'));
      const r = check(k.val(), e.val(), p.val()); if (r.err) return fail(r.c, r.err); if (o.val() === 'fail') return fail(r.c, 'Payment failed, so nothing was set up.');
      const id = 'r' + S.seq++; S.refs.push({ id, cid: r.c.id, code: r.c.code, business: b.val(), email: e.val(), premises: p.val(), start: S.now, payments: 1, status: 'active', reward: null }); lastCustomer = id; tell(r.c.id, b.val() + ' used your code and is now paying.'); tell('admin', r.c.biz + ' brought in ' + b.val() + '.'); log(b.val() + ' signed up with ' + r.c.code); again(); return window.scrollTo(0, 0);
    }, 'gold'), msg, none('No card details are taken here. The real version would hand over to Stripe.')));
  }
  function settings() {
    const f = S.cfg, st = box('g-std', 'Price after the first year (\u00a3, blank = standard)', 'number', f.standard), ho = box('g-hold', 'Days before a reward is earned', 'number', f.hold), pe = box('g-per', 'Reward for each customer (\u00a3)', 'number', f.per), bo = box('g-bonus', 'Extra bonus (\u00a3)', 'number', f.bonus), ev = box('g-every', 'Bonus every how many customers', 'number', f.every), on = h('input', { type: 'checkbox', id: 'g-on', checked: f.rewards }), n = (x) => Math.max(0, Number(x.val()) || 0);
    const reset = (k, label) => btn(armed === k ? 'Tap again to confirm' : label, () => { if (armed !== k) { armed = k; return again(); } armed = ''; S = seed(k === 'sample'); lastCustomer = null; earn(); toast('Done'); return again(); });
    shell('settings', h('h1', { class: 'ctitle' }, 'Settings'), card('Offer and rewards', h('p', { class: 'clead' }, money(f.price) + ' a month for 12 months'), h('div', { class: 'cgrid3' }, pe, ho, bo, ev, st), h('label', { class: 'ctickrow' }, on, 'Rewards switched on'), btn('Save', () => { f.standard = st.val() ? n(st) : ''; f.hold = n(ho); f.per = n(pe); f.bonus = n(bo); f.every = Math.floor(n(ev)); f.rewards = on.checked; log('Settings changed'); earn(); toast('Saved'); again(); }, 'gold')),
      card('Try it out', h('p', { class: 'chint' }, 'The demo thinks today is ' + day(S.now) + '. Moving on a month adds a payment for everyone, so you can watch rewards being earned.'), h('div', { class: 'crow' }, btn('Move on 30 days', () => { S.now += 30 * DAY; S.refs.forEach((r) => { if (r.status === 'active') r.payments = Math.min(r.payments + 1, 12); }); earn(); toast('Moved on 30 days'); again(); }, 'gold'), reset('sample', 'Put the sample back'), reset('empty', 'Start empty'))), card('What has happened', S.audit.length ? S.audit.slice(0, 20).map((a) => row(a.t, day(a.at))) : none('Nothing yet.')));
  }
  function soon() { shell('', window.TCStage.home(h, 'relay', { tag: 'They recommend you. You reward them.', orbs: [] }), h('section', { class: 'ccard cthanks' }, h('h1', { class: 'ctitle' }, 'Coming soon'), h('p', { class: 'clead' }, 'Contractors will get their own discount code to share, and a reward when a customer signs up with it.'))); }
  function go(stay) {
    if (!window.TCRelayDemo) return soon(); load(); const [a, b] = location.hash.replace(/^#\/relay\/?/, '').split('/'); if (a !== 'settings') armed = '';
    (({ contractors, signups, rewards, share, join: () => join(b && decodeURIComponent(b)), settings })[a] || home)(); if (!stay) window.scrollTo(0, 0); return null;
  }
  window.TCRelay = { mount(c) { ctx = c; }, go: () => go(), _check: (...a) => { load(); return check(...a); } };
})();
