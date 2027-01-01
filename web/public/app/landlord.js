// The landlord's hub: what a landlord sees after signing in. Built from the same pieces as the Tremcore hub (hub.js hands them over), so it looks and works the same.
// It only decides what to SHOW. The database decides what a landlord may see: whether each check THEY chose is in date and when it is due, and nothing else a tenant keeps.
(function () {
  'use strict';
  const TCN = () => window.TCNative;
  let c = null, K = null, me = null, token = 0, flash = null, draft = null, seen = 0, pollTimer = null;
  const h = (...a) => K.h(...a), q = (p) => K.q(p);
  const gbp = (p) => '\u00a3' + (p / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ','), n1 = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const day = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const MENU = [['Overview', [['sites', 'My sites']]], ['Tenants', [['invite', 'Add a site'], ['waiting', 'Invitations']]], ['Set-up', [['checks', 'My checks'], ['account', 'My account']]]];
  const tick = () => window.TCManaged.tick();
  const num = (r) => ({ green: Number(r.green) || 0, amber: Number(r.amber) || 0, red: Number(r.red) || 0, missing: Number(r.missing) || 0, total: Number(r.total) || 0 });
  const pct = (s) => Object.assign(s, { pct_in_date: s.total ? Math.round(100 * (s.green + s.amber) / s.total) : null });
  const WAYS = [
    { k: 'tt', paid_by: 'tenant', managed_by: 'tenant', title: 'My tenant pays and runs it', say: (p) => 'They pay ' + p + ' a month and keep their own records. You see the checks you chose.' },
    { k: 'lt', paid_by: 'landlord', managed_by: 'tenant', title: 'I pay, my tenant runs it', say: (p) => 'You pay ' + p + ' a month. They keep their own records. You see the checks you chose.' },
    { k: 'll', paid_by: 'landlord', managed_by: 'landlord', title: 'I pay and I run it', say: (p) => 'You pay ' + p + ' a month and keep the records yourself. You can give the site its own sign-in.' }];
  const wayOf = (r) => WAYS.find((w) => w.paid_by === r.paid_by && w.managed_by === r.managed_by) || WAYS[0];

  // ---------- frame ----------
  function chrome(on, ...content) {
    document.body.classList.add('hub'); document.body.classList.remove('clive', 'passport', 'formwide');
    const waiting = (me.rows || []).filter((r) => r.status === 'invited').length;
    const burger = h('button', { type: 'button', class: 'hubburger', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'hub-menu', onclick: () => { burger.setAttribute('aria-expanded', String(side.classList.toggle('open'))); } }, h('span'), h('span'), h('span'));
    const side = h('header', { class: 'hubbar hubside' },
      h('div', { class: 'hubtop' }, h('a', { href: '#/sites', class: 'hubbrand', 'aria-label': 'My sites' }, h('img', { class: 'hublogo', src: '/img/logo-3d-mark.webp', alt: 'Tremcore' }), h('img', { class: 'hublogo-full', src: '/img/logo-3d-hub.webp', alt: '' }), h('span', { class: 'hubtitle' }, 'Landlord Hub')), burger),
      h('div', { class: 'hubmenu', id: 'hub-menu' },
        h('nav', { class: 'hubnav', 'aria-label': 'Landlord hub' }, MENU.map(([label, links]) => h('div', { class: 'hubgroup' }, h('div', { class: 'hubgroup-label' }, label), links.map(([k, l]) => h('a', { href: '#/' + k, 'data-ll': k, class: on === k ? 'on' : null, 'aria-current': on === k ? 'page' : null }, l, k === 'waiting' && waiting ? h('span', { class: 'navcount' }, String(waiting)) : null))))),
        h('div', { class: 'hubuser' }, h('div', { class: 'muted' }, me.name), h('div', { class: 'hubuser-row' }, h('span', { class: 'muted small' }, '2FA'), h('span', { class: 'badge ' + (c.hasFactor ? 'on' : 'off') }, c.hasFactor ? 'On' : 'Off')),
          h('div', { class: 'hubuser-actions' }, h('button', { class: 'linkbtn', onclick: (e) => { e.target.textContent = 'Refreshing\u2026'; if (window.TCRefresh) window.TCRefresh(); } }, 'Refresh'), h('button', { class: 'linkbtn', id: 'll-signout', onclick: c.signOut }, 'Sign out')))));
    const back = on === 'sites' && !location.hash.includes('/site/') ? null : h('button', { type: 'button', class: 'hubback', id: 'hub-back', onclick: () => { if (seen > 1) history.back(); else location.hash = '#/sites'; } }, h('span', { 'aria-hidden': 'true' }, '\u2039'), ' Back');
    const say = flash; flash = null;
    c.root.replaceChildren(side, h('div', { class: 'hubmain landlord' }, back, warning(), say ? h('div', { class: 'msg ' + say[0], role: say[0] === 'err' ? 'alert' : 'status', id: 'll-flash' }, say[1]) : null, ...content));
  }
  // Money matters that stop something working are said at the top of every page.
  function warning() {
    const drafts = (me.rows || []).filter((r) => r.status === 'draft');
    if (me.late) return h('div', { class: 'msg err', role: 'alert', id: 'll-late' }, h('strong', {}, 'Your last payment did not go through. '), 'The sites you pay for will close if it is not put right within 7 days. The payment provider will try again by itself. If your card has changed, email info@tremcore.co.uk.');
    if (drafts.length && me.pending) return h('div', { class: 'msg warn', role: 'status', id: 'll-pending' }, 'Your Direct Debit is on its way. ' + n1(drafts.length, 'site opens', 'sites open') + ' by themselves when the first payment clears, usually within a few working days.');
    if (drafts.length) {
      const out = h('div', {}), go = h('button', { type: 'button', class: 'btn small', id: 'll-pay', onclick: () => K.busy(go, () => pay(out)) }, 'Pay and open ' + (drafts.length === 1 ? 'it' : 'them'));
      return h('div', { class: 'msg warn llpay', role: 'status', id: 'll-draft' }, h('span', {}, h('strong', {}, n1(drafts.length, 'site is', 'sites are') + ' waiting for your payment: '), drafts.map((r) => r.site_name).join(', ') + '. ' + gbp(drafts.length * me.price_pence) + ' a month.'), go, out);
    }
    return null;
  }

  // ---------- talking to our server ----------
  async function api(body) {
    const { data } = await c.sb.auth.getSession();
    const r = await fetch(TCN().api('/api/landlord'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ((data && data.session && data.session.access_token) || '') }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Sorry, that did not work. Please try again.'); return j;
  }
  async function pay(out) {
    try { const j = await api({ action: 'pay' }); if (j.url) { location.href = j.url; return; } flash = ['ok', j.waiting ? 'Your Direct Debit is already on its way.' : 'Done. Your sites are open.']; await reload(); render(); } catch (e) { K.note(out, 'err', e.message); }
  }
  async function reload() {
    const [m, rows, core, all] = await Promise.all([q(c.sb.rpc('my_landlord')), q(c.sb.rpc('landlord_overview', { p_landlord: me.id })), q(c.sb.from('landlord_core').select('code').eq('landlord_id', me.id)), q(c.sb.from('core_checks').select('code,label,grp,sort').order('sort'))]);
    me = Object.assign({}, m, { rows: rows.map((r) => Object.assign({}, r, { s: pct(num(r)) })), core: core.map((x) => x.code), all });
  }

  // ---------- my sites ----------
  const ACC = { unpaid: ['amber', 'Waiting for your tenant to pay'], notice: ['amber', 'Your tenant is taking over the payment'], late: ['red', 'Payment overdue'], ending: ['amber', 'Account closing'], left: ['missing', 'Your tenant has closed their account'] };
  const stateBadge = (r) => (r.status === 'draft' ? K.badge('amber', me.pending ? 'Payment on its way' : 'Waiting for your payment') : r.status === 'invited' ? K.badge('new', r.account === 'unpaid' ? 'Joining, not paid yet' : 'Invited') : ACC[r.account] ? K.badge(...ACC[r.account]) : null);
  const address = (r) => [r.address, r.postcode].filter(Boolean).join(', ');
  const sortNeedy = (a, b) => (b.s.red - a.s.red) || (b.s.missing - a.s.missing) || (b.s.amber - a.s.amber) || a.site_name.localeCompare(b.site_name);
  function pageSites() {
    const live = me.rows.filter((r) => r.status === 'active'), all = pct(live.reduce((t, r) => { ['green', 'amber', 'red', 'missing', 'total'].forEach((k) => { t[k] += r.s[k]; }); return t; }, { green: 0, amber: 0, red: 0, missing: 0, total: 0 }));
    const needy = live.filter((r) => r.s.red + r.s.amber + r.s.missing > 0).sort(sortNeedy), fine = live.length - live.filter((r) => r.s.red + r.s.missing > 0).length;
    if (!me.core.length || !me.rows.length) {   // the first visit: two things to do, in order
      const step = (no, title, sub, href, done) => h('a', { class: 'gbar', href, 'data-step': String(no) }, h('b', { class: 'gno' }, String(no)), h('span', { class: 'gtxt' }, h('strong', {}, title), h('small', {}, sub)), done ? K.tick() : null, h('i', { class: 'garrow right' }));
      return chrome('sites', h('h1', {}, 'Welcome' + (me.contact ? ', ' + me.contact.split(' ')[0] : '')), h('p', { class: 'llead' }, 'Two quick steps and you will see every site\u2019s score on this page.'),
        h('div', { class: 'gbars', id: 'll-start' }, step(1, 'Choose your checks', me.core.length ? n1(me.core.length, 'check chosen', 'checks chosen') : 'What you want to see at every site', '#/checks', !!me.core.length), step(2, 'Add your first site', 'You or your tenant can pay, and either can run it', me.core.length ? '#/invite' : '#/checks')));
    }
    chrome('sites', h('h1', {}, 'My sites'),
      h('section', { class: 'card', id: 'll-all' }, h('div', { class: 'overall' }, K.donut3d(all), h('div', { class: 'grow' }, h('h2', {}, 'All sites'), all.total ? h('p', { class: 'big' }, all.pct_in_date + '% of ' + all.total + ' checks in date') : h('p', { class: 'muted' }, 'Scores appear as soon as a site is open.'), K.counts(all),
        h('p', { class: 'hint' }, n1(live.length, 'site', 'sites') + ' open' + (live.length ? ', ' + fine + ' with nothing overdue or missing' : ''))))),
      K.goldBar('ll-needy', 'Needs attention', needy.length, needy.length ? h('ul', { class: 'list' }, needy.map((r) => h('li', {}, h('a', { class: 'rowlink', href: '#/site/' + r.landlord_site_id }, K.donut(r.s, 44), h('span', { class: 'grow' }, h('strong', {}, r.site_name), h('span', { class: 'muted block' }, r.tenant || 'Run by you')), K.counts(r.s))))) : h('p', { class: 'muted' }, live.length ? 'Nothing needs attention right now.' : 'No sites are open yet.')),
      h('div', { class: 'titlerow llhead' }, h('h2', {}, 'Every site'), h('a', { class: 'btn small', id: 'll-add', href: '#/invite' }, 'Add a site')),
      h('ul', { class: 'mclients llsites', id: 'll-sites' }, me.rows.map((r) => h('li', {}, h('a', { href: '#/site/' + r.landlord_site_id, 'data-site': r.site_name }, r.status === 'active' ? K.donut3d(r.s) : h('span', { class: 'llwait', 'aria-hidden': 'true' }), h('span', { class: 'grow' }, h('strong', {}, r.site_name), h('span', { class: 'muted block' }, r.managed_by === 'landlord' ? 'Run by you' : r.tenant || ''), stateBadge(r)), h('i', { class: 'garrow' }))))));
  }

  // ---------- one site ----------
  async function pageSite(id, my) {
    const r = me.rows.find((x) => x.landlord_site_id === id); if (!r) return chrome('sites', h('div', { class: 'msg err' }, 'That site could not be found.'));
    const w = wayOf(r), open = r.status === 'active' && r.account !== 'left', checks = open ? await q(c.sb.rpc('landlord_site_checks', { p_site: id })) : []; if (my !== token) return;
    const out = h('div', {}), rank = { red: 0, missing: 1, amber: 2, green: 3 }, when = (x) => (x.status === 'missing' ? 'No date entered' : (x.status === 'red' ? 'Was due ' : 'Due ') + K.fmtDate(x.due_date));
    chrome('sites', h('div', { class: 'titlerow' }, h('h1', {}, r.site_name), stateBadge(r)), h('p', { class: 'muted' }, address(r)),
      open ? h('section', { class: 'card', id: 'll-score' }, h('div', { class: 'overall' }, K.donut3d(r.s), h('div', { class: 'grow' }, r.s.total ? h('p', { class: 'big' }, r.s.pct_in_date + '% of ' + r.s.total + ' checks in date') : null, K.counts(r.s), h('p', { class: 'hint' }, r.managed_by === 'landlord' ? 'You keep these records.' : 'Kept by ' + (r.tenant || 'your tenant') + '. You see whether each check is in date, not the certificates.')))) : null,
      open ? h('section', { class: 'card' }, h('h2', {}, 'Your checks'), h('ul', { class: 'llchecks', id: 'll-checks' }, checks.slice().sort((a, b) => rank[a.status] - rank[b.status]).map((x) => h('li', { 'data-check': x.code }, h('span', { class: 'grow' }, h('strong', {}, x.title), h('span', { class: 'muted block' }, when(x))), K.badge(x.status, K.STATUS[x.status]))))) : null,
      r.managed_by === 'landlord' && open ? h('div', { class: 'actions' }, h('a', { class: 'btn', id: 'll-open', href: './?mysite=' + r.property_id }, 'Open this site\u2019s passport'), h('a', { class: 'btn ghost', id: 'll-team', href: './?mysite=' + r.property_id + '&team=1' }, 'Give the site its own sign-in')) : null,
      h('section', { class: 'card' }, h('h2', {}, 'How it is set up'), h('div', { class: 'kv' }, h('span', {}, 'Who pays'), h('span', {}, r.paid_by === 'landlord' ? 'You, ' + gbp(r.price_pence || me.price_pence) + ' a month' : 'Your tenant, ' + gbp(r.price_pence || me.price_pence) + ' a month')), h('div', { class: 'kv' }, h('span', {}, 'Who runs it'), h('span', {}, r.managed_by === 'landlord' ? 'You' : 'Your tenant')),
        r.managed_by === 'tenant' ? h('div', { class: 'kv' }, h('span', {}, 'Tenant'), h('span', {}, [r.tenant_name, r.tenant_email].filter(Boolean).join(', '))) : null, r.joined_at ? h('div', { class: 'kv' }, h('span', {}, 'Open since'), h('span', {}, day(r.joined_at))) : null),
      r.status === 'invited' && r.account === 'none' ? resendBox(r) : null, removeBox(r, w, out), out);
  }
  function resendBox(r) {
    const out = h('div', {}), to = K.text(r.tenant_email || '', { type: 'email', inputmode: 'email', autocomplete: 'off' });
    const go = h('button', { type: 'button', class: 'btn', id: 'll-resend', onclick: () => K.busy(go, async () => {
      if (!K.EMAIL.test(to.value.trim())) return K.note(out, 'err', 'Please check the email address.');
      try { const j = await api({ action: 'resend', site_id: r.landlord_site_id, to: to.value.trim() }); if (!j.sent) return K.note(out, 'err', 'The email could not be sent. Please check the address and try again.'); flash = ['ok', 'Sent again to ' + to.value.trim() + '.']; await reload(); render(); } catch (e) { K.note(out, 'err', e.message); } return null;
    }) }, 'Send it again');
    return h('section', { class: 'card', id: 'll-invited' }, h('h2', {}, 'Waiting for your tenant'), h('p', {}, r.invited_at ? 'We emailed ' + (r.tenant_name || 'them') + ' on ' + day(r.invited_at) + '. The link works for 60 days.' : 'Their invitation has not been sent yet.'), K.field('ll-to', 'Their email', to), h('div', { class: 'actions' }, go), out);
  }
  function removeBox(r, w, out) {
    const spot = h('div', { class: 'delspot' }), what = r.status !== 'active' ? 'Their invitation stops working. Nothing else changes.'
      : r.managed_by === 'landlord' ? 'Every record, certificate and photo for this site is deleted for good, and its sign-ins stop working. Download the full report from its passport first if you need it.'
        : r.paid_by === 'landlord' ? 'You stop seeing it and stop paying from your next payment. Your tenant keeps their records: their passport stays open for 30 days, then they are asked to pay ' + gbp(r.price_pence || me.price_pence) + ' a month themselves. We will email them to explain.'
          : 'You stop seeing it. Your tenant keeps their passport and carries on paying for it.';
    const rest = () => spot.replaceChildren(h('button', { type: 'button', class: 'dellink', id: 'll-remove', onclick: ask }, 'Remove this site'));
    const ask = () => { const yes = h('button', { type: 'button', class: 'btn danger small', id: 'll-remove-yes', onclick: () => K.busy(yes, async () => {
      try {
        if (r.managed_by === 'landlord' && r.property_id) { const docs = await q(c.sb.from('documents').select('storage_path').eq('property_id', r.property_id)); for (let i = 0; i < docs.length; i += 100) await q(c.sb.storage.from('documents').remove(docs.slice(i, i + 100).map((d) => d.storage_path))); }
        await api({ action: 'remove', site_id: r.landlord_site_id }); flash = ['ok', r.site_name + ' has been removed.']; await reload(); location.hash = '#/sites';
      } catch (e) { K.note(out, 'err', 'Not removed: ' + e.message); }
    }) }, 'Yes, remove it');
    spot.replaceChildren(h('div', { class: 'delask', role: 'group', 'aria-label': 'Remove ' + r.site_name }, h('strong', {}, 'Remove ' + r.site_name + '?'), h('p', {}, what), h('div', { class: 'actions' }, yes, h('button', { type: 'button', class: 'btn ghost small', onclick: rest }, 'Keep it')))); yes.focus(); };
    rest(); return spot;
  }

  // ---------- add a site: three gold bars ----------
  let at = 0;
  function pageInvite() {
    if (!me.core.length) return chrome('invite', h('h1', {}, 'Add a site'), h('div', { class: 'card' }, h('p', {}, 'Choose the checks you want to see first. They go into every site you add.'), h('a', { class: 'btn', href: '#/checks' }, 'Choose my checks')));
    const d = draft = draft || { way: 'tt' }, price = gbp(me.price_pence), way = () => WAYS.find((w) => w.k === d.way), bars = h('div', { class: 'gbars', id: 'll-bars' }), F = window.TCFormat;
    const okSite = () => !!(d.name && d.address && d.postcode), okWho = () => d.way === 'll' || !!(d.tenant_name && K.EMAIL.test(d.email || ''));
    const box = (id, k, extra, kind) => { let el = K.text(d[k] || '', Object.assign({ id, autocomplete: 'off' }, extra)); if (F && kind !== 'plain') el = F.tidyBox(el, kind); el.addEventListener('input', () => { d[k] = el.value.trim(); if (msg.firstChild) K.note(msg, '', ''); }); el.addEventListener('blur', () => { d[k] = el.value.trim(); }); return el; };
    const next = (id, check) => h('button', { type: 'button', class: 'btn gdone', id, onclick: () => { const bad = check(); if (bad) return K.note(msg, 'err', bad); at += 1; draw(); return null; } }, 'Next');
    const msg = h('div', { id: 'll-msg' });
    const STEPS = [
      ['The site', () => (okSite() ? d.name + ', ' + d.postcode : 'Name and address'), okSite, (el) => el.append(K.field('ll-name', 'Site name', box('ll-name', 'name', { maxlength: '120', placeholder: 'Unit 4, or the business name' })), K.field('ll-address', 'Address', box('ll-address', 'address', { maxlength: '300' })), K.field('ll-postcode', 'Postcode', box('ll-postcode', 'postcode', { maxlength: '12', placeholder: 'ME1 1AA' }, 'postcode')),
        h('div', { class: 'gfoot' }, next('ll-next-0', () => { if (!d.name) return 'Please give the site a name.'; if (!d.address) return 'Please add the address.'; const pc = F.postcode(d.postcode || ''); if (!pc.value || !pc.ok) return F.POSTCODE_HELP; d.postcode = pc.value; return null; })))],
      ['Who pays and who runs it', () => way().title, () => at > 1 || d.picked, (el) => el.append(h('div', { class: 'llways', role: 'radiogroup', 'aria-label': 'Who pays and who runs it' }, WAYS.map((w) => h('label', { class: 'llway' }, h('input', { type: 'radio', name: 'll-way', value: w.k, checked: d.way === w.k, onchange: () => { d.way = w.k; d.picked = true; } }), h('span', {}, h('strong', {}, w.title), h('span', { class: 'muted block' }, w.say(price)))))),
        h('div', { class: 'gfoot' }, next('ll-next-1', () => { d.picked = true; return null; })))],
      [d.way === 'll' ? 'Check and add' : 'Your tenant', () => (d.way === 'll' ? 'No tenant to invite' : okWho() ? d.tenant_name : 'Who to invite'), () => false, (el) => {
        const mine = way().paid_by === 'landlord', paidNow = me.rows.filter((r) => r.paid_by === 'landlord' && (r.status === 'active' || r.status === 'invited')).length, first = mine && !me.paying;
        if (d.way !== 'll') el.append(h('div', { class: 'grid2' }, K.field('ll-tname', 'Their name', box('ll-tname', 'tenant_name', { maxlength: '120' })), K.field('ll-tbiz', 'Their business (optional)', box('ll-tbiz', 'tenant_business', { maxlength: '160' }))), K.field('ll-temail', 'Their email', box('ll-temail', 'email', { type: 'email', inputmode: 'email', maxlength: '200' }, 'plain')));
        el.append(h('div', { class: 'llsum', id: 'll-sum' }, h('div', { class: 'kv' }, h('span', {}, 'Site'), h('span', {}, d.name || '')), h('div', { class: 'kv' }, h('span', {}, mine ? 'You pay' : 'Your tenant pays'), h('span', {}, price + ' a month')), mine && paidNow ? h('div', { class: 'kv' }, h('span', {}, 'Your new total'), h('strong', {}, gbp((paidNow + 1) * me.price_pence) + ' a month')) : null),
          h('p', { class: 'hint' }, d.way === 'll' ? 'It opens with your ' + n1(me.core.length, 'check', 'checks') + ' ready to fill in.' : 'They get an email with a button to open their passport. It tells them exactly which ' + n1(me.core.length, 'check', 'checks') + ' you will see.', mine ? (first ? ' You choose card or Direct Debit on the next page.' : ' It is added from your next monthly payment.') : ''),
          h('div', { class: 'gfoot' }, send(first, mine)));
      }]];
    function send(first, mine) {
      const go = h('button', { type: 'button', class: 'btn gdone', id: 'll-send', onclick: () => K.busy(go, async () => {
        if (!okSite()) { at = 0; draw(); return K.note(msg, 'err', 'Please fill in the site first.'); }
        if (!okWho()) return K.note(msg, 'err', d.tenant_name ? 'Please check their email address.' : 'Please add your tenant\u2019s name.');
        const w = way(), sent = { name: d.name, address: d.address, postcode: d.postcode, paid_by: w.paid_by, managed_by: w.managed_by };
        if (d.way !== 'll') Object.assign(sent, { tenant_name: d.tenant_name, tenant_business: d.tenant_business || '', email: d.email });
        try {
          const j = await api({ action: 'add', site: sent }); draft = null; at = 0;
          if (j.url) { location.href = j.url; return null; }
          flash = j.waiting ? ['ok', sent.name + ' is saved. It opens when your first Direct Debit clears.'] : d.way === 'll' ? ['ok', sent.name + ' is open.'] : j.sent ? ['ok', 'Invitation sent to ' + sent.email + '.'] : ['err', sent.name + ' is saved, but the email could not be sent. Open the site to send it again.'];
          await reload(); location.hash = j.id && (me.rows.find((r) => r.landlord_site_id === j.id)) ? '#/site/' + j.id : '#/sites';
        } catch (e) { K.note(msg, 'err', e.message); await reload().catch(() => null); }
        return null;
      }) }, first ? 'Continue to payment' : d.way === 'll' ? 'Add this site' : 'Send invitation'); return go;
    }
    const draw = () => { K.note(msg, '', ''); bars.replaceChildren(...STEPS.map(([title, sub, done, body], i) => { const open = at === i, el = open ? h('div', { class: 'gbody' }) : null; if (open) body(el);
      return h('section', { class: 'gsec' + (open ? ' open' : '') }, h('button', { type: 'button', class: 'gbar', id: 'll-bar-' + i, 'aria-expanded': String(open), onclick: () => { at = open ? -1 : i; draw(); } }, h('b', { class: 'gno' }, String(i + 1)), h('span', { class: 'gtxt' }, h('strong', {}, i === 2 ? (d.way === 'll' ? 'Check and add' : 'Your tenant') : title), h('small', {}, sub())), done() ? K.tick() : null, h('i', { class: 'garrow' + (open ? ' up' : '') })), el); })); };
    draw(); chrome('invite', h('h1', {}, 'Add a site'), bars, msg);
  }

  // ---------- invitations ----------
  function pageWaiting() {
    const rows = me.rows.filter((r) => r.status === 'invited');
    chrome('waiting', h('h1', {}, 'Invitations'), rows.length ? h('ul', { class: 'mclients llsites', id: 'll-waiting' }, rows.map((r) => h('li', {}, h('a', { href: '#/site/' + r.landlord_site_id }, h('span', { class: 'llwait', 'aria-hidden': 'true' }), h('span', { class: 'grow' }, h('strong', {}, r.site_name), h('span', { class: 'muted block' }, [r.tenant_name, r.invited_at ? 'sent ' + day(r.invited_at) : 'not sent yet'].filter(Boolean).join(', ')), stateBadge(r)), h('i', { class: 'garrow' })))))
      : h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Nobody is waiting to join. Everyone you have invited is in.'), h('a', { class: 'btn', href: '#/invite' }, 'Add a site')));
  }

  // ---------- my checks ----------
  function pageChecks() {
    const out = h('div', { id: 'll-checks-out' }), had = new Set(me.core), boxes = me.all.map((x) => h('label', { class: 'check llpick' }, h('input', { type: 'checkbox', name: 'll-core', value: x.code, checked: had.has(x.code) }), h('span', {}, h('strong', {}, x.label), h('span', { class: 'muted block' }, x.grp))));
    const open = me.rows.filter((r) => r.status === 'active').length;
    const save = h('button', { type: 'button', class: 'btn', id: 'll-checks-save', onclick: () => K.busy(save, async () => {
      const now = boxes.map((b) => b.querySelector('input')).filter((i) => i.checked).map((i) => i.value), add = now.filter((x) => !had.has(x)), gone = [...had].filter((x) => !now.includes(x));
      if (!now.length) return K.note(out, 'err', 'Tick at least one check.');
      try { if (add.length) await q(c.sb.from('landlord_core').insert(add.map((code) => ({ landlord_id: me.id, code })))); if (gone.length) await q(c.sb.from('landlord_core').delete().eq('landlord_id', me.id).in('code', gone));
        const first = !me.rows.length; flash = ['ok', 'Saved. ' + n1(now.length, 'check', 'checks') + ' at every site.']; await reload(); if (first) location.hash = '#/invite'; else render(); } catch (e) { K.note(out, 'err', 'Not saved: ' + e.message); } return null;
    }) }, 'Save my checks');
    chrome('checks', h('h1', {}, 'My checks'), h('p', { class: 'llead' }, 'Tick what you want to see at every site. They go into each tenant\u2019s passport by themselves, with no dates yet, so nothing looks done until it is.'),
      h('section', { class: 'card' }, h('div', { class: 'llpicks' }, boxes), h('button', { type: 'button', class: 'linkbtn', onclick: () => boxes.forEach((b) => { b.querySelector('input').checked = true; }) }, 'Tick all'), h('div', { class: 'actions' }, save), out,
        h('p', { class: 'hint' }, (open ? 'A check you add is put into all ' + n1(open, 'open site', 'open sites') + ' straight away. ' : '') + 'If you untick one, you stop seeing it and your tenants keep it. Which checks a building needs depends on the building and its risk assessment: this is a guide, not legal advice.')));
  }

  // ---------- my account ----------
  function pageAccount() {
    const paid = me.rows.filter((r) => r.paid_by === 'landlord' && (r.status === 'active' || r.status === 'invited')).length, theirs = me.rows.filter((r) => r.paid_by === 'tenant').length;
    chrome('account', h('h1', {}, 'My account'), h('div', { class: 'tiles' }, K.tile('You pay each month', gbp(paid * me.price_pence)), K.tile('Sites you pay for', String(paid)), K.tile('Sites your tenants pay for', String(theirs)), K.tile('Price for each site', gbp(me.price_pence))),
      h('section', { class: 'card' }, h('h2', {}, me.name), h('div', { class: 'kv' }, h('span', {}, 'Contact'), h('span', {}, [me.contact, me.email].filter(Boolean).join(', '))), h('div', { class: 'kv' }, h('span', {}, 'Your hub'), h('span', {}, 'Free')), h('div', { class: 'kv' }, h('span', {}, '2FA'), h('span', { class: 'badge ' + (c.hasFactor ? 'on' : 'off') }, c.hasFactor ? 'On' : 'Off')),
        h('p', { class: 'hint' }, 'The price for each site is the one you agreed with Tremcore. No VAT is added. A site you add is charged from your next monthly payment, and one you remove comes off the same way.')),
      h('section', { class: 'card' }, h('h2', {}, 'What you can and cannot see'), h('p', {}, 'For a site your tenant runs, you see whether each check you chose is in date and when it is due. You cannot open their certificates, notes, tasks or staff details, and they are told exactly what you can see.')),
      h('p', { class: 'muted' }, 'To change your details, your card, or close your hub, email ', h('a', { href: 'mailto:info@tremcore.co.uk' }, 'info@tremcore.co.uk'), '.'));
  }

  // ---------- routing ----------
  async function render() {
    if (!c) return; const my = ++token; seen += 1; const [a, id] = (location.hash.replace(/^#\/?/, '') || 'sites').split('/');
    try { if (a === 'site' && id) await pageSite(id, my); else if (a === 'invite') pageInvite(); else if (a === 'waiting') pageWaiting(); else if (a === 'checks') pageChecks(); else if (a === 'account') pageAccount(); else pageSites(); }
    catch (e) { if (my === token) chrome('sites', K.errorBox(e)); }
    if (my === token) window.scrollTo(0, 0);
  }
  // Back from the payment page: the payment provider tells our server, not this page, so look again until the sites have opened.
  function afterPay(tries) { clearTimeout(pollTimer); pollTimer = setTimeout(async () => { if (!c) return; try { await reload(); } catch (e) { /* try again */ } if (me.rows.some((r) => r.status === 'draft') && !me.pending && tries > 0) return afterPay(tries - 1); if (c) { if (!me.rows.some((r) => r.status === 'draft')) flash = ['ok', 'Payment received, thank you. Your sites are open.']; render(); } }, 2500); }

  window.TCLandlord = {
    async mount(ctx, landlord) {
      c = ctx; K = Object.assign({}, window.TCHub.parts, { tick }); me = landlord; seen = 0; const paid = new URLSearchParams(location.search).get('landlordpaid');
      if (location.search) history.replaceState(null, '', location.pathname + location.hash);
      c.root.replaceChildren(h('p', { class: 'muted center' }, 'Loading\u2026'));
      try { await reload(); } catch (e) { c.root.replaceChildren(h('div', { class: 'card' }, K.errorBox(e), h('button', { class: 'btn ghost', onclick: c.signOut }, 'Sign out'))); return; }
      if (paid === '0') flash = ['err', 'The payment was not completed, and you have not been charged. Your site is saved.'];
      if (paid === '1' && me.rows.some((r) => r.status === 'draft')) { flash = ['ok', 'Thank you. We are confirming your payment\u2026']; afterPay(8); } else if (paid === '1') flash = ['ok', 'Payment received, thank you. Your sites are open.'];
      window.removeEventListener('hashchange', render); window.addEventListener('hashchange', render); await render();
    },
    unmount() { window.removeEventListener('hashchange', render); clearTimeout(pollTimer); c = null; token++; draft = null; at = 0; }
  };
})();
