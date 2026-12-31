// Clive: Tremcore's internal sales hub (hub > Clive). Tremcore staff only; every table is clive_* and gated by
// row-level security (is_tremcore() + 2FA) in migration 0050, so nothing here is trusted either: the database decides.
// Deliberately looks different from the rest of the hub (black and gold, its own fonts) because it is its own tool.
//
// What's built now: the home screen, Sales (email leads), Phone only, Live leads, Tracker, Find me clients, a
// simplified Calendar and Money, Team score, and Settings (email/signature/prices, playbook). What's NOT built yet
// (flagged in the UI rather than hidden): Clive's own chat assistant and AI drafting/rewriting (so follow-ups use a
// plain standard wording, exactly as section 10.4 already allows for when "Clive can't be reached"), and the
// Companies House group lookups (section 15) — those are done by Clive's twice-daily scheduled research, which
// writes group_data straight into the database; the group card here just displays whatever it finds.
(function () {
  'use strict';

  let ctx = null, token = 0, ME = '';
  const PLAY_HREF = '#/clive/settings/playbook';

  // ---------- tiny helpers (this file is self-contained, like hub.js and passport.js) ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === false || v == null) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      // No style attribute anywhere in this file: the CSP here has no 'unsafe-inline' for styles and blocks it
      // (setAttribute('style', …) and every CSSOM form alike), so data-driven widths use an SVG bar instead
      // (see svgBar below) and the orb positions are six fixed classes in style.css.
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  function sv(tag, attrs, ...kids) {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, v);
    for (const kid of kids.flat(Infinity)) if (kid != null) el.append(kid.nodeType ? kid : document.createTextNode(kid));
    return el;
  }
  // A data-driven progress bar drawn in SVG, whose width is a real geometry attribute, not a style: a CSS width
  // percentage would need an inline style, which the CSP here blocks.
  function svgBar(pct, cls) {
    return sv('svg', { viewBox: '0 0 100 10', class: 'cbarsvg', role: 'img', 'aria-hidden': 'true' },
      sv('rect', { x: 0, y: 0, width: 100, height: 10, rx: 5, class: 'cbartrack' }),
      sv('rect', { x: 0, y: 0, width: Math.max(0, Math.min(100, pct)), height: 10, rx: 5, class: cls || 'cbarfg' }));
  }
  async function q(promise) { const r = await promise; if (r.error) throw new Error(r.error.message || 'The request failed.'); return r.data; }
  async function busy(btn, fn) { const label = btn.textContent; btn.disabled = true; btn.textContent = 'Please wait…'; try { return await fn(); } finally { btn.disabled = false; btn.textContent = label; } }
  function note(box, kind, text) { box.replaceChildren(text ? h('div', { class: 'msg ' + kind, role: kind === 'err' ? 'alert' : 'status' }, text) : ''); }
  const loading = () => h('p', { class: 'muted' }, 'Loading…');
  const errorBox = (e) => h('div', { class: 'msg err', role: 'alert' }, 'Sorry, that did not work: ' + (e && e.message ? e.message : 'unknown error') + '.');
  const text = (v, extra) => h('input', Object.assign({ type: 'text', value: v == null ? '' : v }, extra || {}));
  const area = (v, extra) => h('textarea', Object.assign({ rows: '4' }, extra || {}), v == null ? '' : v);
  function field(label, el, hint) { return h('div', { class: 'cf' }, h('label', {}, label), el, hint ? h('p', { class: 'chint' }, hint) : null); }
  const chip = (label, onclick) => h('button', { class: 'cchip', type: 'button', onclick }, label);
  const todayISO = () => new Date().toISOString().slice(0, 10);
  const addDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const addMonths = (n) => { const d = new Date(); d.setMonth(d.getMonth() + n); return d.toISOString().slice(0, 10); };
  const stamp = () => { const d = new Date(); const p = (x) => String(x).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };
  function fmtDate(iso) { if (!iso) return ''; const d = new Date(iso + 'T00:00:00'); return isNaN(d) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); }
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const GENERIC = ['gmail.com', 'googlemail.com', 'hotmail.com', 'outlook.com', 'live.com', 'yahoo.com', 'ymail.com', 'icloud.com', 'me.com', 'aol.com', 'btinternet.com', 'sky.com', 'talktalk.net', 'virginmedia.com', 'msn.com', 'mail.com', 'protonmail.com'];
  const firstEmail = (e) => String(e || '').split(',')[0].trim();
  const copyBtn = (label, getText) => { const b = h('button', { class: 'linkbtn', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(getText()); b.textContent = 'Copied'; setTimeout(() => { b.textContent = label; }, 1500); } catch (e) { /* ignore */ } } }, label); return b; };

  const STAGE_LABEL = { email: { new: 'To approve', sent: 'Email sent', replied: 'Contact received', offer: 'Offer sent', won: 'Signed up', lost: 'Not now' }, phone: { new: 'To call', sent: 'Call made', replied: 'Interested', offer: 'Offer sent', won: 'Signed up', lost: 'Not now' } };
  const STAGE_ORDER = ['new', 'sent', 'replied', 'offer', 'won'];
  const TRACKER_STEPS = { email: ['Clive found', 'Email sent', 'Follow-up', 'Reply in', 'Offer sent', 'Signed up'], phone: ['Clive found', 'Call made', 'Call back', 'Interested', 'Offer sent', 'Signed up'] };
  const ADDON_LABEL = { talks: 'Toolbox Talks', clock: 'Staff Clock In / Out', reviews: 'Reviews', posters: 'Poster Generator' };

  function isSnoozed(l) { return !!(l.snooze_until && l.snooze_until > todayISO()); }
  function isLive(l) { return l.stage !== 'lost' && !l.opted_out_at && !isSnoozed(l); }
  function joinedLive(l) { return isLive(l) && !!l.sent_at; }
  function followUpDue(l) { return l.sent_at && !l.follow_up_sent_at && l.follow_up_due && l.follow_up_due <= todayISO() && !['offer', 'won'].includes(l.stage) && STAGE_ORDER.indexOf(l.stage) < STAGE_ORDER.indexOf('replied') + 1; }
  function notNeeded(l) { return l.stage !== 'new' && STAGE_ORDER.indexOf(l.stage) >= STAGE_ORDER.indexOf('replied') && !l.follow_up_sent_at; }

  // The tracker: six joined circles. Returns a compact row (used on cards and in lists) or a full one (business page).
  function tracker(l, full) {
    const steps = TRACKER_STEPS[l.channel] || TRACKER_STEPS.email;
    const idx = STAGE_ORDER.indexOf(l.stage);
    const dueNow = followUpDue(l), skip = notNeeded(l);
    const nodes = steps.map((label, i) => {
      let state, shownLabel = label, who = null;
      if (i === 0) { state = 'done'; }
      else if (i === 1) { state = idx >= 1 ? 'done' : (idx === 0 ? 'next' : 'wait'); who = idx >= 1 ? lastBy(l, i === 1 ? /^(email sent|call made):/i : null) : null; }
      else if (i === 2) {
        if (skip) { state = 'skip'; shownLabel = 'Not needed'; who = lastBy(l, /replied|interested/i); }
        else if (l.follow_up_sent_at) { state = 'done'; who = lastBy(l, /follow-up sent|called back/i); }
        else if (dueNow) { state = 'due'; shownLabel = 'Follow-up due'; }
        else { state = idx >= 1 ? 'next' : 'wait'; }
      } else if (i === 3) { state = idx >= STAGE_ORDER.indexOf('replied') ? 'done' : (idx === 1 && (l.follow_up_sent_at || skip) ? 'next' : 'wait'); if (state === 'done') who = lastBy(l, /replied|interested/i); }
      else if (i === 4) { state = idx >= STAGE_ORDER.indexOf('offer') ? 'done' : (idx === STAGE_ORDER.indexOf('replied') ? 'next' : 'wait'); if (state === 'done') who = lastBy(l, /offer sent/i); }
      else { state = l.stage === 'won' ? 'done' : (idx === STAGE_ORDER.indexOf('offer') ? 'next' : 'wait'); if (state === 'done') who = lastBy(l, /signed up/i); }
      const circle = h('span', { class: 'tstep t-' + state, title: shownLabel },
        h('span', { class: 'tdot' }, state === 'done' ? '✓' : ''),
        full ? h('span', { class: 'tlabel' }, shownLabel) : null,
        who ? h('span', { class: 'tinit' }, who[0].toUpperCase()) : null);
      return circle;
    });
    const arrows = [];
    nodes.forEach((n, i) => { arrows.push(n); if (i < nodes.length - 1) arrows.push(h('span', { class: 'tarrow ' + (STAGE_ORDER.indexOf(l.stage) > i || (i === 0) ? 'on' : '') }, '›')); });
    return h('div', { class: 'tracker' + (full ? ' full' : '') + (!isLive(l) && l.stage === 'lost' ? ' faded' : '') }, ...arrows);
  }
  // Who last logged the matching step, from the activity-style log kept on the lead itself.
  function lastBy(l, re) {
    const log = Array.isArray(l.log) ? l.log : [];
    for (let i = log.length - 1; i >= 0; i--) { if (!re || re.test(log[i].text || '')) return log[i].by || null; }
    return null;
  }
  function nextStepLine(l) {
    if (l.stage === 'lost') return l.opted_out_at ? 'Opted out' : 'Not now';
    if (isSnoozed(l)) return 'Snoozed until ' + fmtDate(l.snooze_until);
    if (l.stage === 'won') return 'Signed up';
    if (l.channel === 'phone') {
      if (l.stage === 'new') return 'Next: call ' + (l.contact || 'them');
      if (followUpDue(l)) return 'Next: call back — due ' + fmtDate(l.follow_up_due);
      if (l.stage === 'sent') return 'Call back due ' + fmtDate(l.follow_up_due);
      if (l.stage === 'replied') return 'Next: send the offer';
      if (l.stage === 'offer') return 'Waiting to hear back';
    } else {
      if (l.stage === 'new') return 'Next: approve the email';
      if (followUpDue(l)) return 'Next: send the follow-up — due ' + fmtDate(l.follow_up_due);
      if (l.stage === 'sent') return notNeeded(l) ? 'Next: send the offer' : 'Waiting on a reply, or the follow-up on ' + fmtDate(l.follow_up_due);
      if (l.stage === 'replied') return 'Next: send the offer';
      if (l.stage === 'offer') return 'Waiting to hear back';
    }
    return '';
  }

  async function logActivity(l, text2) {
    await q(ctx.sb.from('clive_activity').insert({ log_date: todayISO(), by: ME || null, lead_id: l.id, lead_name: l.name, channel: l.channel, text: text2 }));
  }
  async function appendLog(l, text2, by) {
    const entry = { at: stamp(), text: text2, by: by === undefined ? (ME || null) : by };
    const log = [...(Array.isArray(l.log) ? l.log : []), entry];
    await q(ctx.sb.from('clive_leads').update({ log, updated_at: new Date().toISOString() }).eq('id', l.id));
    if (by !== null) await logActivity(l, text2);
    return log;
  }
  async function saveLead(id, patch) { return q(ctx.sb.from('clive_leads').update(Object.assign({}, patch, { updated_at: new Date().toISOString() })).eq('id', id)); }
  async function upsertContacted(l, statusNow) {
    const key = await q(ctx.sb.rpc('clive_contact_key', { p_email: l.email || '', p_name: l.name, p_town: l.town || '' }));
    await q(ctx.sb.from('clive_contacted').upsert({ id: key, name: l.name, email: l.email || null, phone: l.phone || null, domain: firstEmail(l.email).split('@')[1] || null, town: l.town || null, sector: l.sector || null, address: l.address || null, lead_id: l.id, channel: l.channel, last_at: new Date().toISOString(), status: statusNow, sent_at: statusNow === 'emailed' ? todayISO() : undefined, called_at: statusNow === 'called' ? todayISO() : undefined, opted_out_at: statusNow === 'declined' ? todayISO() : undefined }, { onConflict: 'id' }));
  }

  // The personal hook check (10.2): does the email mention something specific and true about this business?
  function hookCheck(bodyText, l) {
    const t = (bodyText || '').toLowerCase();
    const bits = [];
    if (l.town && t.includes(l.town.toLowerCase())) bits.push(l.town);
    if (l.sites > 1 && (t.includes(l.sites + ' sites') || t.includes(l.sites + ' site'))) bits.push(l.sites + ' sites');
    for (const f of (Array.isArray(l.facts) ? l.facts : [])) {
      const words = String(f).split(/\W+/).filter((w) => w.length > 5);
      for (const w of words) { if (t.includes(w.toLowerCase())) { bits.push(w); break; } }
      if (bits.length) break;
    }
    return { ok: bits.length > 0, mention: bits[0] || '' };
  }

  function standardFollowUp(l) {
    const extra = (Array.isArray(l.facts) && l.facts[1]) ? l.facts[1] : 'keeping on top of your compliance records';
    return {
      subject: 'Following up: Tremcore Passport for ' + l.name,
      body: 'Hello' + (l.contact ? ' ' + l.contact.split(' ')[0] : '') + ',\n\nJust following up on our last message about Tremcore Passport. One more thing worth mentioning: ' + extra + '.\n\n' +
        'Would you like any more information about Tremcore Passport? Simply reply to this email and we will be happy to send it over.\n\n' +
        'Should you prefer not to hear from us again, simply let us know and we will not contact you further.'
    };
  }

  function signatureText(s) {
    const lines = ['Kind regards,', '', 'The Tremcore Team'];
    if (s.sender_title) lines.push(s.sender_title);
    lines.push('Tremcore Ltd', 'The smart way to stay compliant', '', 'E: ' + (s.sender_email || 'info@tremcore.co.uk'));
    if (s.phone) lines.push('T: ' + s.phone);
    lines.push('W: ' + (s.website || 'www.tremcore.co.uk'), 'Tremcore Ltd · Company number 17507064');
    return lines.join('\n');
  }
  function gmailLink(to, subject, body) {
    return 'https://mail.google.com/mail/?view=cm&fs=1&tf=1&to=' + encodeURIComponent(to || '') + '&su=' + encodeURIComponent(subject || '') + '&body=' + encodeURIComponent(body || '');
  }

  // ---------- shell ----------
  // Clive's own fonts (Cinzel, Manrope, Orbitron) are loaded only once someone actually opens Clive, not on every
  // page of the hub or the customer passport app.
  let fontsLoaded = false;
  function ensureFonts() {
    if (fontsLoaded) return; fontsLoaded = true;
    document.head.append(
      Object.assign(document.createElement('link'), { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossOrigin: 'anonymous' }),
      Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Manrope:wght@400;500;600;700&family=Orbitron:wght@600&display=swap' }));
  }
  // Setting location.hash to the value it already has fires no 'hashchange' event, so after a save, most calls here
  // are "stay on this page but show the fresh data" (go('biz/'+l.id) from the business page itself) — route()
  // re-runs directly in that case instead of waiting for an event that will never come.
  function go(hash) {
    const next = '#/clive' + (hash ? '/' + hash : '');
    if (location.hash === next) route(); else location.hash = next;
  }
  // The starfield behind every Clive screen: two tiled layers of small twinkling stars, a handful of bigger
  // four-point sparkles, and three streaking shooting stars. All decorative (aria-hidden, pointer-events:none in
  // style.css) and fixed to the viewport, so it covers the whole screen on every page, not just Home.
  function starfield() {
    return [
      h('div', { class: 'cstars', 'aria-hidden': 'true' }),
      ...['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8'].map((cls) => h('i', { class: 'cstarglow ' + cls, 'aria-hidden': 'true' })),
      h('i', { class: 'cshoot', 'aria-hidden': 'true' }), h('i', { class: 'cshoot s2', 'aria-hidden': 'true' }), h('i', { class: 'cshoot s3', 'aria-hidden': 'true' })
    ];
  }
  function shell(active, ...content) {
    ensureFonts();
    document.body.classList.add('clive'); document.body.classList.remove('hub');
    const pill = h('button', { class: 'cpill', type: 'button', onclick: switchUser }, ME || 'Who’s this?');
    // On a phone the pages sit behind a menu button, as they do in the rest of the hub, so the bar is one slim row.
    const burger = h('button', { class: 'cburger', type: 'button', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'clive-nav', onclick: () => burger.setAttribute('aria-expanded', String(topbar.classList.toggle('open'))) }, h('i', {}), h('i', {}), h('i', {}));
    const topbar = h('div', { class: 'ctop' },
      h('a', { href: '#/clive', class: 'cbrand' }, h('img', { src: '/img/logo-mark.png', alt: '' }), h('span', {}, 'CLIVE')),
      h('nav', { class: 'cnav', id: 'clive-nav' },
        h('a', { href: '#/clive', class: active === 'home' ? 'on' : null }, 'Home'),
        h('a', { href: '#/clive/sales', class: active === 'sales' ? 'on' : null }, 'Sales'),
        h('a', { href: '#/clive/phone', class: active === 'phone' ? 'on' : null }, 'Phone only'),
        h('a', { href: '#/clive/tracker', class: active === 'tracker' ? 'on' : null }, 'Tracker'),
        h('a', { href: '#/clive/find', class: active === 'find' ? 'on' : null }, 'Find me clients'),
        h('a', { href: '#/clive/money', class: active === 'money' ? 'on' : null }, 'Money'),
        h('a', { href: '#/clive/calendar', class: active === 'calendar' ? 'on' : null }, 'Calendar')),
      h('div', { class: 'cr' }, pill, h('a', { href: '#/clive/settings', class: 'clinkbtn', 'aria-label': 'Settings' }, '⚙'), h('a', { href: '#/dashboard', class: 'clinkbtn' }, '‹ Hub'), burger));
    ctx.root.replaceChildren(...starfield(), topbar, h('div', { class: 'cwrap' }, ...content));
  }

  function switchUser() {
    ME = '';
    try { localStorage.removeItem('clive_hubname'); } catch (e) { /* ignore */ }
    go('');
  }
  async function ensureUser(my) {
    if (ME) return true;
    try { ME = localStorage.getItem('clive_hubname') || ''; } catch (e) { ME = ''; }
    if (ME) return true;
    if (ctx.userId) {
      try { const row = await q(ctx.sb.from('clive_users').select('name').eq('id', ctx.userId).maybeSingle()); if (row && row.name) { ME = row.name; try { localStorage.setItem('clive_hubname', ME); } catch (e) { /* ignore */ } return true; } } catch (e) { /* ignore */ }
    }
    return false;
  }
  async function signIn(name) {
    ME = name;
    try { localStorage.setItem('clive_hubname', ME); } catch (e) { /* ignore */ }
    if (ctx.userId) { try { await q(ctx.sb.from('clive_users').upsert({ id: ctx.userId, name: ME, at: new Date().toISOString() })); } catch (e) { /* ignore */ } }
  }
  function signInSheet(my, then) {
    ensureFonts();
    document.body.classList.add('clive'); document.body.classList.remove('hub');
    const custom = text('', { placeholder: 'Type your name', 'aria-label': 'Your name' });
    const go2 = h('button', { class: 'cbtn', type: 'button', onclick: async () => { const v = custom.value.trim(); if (!v) return; await signIn(v); if (my === token) then(); } }, 'Continue');
    ctx.root.replaceChildren(h('div', { class: 'cwrap csignin' },
      h('img', { class: 'clogo', src: '/img/logo-full.png', alt: 'Tremcore' }),
      h('h1', {}, 'Who’s using the hub?'),
      h('div', { class: 'crow' },
        h('button', { class: 'cbtn gold', type: 'button', onclick: async () => { await signIn('Lee'); if (my === token) then(); } }, 'Lee'),
        h('button', { class: 'cbtn gold', type: 'button', onclick: async () => { await signIn('Steve'); if (my === token) then(); } }, 'Steve')),
      h('div', { class: 'crow' }, custom, go2)));
  }

  // ---------- route ----------
  // The incoming `my` is hub.js's own re-render counter, a different space from this file's `token` — it only tells
  // us "something changed since this call started", not a value we can compare against our own counter. So every
  // entry into Clive's routing takes its own fresh ticket from `token` here, and that is the only value used below.
  async function route() {
    const my = ++token;
    if (!(await ensureUser(my))) return signInSheet(my, () => route());
    const parts = location.hash.replace(/^#\/clive\/?/, '').split('/').filter(Boolean);
    try {
      if (parts[0] === 'biz' && parts[1]) await pageBusiness(my, parts[1]);
      else if (parts[0] === 'sales') await pageSales(my);
      else if (parts[0] === 'phone') await pagePhone(my);
      else if (parts[0] === 'tracker') await pageTracker(my);
      else if (parts[0] === 'find') await pageFind(my);
      else if (parts[0] === 'money') await pageMoney(my);
      else if (parts[0] === 'calendar') await pageCalendar(my);
      else if (parts[0] === 'settings' && parts[1] === 'playbook') await pagePlaybook(my);
      else if (parts[0] === 'settings') await pageSettings(my);
      else if (parts[0] === 'team') await pageTeam(my);
      else await pageHome(my);
    } catch (e) { if (my === token) shell('home', errorBox(e)); }
    if (my === token) window.scrollTo(0, 0);
  }

  // ---------- home ----------
  async function pageHome(my) {
    shell('home', loading());
    const [leads, research, settings] = await Promise.all([
      q(ctx.sb.from('clive_leads_scored').select('*')),
      q(ctx.sb.from('clive_research').select('*').eq('status', 'queued')),
      q(ctx.sb.from('clive_settings').select('*').eq('id', 'main').maybeSingle())
    ]);
    const activity = await q(ctx.sb.from('clive_activity').select('*').gte('log_date', addDays(-14)).order('log_date'));
    if (my !== token) return;
    const email = leads.filter((l) => l.channel === 'email'), phone = leads.filter((l) => l.channel === 'phone');
    const toApprove = email.filter((l) => l.stage === 'new' && !isSnoozed(l)).length;
    const followDue = leads.filter(followUpDue).length;
    const todayCount = activity.filter((a) => a.log_date === todayISO()).length;
    const liveCount = leads.filter(isLive).length;
    const signedCount = leads.filter((l) => l.stage === 'won').length;
    const phoneLive = phone.filter(isLive).length;
    const checkNeeded = email.filter((l) => l.ltd === 'check' && l.stage === 'new').length;
    const replies = leads.filter((l) => l.stage === 'replied').length;

    // Each orb's position is one of six fixed classes in style.css (.orb.o-sales etc. set --ang there): no inline
    // style, since the CSP here has no 'unsafe-inline' for styles.
    const orb = (cls, label, sub, href) => h('a', { class: 'orb ' + cls, href }, h('span', { class: 'oname' }, label), h('span', { class: 'osub' }, sub));
    const todoRow = (text2, href) => h('a', { class: 'todorow', href }, text2);
    const todos = [];
    if (toApprove) todos.push(todoRow(toApprove + ' email' + (toApprove === 1 ? '' : 's') + ' drafted and waiting for your approval', '#/clive/sales'));
    if (checkNeeded) todos.push(todoRow(checkNeeded + ' email' + (checkNeeded === 1 ? '' : 's') + ' waiting on a quick Companies House check', '#/clive/sales'));
    const toCall = phone.filter((l) => l.stage === 'new' && !isSnoozed(l)).length;
    if (toCall) todos.push(todoRow(toCall + ' phone-only business' + (toCall === 1 ? '' : 'es') + ' to call', '#/clive/phone'));
    if (followDue) todos.push(todoRow(followDue + ' follow-up' + (followDue === 1 ? '' : 's') + ' due today', '#/clive/tracker'));
    if (replies) todos.push(todoRow(replies + ' repl' + (replies === 1 ? 'y' : 'ies') + ' to answer', '#/clive/tracker'));
    if (research.length) todos.push(todoRow(research.length + ' research request' + (research.length === 1 ? '' : 's') + ' queued for Clive', '#/clive/find'));
    if (!todos.length) todos.push(todoRow('Nothing waiting. Ask Clive to find more clients', '#/clive/find'));

    const byDay = {}; for (let i = 13; i >= 0; i--) byDay[addDays(-i)] = 0;
    activity.forEach((a) => { if (a.text && /^email sent:/i.test(a.text) && byDay[a.log_date] !== undefined) byDay[a.log_date]++; });
    const days = Object.keys(byDay), max = Math.max(1, ...Object.values(byDay));
    const spark = sv('svg', { viewBox: '0 0 280 48', class: 'spark', role: 'img', 'aria-label': 'Emails sent over the last 14 days' },
      days.map((d, i) => sv('rect', { x: i * 20 + 2, y: 48 - (byDay[d] / max) * 44 - 2, width: 14, height: Math.max(2, (byDay[d] / max) * 44), fill: byDay[d] ? 'var(--cgold)' : 'var(--cline)', rx: 2 })));

    shell('home',
      h('div', { class: 'chomestage' },
        h('section', { class: 'chero' },
          h('img', { class: 'clogo', src: '/img/logo-full.png', alt: 'Tremcore' }),
          h('p', { class: 'cslogan' }, 'The smart way to stay compliant'),
          h('p', { class: 'ctag' }, 'Your business hub. Clive suggests, you approve.')),
        h('section', { class: 'corbit' },
          h('div', { class: 'oring' }), h('div', { class: 'oring r2' }), h('div', { class: 'ocore' }, h('img', { src: '/img/logo-mark.png', alt: 'Clive' })),
          orb('o-sales', 'Sales', toApprove + ' open', '#/clive/sales'),
          orb('o-admin', 'Admin', followDue + ' due', '#/clive/tracker'),
          orb('o-cal', 'Calendar', todayCount + ' today', '#/clive/calendar'),
          orb('o-tracker main', 'Tracker', liveCount + ' live', '#/clive/tracker'),
          orb('o-hr', 'HR', '0 open', '#/clive/hr'),
          orb('o-money', 'Money', signedCount + ' signed', '#/clive/money'))),
      h('p', { class: 'cstatusline' }, 'Online · browse the orbit above'),
      h('a', { class: 'cbar gold', href: '#/clive/find' }, h('b', {}, 'Find me clients'), h('span', {}, research.length ? research.length + ' search' + (research.length === 1 ? '' : 'es') + ' queued · Clive runs them at 7:36am and 7:36pm' : 'Clive researches real UK businesses and writes the emails')),
      h('a', { class: 'cbar', href: '#/clive/tracker' }, h('b', {}, 'Live leads'), h('span', {}, liveCount ? liveCount + ' live' + (followDue ? ' · ' + followDue + ' follow-ups due' : ' · waiting on replies') : 'Businesses appear here once the first email is sent')),
      h('a', { class: 'cbar phone', href: '#/clive/phone' }, h('b', {}, 'Phone only'), h('span', {}, phoneLive + ' business' + (phoneLive === 1 ? '' : 'es') + " that aren't limited companies: call, don't email")),
      h('section', { class: 'ccard' }, h('h2', {}, 'Today'), ...todos, h('div', { class: 'csparkwrap' }, spark)),
      h('a', { class: 'cbar', href: '#/clive/team' }, h('b', {}, 'Team score'), h('span', {}, 'See who’s ahead')),
      settings.price_pence ? null : h('p', { class: 'chint' }, 'The Passport price isn’t set yet — add it in ', h('a', { href: '#/clive/settings' }, 'Settings'), ' so emails and the Money page can use it.'));
  }

  async function pageTeam(my) {
    shell('home', loading());
    const rows = await q(ctx.sb.rpc('clive_team_score'));
    if (my !== token) return;
    const total = rows.reduce((s, r) => s + r.points, 0);
    shell('home', h('section', { class: 'ccard' }, h('h2', {}, 'Team score'), h('p', { class: 'muted' }, total + ' points in total'),
      rows.length ? h('div', { class: 'cteam' }, rows.map((r) => h('div', { class: 'cteamrow' }, h('span', { class: 'cinit' }, (r.by || '?')[0].toUpperCase()), h('span', {}, r.by), svgBar(Math.max(4, (r.points / Math.max(1, rows[0].points)) * 100)), h('b', {}, r.points)))) : h('p', { class: 'muted' }, 'No points yet.')));
  }

  // ---------- sales (email leads) ----------
  const SALES_TABS = [['all', 'All'], ['new', 'To approve'], ['sent', 'Email sent'], ['replied', 'Contact received'], ['offer', 'Offer sent'], ['won', 'Signed up'], ['lost', 'Not now']];
  async function pageSales(my) {
    shell('sales', loading());
    const leads = await q(ctx.sb.from('clive_leads_scored').select('*').eq('channel', 'email').order('score', { ascending: false }));
    if (my !== token) return;
    const tab = (location.hash.match(/\?tab=(\w+)/) || [, 'all'])[1];
    const live = leads.filter((l) => !isSnoozed(l));
    const snoozed = leads.filter(isSnoozed);
    const shown = live.filter((l) => tab === 'all' || l.stage === tab);
    const msg = h('div', { id: 'sales-msg' });
    const nameI = text('', { placeholder: 'Business name' }), sectorI = text('', { placeholder: 'e.g. café, gym, pub' }), townI = text('', { placeholder: 'Town' });
    const contactI = text('', { placeholder: 'Contact name (if known)' }), emailI = text('', { placeholder: 'Email (if known)' }), phoneI = text('', { placeholder: 'Phone (if known)' });
    const ltdSel = h('select', {}, h('option', { value: 'yes' }, 'Yes, limited company'), h('option', { value: 'no' }, 'No, sole trader / partnership'), h('option', { value: 'check', selected: true }, 'Not sure — check for me'));
    const addBtn = h('button', { class: 'cbtn gold', type: 'submit' }, 'Add this business');
    const addForm = h('form', { class: 'ccard', onsubmit: async (e) => {
      e.preventDefault(); note(msg, '', '');
      const name = nameI.value.trim(); if (!name) return note(msg, 'err', 'Please enter the business name.');
      if (emailI.value && !EMAIL.test(emailI.value.trim())) return note(msg, 'err', 'Please check the email address.');
      await busy(addBtn, async () => {
        const dup = await q(ctx.sb.rpc('clive_is_duplicate', { p_email: emailI.value.trim(), p_name: name, p_town: townI.value.trim() }));
        if (dup) return note(msg, 'err', 'Already in your records: ' + name + '. Not added.');
        const channel = ltdSel.value === 'no' ? 'phone' : 'email';
        const row = await q(ctx.sb.from('clive_leads').insert({ name, sector: sectorI.value.trim() || null, town: townI.value.trim() || null, channel, ltd: ltdSel.value, contact: contactI.value.trim() || null, email: emailI.value.trim() || null, phone: phoneI.value.trim() || null, log: [{ at: stamp(), text: 'Added by ' + ME, by: ME }] }).select('*').single());
        await upsertContacted(row, 'found');
        nameI.value = sectorI.value = townI.value = contactI.value = emailI.value = phoneI.value = ''; ltdSel.value = 'check';
        note(msg, 'ok', 'Added' + (channel === 'phone' ? ' as a phone-only lead.' : '.'));
        go('biz/' + row.id);
      });
    } },
      h('h2', {}, '+ Add a business you found'),
      h('div', { class: 'cgrid3' }, field('Business', nameI), field('Type', sectorI), field('Town', townI)),
      h('div', { class: 'cgrid3' }, field('Contact name', contactI), field('Email', emailI), field('Phone', phoneI)),
      field('Limited company?', ltdSel), msg, addBtn);

    shell('sales',
      h('h1', {}, 'Sales'),
      h('div', { class: 'ctabs' }, SALES_TABS.map(([k, label]) => h('a', { href: '#/clive/sales?tab=' + k, class: 'ctab' + (tab === k ? ' on' : '') }, label + ' (' + (k === 'all' ? live.length : live.filter((l) => l.stage === k).length) + ')'))),
      addForm,
      shown.length ? shown.map(cardFor) : h('p', { class: 'muted' }, 'No businesses here yet.'),
      snoozed.length ? h('section', { class: 'ccard csnoozed' }, h('h2', {}, 'Snoozed · ' + snoozed.length), snoozed.map((l) => h('div', { class: 'csnooze-row' }, h('a', { href: '#/clive/biz/' + l.id }, l.name), h('span', { class: 'muted' }, 'Back ' + fmtDate(l.snooze_until)), wakeBtn(l)))) : null);
  }
  function wakeBtn(l) { return h('button', { class: 'linkbtn', type: 'button', onclick: async (e) => { await busy(e.target, async () => { await wakeLead(l.id); go(location.hash.replace(/^#\/clive\//, '')); }); } }, 'Wake now'); }
  async function wakeLead(id) {
    const l = await q(ctx.sb.from('clive_leads').select('*').eq('id', id).single());
    await saveLead(id, { snooze_until: null, snooze_woke: true, stage: l.snoozed_from || l.stage });
    await appendLog(l, 'Back from snooze: ready to approach again');
  }
  function cardFor(l) {
    const stars = '★'.repeat(l.stars) + '☆'.repeat(5 - l.stars);
    return h('a', { class: 'ccard clink clead', href: '#/clive/biz/' + l.id },
      h('div', { class: 'cleadtop' }, h('h3', {}, l.name), h('span', { class: 'cstars' }, stars)),
      h('p', { class: 'muted' }, [l.sector, l.town, l.sites ? l.sites + ' site' + (l.sites === 1 ? '' : 's') : null].filter(Boolean).join(' · ')),
      h('div', { class: 'cbadges' },
        l.priority === 'hot' ? h('span', { class: 'cbadge hot' }, 'Hot') : l.priority === 'warm' ? h('span', { class: 'cbadge warm' }, 'Warm') : null,
        l.subject ? h('span', { class: 'cbadge' }, 'Email ready') : null,
        l.ltd === 'yes' ? h('span', { class: 'cbadge' }, 'Ltd') : null,
        l.group_data ? h('span', { class: 'cbadge' }, 'Group') : null,
        l.new_business ? h('span', { class: 'cbadge new' }, 'New business') : null,
        l.snooze_woke ? h('span', { class: 'cbadge' }, 'Back from snooze') : null,
        followUpDue(l) ? h('span', { class: 'cbadge due' }, 'Follow up due') : null),
      tracker(l, false), h('p', { class: 'cnext' }, nextStepLine(l)));
  }

  // ---------- phone only ----------
  async function pagePhone(my) {
    shell('phone', loading());
    const leads = await q(ctx.sb.from('clive_leads_scored').select('*').eq('channel', 'phone').order('score', { ascending: false }));
    if (my !== token) return;
    const live = leads.filter((l) => !isSnoozed(l) && l.stage !== 'lost');
    const done = leads.filter((l) => l.stage === 'lost' || isSnoozed(l));
    const toCall = live.filter((l) => l.stage === 'new').length, callBacks = live.filter(followUpDue).length;
    shell('phone', h('h1', {}, 'Phone only · ' + live.length),
      h('p', {}, h('span', { class: 'cbadge' }, toCall + ' to call'), ' ', h('span', { class: 'cbadge due' }, callBacks + ' call backs due')),
      h('p', { class: 'chint' }, 'UK PECR rules forbid cold marketing emails to sole traders and partnerships. Check the number against the ', h('a', { href: 'https://www.tpsservices.co.uk/', target: '_blank', rel: 'noopener' }, 'Telephone Preference Service'), ' before calling.'),
      live.length ? live.map(phoneCard) : h('p', { class: 'muted' }, 'No phone-only businesses yet.'),
      done.length ? h('section', { class: 'ccard' }, h('h2', {}, 'Finished or not now'), done.map((l) => h('div', { class: 'csnooze-row' }, h('a', { href: '#/clive/biz/' + l.id }, l.name), h('span', { class: 'muted' }, STAGE_LABEL.phone[l.stage])))) : null);
  }
  function phoneCard(l) {
    return h('div', { class: 'ccard clead' },
      h('div', { class: 'cleadtop' }, h('h3', {}, h('a', { href: '#/clive/biz/' + l.id }, l.name)), h('span', { class: 'cstars' }, '★'.repeat(l.stars) + '☆'.repeat(5 - l.stars))),
      h('p', { class: 'muted' }, [l.sector, l.sites ? l.sites + ' site' + (l.sites === 1 ? '' : 's') : null].filter(Boolean).join(' · ')),
      l.contact ? h('p', {}, h('b', {}, 'Ask for: '), l.contact + (l.contact_role ? ' (' + l.contact_role + ')' : '')) : null,
      l.phone ? h('p', {}, h('a', { class: 'cbtn small', href: 'tel:' + l.phone.replace(/[^\d+]/g, '') }, 'Call ' + l.phone), l.best_time ? h('span', { class: 'muted' }, ' · best time: ' + l.best_time) : null) : null,
      l.address ? h('p', { class: 'muted small' }, l.address) : null,
      l.call_notes ? h('p', { class: 'cnotebox' }, l.call_notes) : null,
      tracker(l, false), h('p', { class: 'cnext' }, nextStepLine(l)),
      h('div', { class: 'crow' },
        l.stage === 'new' ? h('button', { class: 'cbtn', onclick: async (e) => { await busy(e.target, () => callMade(l, false)); } }, 'Call made') : null,
        l.stage === 'new' ? h('button', { class: 'cbtn ghost', onclick: async (e) => { await busy(e.target, () => callOutcome(l, 'noanswer')); } }, 'No answer') : null,
        l.stage === 'sent' ? h('button', { class: 'cbtn', onclick: async (e) => { await busy(e.target, () => callMade(l, true)); } }, 'Called back') : null,
        l.stage !== 'new' ? h('button', { class: 'cbtn ghost', onclick: async (e) => { await busy(e.target, () => callOutcome(l, 'interested')); } }, 'Interested') : null,
        h('button', { class: 'cbtn ghost', onclick: async (e) => { if (confirm('Mark ' + l.name + ' as Do not call?')) await busy(e.target, () => optOut(l)); } }, 'Do not call')));
  }
  async function callMade(l, isBack) {
    await saveLead(l.id, { stage: 'sent', sent_at: l.sent_at || todayISO(), follow_up_due: addDays(3), follow_up_sent_at: isBack ? todayISO() : null });
    await appendLog(l, isBack ? 'Called back' : 'Call made');
    if (!isBack) await upsertContacted(l, 'called');
    go(location.hash.replace(/^#\/clive\//, ''));
  }
  async function callOutcome(l, kind) {
    if (kind === 'noanswer') { await appendLog(l, 'Called, no answer'); }
    else { await saveLead(l.id, { stage: l.stage === 'new' ? 'sent' : 'replied' }); await appendLog(l, 'Interested'); }
    go(location.hash.replace(/^#\/clive\//, ''));
  }
  async function optOut(l) {
    await saveLead(l.id, { stage: 'lost', opted_out_at: todayISO() });
    await appendLog(l, 'Opted out: asked not to be contacted');
    await upsertContacted(l, 'declined');
    go(location.hash.replace(/^#\/clive\//, ''));
  }

  // ---------- tracker / live leads ----------
  async function pageTracker(my) {
    shell('tracker', loading());
    const leads = await q(ctx.sb.from('clive_leads_scored').select('*'));
    if (my !== token) return;
    const tab = (location.hash.match(/\?ch=(\w+)/) || [, 'all'])[1];
    const live = leads.filter(isLive).filter((l) => tab === 'all' || l.channel === tab);
    const notNow = leads.filter((l) => l.stage === 'lost');
    live.sort((a, b) => (followUpDue(b) - followUpDue(a)) || (STAGE_ORDER.indexOf(b.stage) - STAGE_ORDER.indexOf(a.stage)) || (a.sent_at || '9999').localeCompare(b.sent_at || '9999'));
    shell('tracker', h('h1', {}, 'Client tracker'),
      h('div', { class: 'ctabs' }, ['all', 'email', 'phone'].map((k) => h('a', { href: '#/clive/tracker?ch=' + k, class: 'ctab' + (tab === k ? ' on' : '') }, k === 'all' ? 'All (' + leads.filter(isLive).length + ')' : k[0].toUpperCase() + k.slice(1) + ' (' + leads.filter(isLive).filter((l) => l.channel === k).length + ')'))),
      live.length ? h('div', { class: 'ctrackerlist' }, live.map((l) => h('a', { class: 'ctrow', href: '#/clive/biz/' + l.id }, h('span', { class: 'ctname' }, l.name), h('span', { class: 'muted' }, l.town || ''), tracker(l, false), h('span', { class: 'cnext' }, nextStepLine(l))))) : h('p', { class: 'muted' }, 'No live leads yet.'),
      notNow.length ? h('section', { class: 'ccard faded' }, h('h2', {}, 'Not now · ' + notNow.length), notNow.slice(0, 30).map((l) => h('div', { class: 'csnooze-row' }, h('a', { href: '#/clive/biz/' + l.id }, l.name)))) : null);
  }

  // ---------- find me clients ----------
  async function pageFind(my) {
    shell('find', loading());
    const [queue, contacted] = await Promise.all([q(ctx.sb.from('clive_research').select('*').order('at', { ascending: false })), q(ctx.sb.from('clive_contacted').select('*').order('last_at', { ascending: false }).limit(200))]);
    if (my !== token) return;
    const msg = h('div', {});
    const typeI = text('', { placeholder: 'e.g. independent gyms' }), whereI = text('', { placeholder: 'e.g. Maidstone, or anywhere in the UK' });
    const howMany = h('select', {}, [5, 10, 20].map((n) => h('option', { value: n, selected: n === 10 }, String(n))));
    const extraI = area('', { placeholder: 'e.g. multi-site only', rows: '2' });
    const queueBtn = h('button', { class: 'cbtn gold', type: 'submit' }, 'Queue research for Clive');
    const form = h('form', { class: 'ccard', onsubmit: async (e) => {
      e.preventDefault(); if (!typeI.value.trim()) return note(msg, 'err', 'Please say what type of business.');
      await busy(queueBtn, async () => {
        await q(ctx.sb.from('clive_research').insert({ sector: typeI.value.trim(), area: whereI.value.trim() || 'anywhere in the UK', count: Number(howMany.value), notes: extraI.value.trim() || null, by: ME }));
        await q(ctx.sb.from('clive_activity').insert({ log_date: todayISO(), by: ME, text: 'Queued a search: ' + [typeI.value, whereI.value, extraI.value].filter(Boolean).join(', ').slice(0, 200) }));
        typeI.value = whereI.value = extraI.value = ''; note(msg, 'ok', 'Queued for Clive'); go('find');
      });
    } }, h('h2', {}, 'Find me clients'),
      h('div', { class: 'cgrid3' }, field('Type of business', typeI), field('Where', whereI), field('How many', howMany)),
      field('Anything else', extraI), msg, queueBtn,
      h('p', { class: 'chint' }, 'Clive checks this queue automatically twice a day, at 7:36am and 7:36pm, and researches anything waiting.'));
    const search = text('', { placeholder: 'Search name, email or town', 'aria-label': 'Search contact records' });
    let contactedShown = contacted;
    const list = h('div', { class: 'ccontacted' });
    const renderList = () => { const v = search.value.toLowerCase(); contactedShown = contacted.filter((c) => !v || (c.name || '').toLowerCase().includes(v) || (c.email || '').toLowerCase().includes(v) || (c.town || '').toLowerCase().includes(v)); list.replaceChildren(...contactedShown.slice(0, 100).map((c) => h('div', { class: 'ccontact-row' }, h('b', {}, c.name || c.id), h('span', { class: 'muted' }, c.town || ''), h('span', { class: 'cbadge' }, c.status === 'found' ? 'Already found' : c.status === 'emailed' ? 'Emailed ' + fmtDate(c.sent_at) : c.status === 'called' ? 'Called ' + fmtDate(c.called_at) : 'Asked not to be contacted')))); };
    search.addEventListener('input', renderList); renderList();
    shell('find', h('h1', {}, 'Find me clients'), form,
      h('section', { class: 'ccard' }, h('h2', {}, 'Queued research'), queue.length ? queue.map((r) => h('div', { class: 'csnooze-row' }, h('span', {}, [r.sector, r.area].filter(Boolean).join(' · ')), h('span', { class: 'muted' }, r.status === 'done' ? (r.result || 'Done') : 'Waiting for next run (7:36am / 7:36pm)'))) : h('p', { class: 'muted' }, 'Nothing queued.')),
      h('section', { class: 'ccard' }, h('h2', {}, 'Contact records · ' + contacted.length), search, list));
  }

  // ---------- money / calendar (simplified for this first build) ----------
  async function pageMoney(my) {
    shell('money', loading());
    const [leads, settings] = await Promise.all([q(ctx.sb.from('clive_leads').select('stage,addons')), q(ctx.sb.from('clive_settings').select('*').eq('id', 'main').maybeSingle())]);
    if (my !== token) return;
    const addonTotal = 1499; // all four add-ons, £14.99
    const base = settings.price_pence;
    const perBiz = (base || 0) + addonTotal;
    const won = leads.filter((l) => l.stage === 'won').length;
    const live = leads.filter((l) => l.stage !== 'lost').length;
    const byStage = {}; STAGE_ORDER.forEach((s) => { byStage[s] = leads.filter((l) => l.stage === s).length; });
    const maxStage = Math.max(1, ...Object.values(byStage));
    shell('money', h('h1', {}, 'Money'),
      h('section', { class: 'ccard' }, h('h2', {}, 'Pipeline'), STAGE_ORDER.map((s) => h('div', { class: 'cpipe-row' }, h('span', { class: 'cpipe-label' }, { new: 'To approve', sent: 'Email sent', replied: 'Contact received', offer: 'Offer sent', won: 'Signed up' }[s]), svgBar(byStage[s] / maxStage * 100, 'cbarfg2'), h('b', {}, byStage[s])))),
      h('section', { class: 'ccard' }, h('h2', {}, 'If they all sign'),
        base ? h('p', {}, h('b', {}, '£' + (perBiz / 100).toFixed(2)), ' a month per business (Passport + all add-ons).') : h('p', { class: 'chint' }, 'Set the Passport price in Settings to see this figure.'),
        base ? h('p', {}, live + ' live lead' + (live === 1 ? '' : 's') + ' would be worth up to ', h('b', {}, '£' + ((perBiz * live) / 100).toFixed(2)), ' a month.') : null,
        h('p', {}, won + ' signed-up client' + (won === 1 ? '' : 's') + ' so far' + (base ? ' worth £' + ((perBiz * won) / 100).toFixed(2) + ' a month' : '') + '.')));
  }
  async function pageCalendar(my) {
    shell('calendar', loading());
    const rows = await q(ctx.sb.from('clive_activity').select('*').gte('log_date', addDays(-30)).order('at', { ascending: false }));
    if (my !== token) return;
    const byDate = {}; rows.forEach((r) => { (byDate[r.log_date] = byDate[r.log_date] || []).push(r); });
    const dates = Object.keys(byDate).sort().reverse();
    shell('calendar', h('h1', {}, 'Activity'), h('p', { class: 'chint' }, 'Last 30 days.'),
      dates.length ? dates.map((d) => h('section', { class: 'ccard' }, h('h2', {}, fmtDate(d) + ' · ' + byDate[d].length),
        byDate[d].map((r) => h('div', { class: 'cactrow' }, h('span', { class: 'muted small' }, r.at.slice(11, 16)), h('span', {}, r.by || 'Clive'), r.lead_name ? h('a', { href: r.lead_id ? '#/clive/biz/' + r.lead_id : '#' }, r.lead_name) : null, h('span', {}, r.text))))) : h('p', { class: 'muted' }, 'Nothing logged yet.'));
  }

  // ---------- settings / playbook ----------
  async function pageSettings(my) {
    shell('home', loading());
    const s = await q(ctx.sb.from('clive_settings').select('*').eq('id', 'main').maybeSingle());
    if (my !== token) return;
    const msg = h('div', {});
    const nameI = text(s.sender_name), titleI = text(s.sender_title), emailI = text(s.sender_email), phoneI = text(s.phone), webI = text(s.website);
    const priceI = text(s.price_pence ? (s.price_pence / 100).toFixed(2) : '', { placeholder: 'e.g. 29.99' });
    const sigSel = h('select', {}, h('option', { value: 'text', selected: s.sig_mode === 'text' }, 'Tremcore text signature'), h('option', { value: 'app', selected: s.sig_mode === 'app' }, 'Branded, from my mail app'));
    const brochureI = text(s.brochure_url);
    const approvedSel = h('select', {}, h('option', { value: '0', selected: !s.brochure_approved }, 'Not yet'), h('option', { value: '1', selected: !!s.brochure_approved }, 'Yes'));
    const linksSel = h('select', {}, h('option', { value: '0', selected: !s.links_in_email }, 'No'), h('option', { value: '1', selected: !!s.links_in_email }, 'Yes'));
    const saveBtn = h('button', { class: 'cbtn gold', type: 'submit' }, 'Save');
    const form = h('form', { class: 'ccard', onsubmit: async (e) => {
      e.preventDefault();
      if (brochureI.value.trim() && !/^https:\/\//.test(brochureI.value.trim())) return note(msg, 'err', 'The brochure link must start with https://');
      await busy(saveBtn, async () => {
        const pricePence = priceI.value.trim() ? Math.round(parseFloat(priceI.value.replace(/[£,]/g, '')) * 100) : null;
        await q(ctx.sb.from('clive_settings').update({ sender_name: nameI.value.trim() || null, sender_title: titleI.value.trim() || null, sender_email: emailI.value.trim() || 'info@tremcore.co.uk', phone: phoneI.value.trim() || null, website: webI.value.trim() || 'https://www.tremcore.co.uk', sig_mode: sigSel.value, price_pence: pricePence, brochure_url: brochureI.value.trim() || null, brochure_approved: approvedSel.value === '1', links_in_email: linksSel.value === '1' }).eq('id', 'main'));
        note(msg, 'ok', 'Saved');
      });
    } }, h('h2', {}, 'Email, signature and prices'),
      h('div', { class: 'cgrid3' }, field('Your name', nameI, 'e.g. The Tremcore Team'), field('Job title', titleI), field('Send from', emailI)),
      h('div', { class: 'cgrid3' }, field('Phone', phoneI), field('Website', webI), field('Passport price (£ / month, first site)', priceI)),
      field('Signature', sigSel), field('Brochure link', brochureI), field('Brochure approved for emails', approvedSel), field('Put the brochure link in the email text', linksSel),
      msg, saveBtn);
    const sigPreview = h('pre', { class: 'csig' }, signatureText(Object.assign({}, s)));
    shell('home', h('h1', {}, 'Settings'),
      h('section', { class: 'ccard' }, h('h2', {}, 'Signature preview'), sigPreview, copyBtn('Copy signature', () => sigPreview.textContent)),
      form,
      h('p', {}, h('a', { href: '#/clive/settings/playbook' }, 'Marketing playbook')),
      h('p', {}, h('button', { class: 'linkbtn', type: 'button', onclick: switchUser }, 'Switch user (currently ' + ME + ')')));
  }

  const PLAY = [
    ['Cafés and coffee shops', 'Food hygiene, gas and electrical certificates, fire risk assessment; often one harried owner doing compliance at 11pm.', 'Mention their specific food hygiene rating if known.', ['talks', 'posters'], '"We already use a checklist" → "Tremcore keeps the checklist, the certificates and the renewal dates in one place, and reads the dates off the certificate for you."', 'Mid-morning, after the breakfast rush'],
    ['Pubs and inns', 'Premises licence, fire risk assessment, gas safety, PAT testing, often multiple part-time staff.', 'Mention the DPS or licensee by name if known.', ['talks', 'clock', 'posters'], '"Our brewery handles that" → "Tenants are still responsible for their own certificates and renewal dates — Tremcore just makes sure nothing is missed."', 'Early afternoon, before service'],
    ['Tanning salons', 'Sunbed licensing, PAT testing, fire safety; often sole traders.', 'Mention the local licensing requirement.', ['posters'], '"It\'s just me" → "Even a one-person business needs its fire risk assessment and PAT testing kept current — Tremcore reminds you before anything lapses."', 'Mid-morning'],
    ['Tattoo studios', 'Special treatment licence, autoclave testing, fire safety.', 'Mention the special treatment licence by name.', ['posters'], '"We\'re inspected anyway" → "Tremcore keeps the paperwork the inspector asks for in one place, ready to show."', 'Early afternoon'],
    ['Gyms', 'Fire risk assessment, PAT testing, equipment servicing records, first aid; often several sites.', 'Mention number of sites if more than one.', ['talks', 'clock', 'reviews'], '"We use a franchise system already" → "Tremcore sits alongside that for the compliance side specifically — certificates, dates and reminders."', 'Mid-morning, before the lunch rush'],
    ['Hair and beauty salons', 'Special treatment licence (some treatments), PAT testing, fire safety, often several self-employed chairs.', 'Mention the number of chairs or staff if known.', ['talks', 'reviews', 'posters'], '"Each stylist is self-employed" → "The salon itself still needs its own certificates and renewal dates kept current."', 'Mid-morning, between appointments']
  ];
  async function pagePlaybook(my) {
    shell('home', h('h1', {}, 'Marketing playbook'),
      PLAY.map(([name, load, hook, addons, obj, when]) => h('section', { class: 'ccard' },
        h('h2', {}, name), h('p', {}, h('b', {}, 'Compliance load: '), load), h('p', {}, h('b', {}, 'How to open: '), hook),
        h('p', {}, h('b', {}, 'Add-ons to suggest: '), addons.map((a) => ADDON_LABEL[a]).join(', ')),
        h('p', {}, h('b', {}, 'Common objection: '), obj), h('p', {}, h('b', {}, 'Best time to call: '), when))));
  }

  // ---------- business page ----------
  async function pageBusiness(my, id) {
    shell('sales', loading());
    const l = await q(ctx.sb.from('clive_leads_scored').select('*').eq('id', id).single());
    if (my !== token) return;
    const msg = h('div', { id: 'biz-msg' });
    const sections = [h('div', { class: 'ccard' }, h('div', { class: 'cleadtop' }, h('h1', {}, l.name), h('span', { class: 'cstars' }, '★'.repeat(l.stars) + '☆'.repeat(5 - l.stars))),
      tracker(l, true), h('p', { class: 'cnext' }, nextStepLine(l)),
      stageSelect(l))];

    if (l.channel === 'phone') sections.push(callCard(l, msg));
    if (l.group_data) sections.push(groupCard(l));
    sections.push(contactCard(l));
    sections.push(h('section', { class: 'ccard' },
      l.facts && l.facts.length ? h('div', {}, h('h2', {}, 'What Clive found'), h('ul', {}, l.facts.map((f) => h('li', {}, f)))) : null,
      l.angle ? h('div', {}, h('h2', {}, 'Why they need the Passport'), h('p', {}, l.angle), l.addons && l.addons.length ? h('p', { class: 'muted' }, 'Suggested add-ons: ' + l.addons.map((a) => ADDON_LABEL[a] || a).join(', ')) : null) : null,
      l.approach && l.approach.length ? h('div', {}, h('h2', {}, 'How to approach'), h('ol', {}, l.approach.map((s) => h('li', {}, s)))) : null));

    if (l.channel === 'email') {
      if (l.sent_at) sections.push(followUpCard(l, msg));
      if (!l.sent_at && (l.subject || l.body)) sections.push(emailCard(l, msg));
    }
    sections.push(scoreCard(l, msg));
    sections.push(notesCard(l, msg));
    sections.push(editAndRemove(l, msg));

    // Desktop only (style.css, min-width:960px): lets these cards flow into two columns instead of one long
    // scrolling strip, since there's no reason for them to read top-to-bottom on a wide screen.
    shell('sales', h('div', { class: 'cbizgrid' }, msg, ...sections));
  }

  function stageSelect(l) {
    const labels = STAGE_LABEL[l.channel];
    const sel = h('select', { 'aria-label': 'Stage' }, Object.entries(labels).map(([k, lab]) => h('option', { value: k, selected: k === l.stage }, lab)));
    sel.addEventListener('change', async () => {
      const was = l.stage; const now = sel.value;
      if (!confirm('Move to "' + labels[now] + '"?')) { sel.value = was; return; }
      await saveLead(l.id, { stage: now });
      await appendLog(l, 'Moved to ' + labels[now] + ' (asked Clive)');
      go('biz/' + l.id);
    });
    return field('Stage', sel);
  }
  function groupCard(l) {
    const g = l.group_data || {};
    return h('section', { class: 'ccard' }, h('h2', {}, 'Group: ' + (g.owner || 'Linked businesses')), g.summary ? h('p', {}, g.summary) : null,
      (g.companies || []).length ? h('div', {}, h('h3', {}, 'Companies'), (g.companies || []).map((c) => h('p', {}, h('a', { href: 'https://find-and-update.company-information.service.gov.uk/company/' + (c.number || ''), target: '_blank', rel: 'noopener' }, c.name), ' ', h('span', { class: 'cbadge ' + (c.status === 'Active' ? '' : 'faded') }, c.status), ' — ' + (c.what || '')))) : null,
      (g.venues || []).length ? h('div', {}, h('h3', {}, 'Venues'), (g.venues || []).map((v) => h('p', {}, v.name + (v.address ? ', ' + v.address : ''), ' ', h('span', { class: 'cbadge ' + (v.status === 'confirmed' ? '' : 'faded') }, v.status)))) : null);
  }
  function contactCard(l) {
    return h('section', { class: 'ccard' }, h('h2', {}, 'Contact'),
      l.contact ? h('p', {}, h('b', {}, 'Ask for: '), l.contact + (l.contact_role ? ' (' + l.contact_role + ')' : '')) : null,
      l.email ? h('p', {}, h('a', { href: 'mailto:' + firstEmail(l.email) }, l.email), ' ', copyBtn('Copy', () => l.email)) : null,
      l.phone ? h('p', {}, h('a', { href: 'tel:' + l.phone.replace(/[^\d+]/g, '') }, l.phone)) : null,
      h('p', {}, h('b', {}, 'Limited company: '), l.ltd === 'yes' ? (l.company || 'Confirmed') : l.ltd === 'no' ? (l.legal_status || 'Not a limited company') : h('span', {}, 'Not checked yet ', h('a', { href: 'https://find-and-update.company-information.service.gov.uk/search?q=' + encodeURIComponent(l.name), target: '_blank', rel: 'noopener' }, 'Check Companies House'))));
  }
  function callCard(l, msg) {
    const notes = area(l.call_notes, { rows: '4' });
    const saveBtn = h('button', { class: 'cbtn small', type: 'button', onclick: async (e) => { await busy(e.target, async () => { await saveLead(l.id, { call_notes: notes.value.trim() }); note(msg, 'ok', 'Saved'); }); } }, 'Save notes');
    return h('section', { class: 'ccard' }, h('h2', {}, 'Phone only'),
      l.leaseholder ? h('p', { class: 'muted small' }, l.leaseholder) : null,
      l.best_time ? h('p', {}, h('b', {}, 'Best time to call: '), l.best_time) : null,
      l.alt_phone ? h('p', {}, h('b', {}, 'Other number: '), l.alt_phone) : null,
      l.call_script ? h('section', {}, h('h3', {}, 'What to say'), h('p', { class: 'cnotebox' }, l.call_script), copyBtn('Copy script', () => l.call_script)) : null,
      field('Call notes', notes), saveBtn,
      h('p', { class: 'chint' }, 'Check the number against the ', h('a', { href: 'https://www.tpsservices.co.uk/', target: '_blank', rel: 'noopener' }, 'Telephone Preference Service'), ' before calling.'));
  }
  function emailCard(l, msg) {
    const subjI = text(l.subject), bodyI = area(l.body, { rows: '10' });
    const hook = hookCheck(bodyI.value, l);
    const hookBox = h('p', { class: hook.ok ? 'msg ok' : 'msg warn' }, hook.ok ? '✓ Personal touch: mentions ' + hook.mention : 'Sounds generic. This email doesn’t mention anything specific about ' + l.name + '.');
    const editing = { on: false };
    const approveBtn = h('button', { class: 'cbtn gold', type: 'button', onclick: async () => { await doApprove(l, subjI.value, bodyI.value, msg, false); } }, 'Approve & send');
    const editBtn = h('button', { class: 'cbtn ghost', type: 'button', onclick: async (e) => { await busy(e.target, async () => { await saveLead(l.id, { subject: subjI.value.trim(), body: bodyI.value.trim() }); note(msg, 'ok', 'Saved'); }); } }, 'Save edit');
    return h('section', { class: 'ccard' }, h('h2', {}, l.sent_at ? 'First email (sent ' + fmtDate(l.sent_at) + ')' : 'Suggested email'),
      h('div', { class: 'crow' }, copyBtn('Copy subject', () => subjI.value), copyBtn('Copy email', () => bodyI.value)),
      !l.ltd || l.ltd === 'check' ? h('p', { class: 'msg warn' }, 'Quick check needed: limited company not confirmed yet. ', h('a', { href: 'https://find-and-update.company-information.service.gov.uk/search?q=' + encodeURIComponent(l.name), target: '_blank', rel: 'noopener' }, 'Check Companies House'), ', or approve anyway if you\'re sure.') : null,
      hookBox, field('Subject', subjI), field('Email', bodyI), h('div', { class: 'crow' }, approveBtn, editBtn));
  }
  async function doApprove(l, subject, body, msg, isFollowUp) {
    // Excludes this lead's own contact record, made the moment it was added, or it would always flag itself here.
    if (!l.sent_at) {
      const dup = await q(ctx.sb.rpc('clive_is_duplicate', { p_email: firstEmail(l.email), p_name: l.name, p_town: l.town || '', p_exclude_lead_id: l.id }));
      if (dup && !confirm('Already in your records as contacted before. Send anyway?')) return;
    }
    const s = await q(ctx.sb.from('clive_settings').select('*').eq('id', 'main').maybeSingle());
    const sig = s.sig_mode === 'text' ? '\n\n' + signatureText(s) : '';
    const brochureLine = s.brochure_approved && s.links_in_email && s.brochure_url ? '\n\n' + s.brochure_url : '';
    window.open(gmailLink(firstEmail(l.email), subject, body + brochureLine + sig), '_blank', 'noopener');
    const ok = confirm('Opened Gmail with the email ready. Click OK once you’ve sent it, or Cancel if you haven’t yet.');
    if (!ok) return;
    if (isFollowUp) { await saveLead(l.id, { follow_up_sent_at: todayISO(), follow_subject: subject, follow_body: body }); await appendLog(l, 'Follow-up sent: ' + subject); }
    else {
      const fu = standardFollowUp(l);
      await saveLead(l.id, { stage: 'sent', sent_at: todayISO(), follow_up_due: addDays(4), subject, body, follow_subject: fu.subject, follow_body: fu.body });
      await appendLog(l, 'Email sent: ' + subject);
      await upsertContacted(l, 'emailed');
    }
    go('biz/' + l.id);
  }
  function followUpCard(l, msg) {
    const skip = notNeeded(l);
    if (skip && !l.follow_up_sent_at) return h('section', { class: 'ccard' }, h('h2', {}, 'Follow-up email'), h('p', { class: 'muted' }, 'Not needed: they replied before a follow-up.'));
    if (l.follow_up_sent_at) return null;
    const subjI = text(l.follow_subject), bodyI = area(l.follow_body, { rows: '6' });
    const due = l.follow_up_due && l.follow_up_due <= todayISO();
    const approveBtn = h('button', { class: 'cbtn gold', type: 'button', onclick: async () => { await doApprove(l, subjI.value, bodyI.value, msg, true); } }, 'Approve & send follow-up');
    return h('section', { class: 'ccard' }, h('h2', {}, 'Follow-up email'), h('span', { class: 'cbadge ' + (due ? 'due' : '') }, due ? 'Due now' : 'Ready · send ' + fmtDate(l.follow_up_due) + ' if no reply'),
      h('div', { class: 'crow' }, copyBtn('Copy subject', () => subjI.value), copyBtn('Copy email', () => bodyI.value)),
      field('Subject', subjI), field('Email', bodyI), approveBtn);
  }
  function scoreCard(l, msg) {
    const stars = '★'.repeat(l.stars) + '☆'.repeat(5 - l.stars);
    if (isSnoozed(l)) return h('section', { class: 'ccard' }, h('h2', {}, 'Lead score: ' + stars), h('p', { class: 'msg ok' }, 'Snoozed until ' + fmtDate(l.snooze_until)),
      h('button', { class: 'cbtn', type: 'button', onclick: async (e) => { await busy(e.target, async () => { await wakeLead(l.id); go('biz/' + l.id); }); } }, 'Wake now'));
    const sel = h('select', {}, [[1, '1 month'], [3, '3 months'], [6, '6 months'], [12, '12 months']].map(([n, lab]) => h('option', { value: n, selected: n === 3 }, lab)));
    const snoozeBtn = h('button', { class: 'cbtn ghost', type: 'button', onclick: async (e) => { await busy(e.target, async () => {
      await saveLead(l.id, { snooze_until: addMonths(Number(sel.value)), snoozed_from: l.stage, snooze_woke: false });
      await appendLog(l, 'Not now: snooze ' + sel.value + ' month' + (sel.value === '1' ? '' : 's'));
      go(location.hash.replace(/^#\/clive\//, ''));
    }); } }, 'Snooze');
    return h('section', { class: 'ccard' }, h('h2', {}, 'Lead score: ' + stars + ' (' + l.score + '/100)'),
      !l.opted_out_at && l.stage !== 'lost' ? h('div', { class: 'crow' }, sel, snoozeBtn) : null);
  }
  const PHONE_QUICK = [['called', 'Called, no answer'], ['interested', 'Interested'], ['offer', 'Offer sent'], ['won', 'Signed up'], ['lost', 'Not interested'], ['optout', 'Opted out']];
  const EMAIL_QUICK = [['replied', 'They replied'], ['offer', 'Offer sent'], ['won', 'Signed up'], ['lost', 'Not interested'], ['optout', 'Opted out']];
  function notesCard(l, msg) {
    const quick = l.channel === 'phone' ? PHONE_QUICK : EMAIL_QUICK;
    const noteI = area('', { placeholder: 'Type a note…' });
    const saveNote = h('button', { class: 'cbtn small', type: 'button', onclick: async (e) => { await busy(e.target, async () => {
      const v = noteI.value.trim(); if (!v) return;
      const foundEmail = (v.match(EMAIL) || [])[0];
      if (foundEmail && !l.email) await saveLead(l.id, { email: foundEmail });
      await appendLog(l, 'Note: ' + v); noteI.value = ''; go('biz/' + l.id);
    }); } }, 'Save note');
    const doQuick = async (key) => {
      if (key === 'optout') return optOut(l);
      if (key === 'lost') { await saveLead(l.id, { stage: 'lost' }); await appendLog(l, 'Moved to Not now'); }
      else if (key === 'replied') { await saveLead(l.id, { stage: 'replied' }); await appendLog(l, 'They replied'); }
      else if (key === 'interested') { await saveLead(l.id, { stage: 'replied' }); await appendLog(l, 'Interested'); }
      else if (key === 'called') { await appendLog(l, 'Called, no answer'); }
      else if (key === 'offer') { await saveLead(l.id, { stage: 'offer' }); await appendLog(l, 'Offer sent'); }
      else if (key === 'won') { await saveLead(l.id, { stage: 'won' }); await appendLog(l, 'Signed up'); }
      go('biz/' + l.id);
    };
    return h('section', { class: 'ccard' }, h('h2', {}, 'Your notes'),
      h('div', { class: 'crow' }, quick.map(([k, lab]) => chip(lab, async (e) => { await busy(e.target, () => doQuick(k)); })), chip('Not now: snooze', () => { document.getElementById('biz-msg').scrollIntoView(); })),
      noteI, saveNote,
      h('h3', {}, 'Activity'), (Array.isArray(l.log) ? l.log : []).slice().reverse().map((e) => h('p', { class: 'cactrow' }, h('span', { class: 'muted small' }, e.at), ' ', h('b', {}, e.by || 'Clive'), ' — ' + e.text)));
  }
  function editAndRemove(l, msg) {
    const edit = h('button', { class: 'linkbtn', type: 'button', onclick: () => { form.hidden = !form.hidden; } }, 'Edit contact details');
    const cN = text(l.contact), eN = text(l.email), pN = text(l.phone), tN = text(l.town);
    const saveBtn = h('button', { class: 'cbtn small', type: 'button', onclick: async (e) => { await busy(e.target, async () => { await saveLead(l.id, { contact: cN.value.trim() || null, email: eN.value.trim() || null, phone: pN.value.trim() || null, town: tN.value.trim() || null }); go('biz/' + l.id); }); } }, 'Save');
    const form = h('div', { hidden: true, class: 'cgrid3' }, field('Contact', cN), field('Email', eN), field('Phone', pN), field('Town', tN), saveBtn);
    const removeBtn = h('button', { class: 'linkbtn', type: 'button', onclick: async (e) => { if (confirm('Remove ' + l.name + ' from the pipeline? This cannot be undone here (the contact record stays, so it is never approached again).')) { await busy(e.target, async () => { await appendLog(l, 'Removed this business from the pipeline'); await q(ctx.sb.from('clive_leads').delete().eq('id', l.id)); go('sales'); }); } } }, 'Remove business');
    return h('section', { class: 'ccard' }, edit, form, h('p', {}, removeBtn));
  }

  window.TCClive = {
    mount(c) { ctx = c; },
    async go() { await route(); }
  };
})();
