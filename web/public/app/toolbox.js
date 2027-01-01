// Toolbox Talks (a paid add-on): the library, running a talk with on-screen signatures, saved records with a PDF, and the company's own talks.
// This only decides what to SHOW. The database decides who may read or write, and records can never be changed or deleted by a client.
(function () {
  'use strict';
  const CATS = ['Health & Safety', 'Fire Safety', 'Wellbeing', 'Workplace Responsibilities', 'Industry Specific'];
  const NOTE = 'General guidance for team briefings. It does not replace your own risk assessments, procedures or professional advice, and it needs professional review before you rely on it.';
  const SIG_W = 1000, SIG_H = 400;   // signatures are stored as strokes on a 1000 x 400 grid
  const NS = 'http://www.w3.org/2000/svg';

  function open(api, note) {
    const { sb, h, ctx } = api;
    let talks = [], cat = 'all', loadError = false;
    const rights = () => api.rights();
    const lines = (t) => String(t || '').split('\n').map((x) => x.trim()).filter(Boolean);

    function sigSvg(strokes) {
      const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 ' + SIG_W + ' ' + SIG_H); s.setAttribute('class', 'sigsvg'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', 'Signature');
      for (const st of strokes || []) {
        if (!Array.isArray(st) || !st.length) continue;
        const p = document.createElementNS(NS, st.length === 1 ? 'circle' : 'polyline');
        if (st.length === 1) { p.setAttribute('cx', st[0][0]); p.setAttribute('cy', st[0][1]); p.setAttribute('r', 4); p.setAttribute('class', 'sigdot'); }
        else { p.setAttribute('points', st.map((q) => q[0] + ',' + q[1]).join(' ')); p.setAttribute('fill', 'none'); p.setAttribute('class', 'sigline'); }
        s.append(p);
      }
      return s;
    }

    async function load() {
      const r = await sb.from('toolbox_talks').select('id,company_id,code,category,title,summary,points,discuss,minutes,sort').order('sort');
      loadError = !!r.error; talks = (r.data || []).slice();
    }

    // ---------- library ----------
    async function viewLibrary(msg) {
      api.page('form', h('div', { class: 'card' }, h('p', { class: 'muted center' }, 'Loading…')));
      await load();
      const own = talks.filter((t) => t.company_id), core = talks.filter((t) => !t.company_id);
      const shown = (cat === 'all' ? talks : talks.filter((t) => t.category === cat)).slice().sort((a, b) => (b.company_id ? 1 : 0) - (a.company_id ? 1 : 0) || (a.sort - b.sort) || a.title.localeCompare(b.title));
      const chip = (k, l, n) => h('button', { class: 'chip', type: 'button', 'data-cat': k, 'aria-pressed': String(cat === k), onclick: () => { cat = k; viewLibrary(); } }, l + ' (' + n + ')');
      const row = (t) => h('button', { class: 'talkrow', type: 'button', 'data-talk': t.id, onclick: () => viewTalk(t) },
        h('span', { class: 'ttitle' }, t.title), h('span', { class: 'muted small' }, t.category + ' · ' + t.minutes + ' min'), t.company_id ? h('span', { class: 'tag green' }, 'Your own') : null);
      api.page('form', h('div', { class: 'card' }, api.backTo('Back to home'), h('div', { class: 'titlerow' }, h('h1', {}, 'Toolbox Talks'),
        h('div', { class: 'btnrow' }, h('button', { class: 'btn small ghost', id: 'tb-records', type: 'button', onclick: () => viewRecords() }, 'Records'), h('button', { class: 'btn small ghost', id: 'tb-people', type: 'button', onclick: () => api.openPeople(api.site() !== 'all' ? api.site() : null) }, 'People'), api.isHead() ? h('button', { class: 'btn small ghost', id: 'tb-own', type: 'button', onclick: () => viewOwn() }, 'My own talks') : null)),
        msg ? h('div', { class: 'msg ok', role: 'status' }, msg) : null, loadError ? h('div', { class: 'msg err', role: 'alert' }, 'Sorry, we could not load the talks. Please refresh the page.') : null,
        h('p', { class: 'muted' }, core.length + ' ready-made talks' + (own.length ? ' and ' + own.length + ' of your own' : '') + '. Pick one, run it with your team, and have everyone sign on screen. Each talk is saved as a record you can download as a PDF.'),
        h('div', { class: 'chips', role: 'group', 'aria-label': 'Categories' }, chip('all', 'All', talks.length), ...CATS.map((c) => chip(c, c, talks.filter((t) => t.category === c).length))),
        ...(shown.length ? shown.map(row) : [h('p', { class: 'muted' }, 'No talks in this category.')]),
        h('p', { class: 'muted small' }, NOTE)));
    }

    function viewTalk(t) {
      api.page('form', h('div', { class: 'card form', 'data-talk-page': t.id }, api.back('Back to all talks', () => viewLibrary()),
        h('h1', {}, t.title), h('p', { class: 'muted' }, t.category + ' · about ' + t.minutes + ' minutes' + (t.company_id ? ' · your own talk' : '')),
        t.summary ? h('p', {}, t.summary) : null,
        h('h2', {}, 'Key points'), h('ul', { class: 'points' }, ...(t.points || []).map((p) => h('li', {}, p))),
        (t.discuss || []).length ? [h('h2', {}, 'Talk about it together'), h('ul', { class: 'points' }, ...t.discuss.map((p) => h('li', {}, p)))] : null,
        rights().can_edit ? h('button', { class: 'btn', id: 'tb-deliver', type: 'button', onclick: () => viewDeliver(t) }, 'Run this talk and collect signatures') : h('p', { class: 'muted' }, 'You can read the talk, but only users who can edit the passport can record one.'),
        h('p', { class: 'muted small' }, NOTE)));
    }

    // ---------- running a talk: choose who attended from the people list, then each signs on screen ----------
    async function viewDeliver(t) {
      const props = api.props();
      const st = { site: api.site() !== 'all' ? api.site() : (props[0] || {}).id, date: new Date().toISOString().slice(0, 10), presenter: (ctx.req && ctx.req.full_name) || '', notes: '', picked: new Map(), signing: null, roster: [] };
      const box = h('div', {});
      async function loadRoster() {
        const r = await sb.from('staff_members').select('id,full_name,job_title,active').eq('property_id', st.site).order('full_name');
        st.roster = ((r && r.data) || []).filter((m) => m.active);
      }
      function render() {
        box.replaceChildren();
        const sel = props.length > 1 ? [h('label', { for: 'd-site' }, 'Site'), h('select', { id: 'd-site', onchange: async (e) => { st.site = e.target.value; st.picked = new Map(); st.signing = null; await loadRoster(); render(); } }, ...props.map((p) => h('option', { value: p.id, selected: p.id === st.site }, p.name)))] : null;
        const date = h('input', { id: 'd-date', type: 'date', value: st.date, oninput: (e) => { st.date = e.target.value; } });
        const pres = window.TCFormat.tidyBox(h('input', { id: 'd-presenter', maxlength: '120', value: st.presenter, autocomplete: 'off', oninput: (e) => { st.presenter = e.target.value; } }));
        const notes = h('textarea', { id: 'd-notes', rows: '2', maxlength: '2000', oninput: (e) => { st.notes = e.target.value; } }, st.notes);
        const pick = (m, on) => { if (on) st.picked.set(m.id, { name: m.full_name, strokes: (st.picked.get(m.id) || {}).strokes || null }); else { st.picked.delete(m.id); if (st.signing === m.id) st.signing = null; } render(); };
        const roster = st.roster.map((m) => h('label', { class: 'check pickrow' }, h('input', { type: 'checkbox', 'data-pick': m.id, checked: st.picked.has(m.id), onchange: (e) => pick(m, e.target.checked) }),
          h('span', {}, m.full_name, m.job_title ? h('span', { class: 'muted small' }, ' · ' + m.job_title) : null)));
        const all = h('button', { class: 'linkbtn', id: 'd-all', type: 'button', onclick: () => { st.roster.forEach((m) => { if (!st.picked.has(m.id)) st.picked.set(m.id, { name: m.full_name, strokes: null }); }); render(); } }, 'Select everyone');
        const none = h('button', { class: 'linkbtn', id: 'd-none', type: 'button', onclick: () => { st.picked = new Map(); st.signing = null; render(); } }, 'Clear');
        const nm = window.TCFormat.tidyBox(h('input', { id: 'd-name', maxlength: '120', autocomplete: 'off', placeholder: 'Name of someone not on the list' }));
        const addPerson = async () => {
          const v = window.TCFormat.cap(nm.value.trim()); if (!v) return;
          const r = await sb.from('staff_members').insert({ property_id: st.site, full_name: v }).select().single();
          if (r.error || !r.data) return ctx.message(box, 'err', 'Sorry, that person could not be added.');
          await loadRoster(); const m = st.roster.find((x) => x.id === r.data.id) || r.data; st.picked.set(m.id, { name: m.full_name, strokes: null }); render();
        };
        nm.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPerson(); } });
        const people = [...st.picked.entries()];
        const prow = ([id, p]) => h('div', { class: 'econ', 'data-person': id },
          h('span', {}, h('strong', {}, p.name)), p.strokes ? h('span', { class: 'sigwrap' }, sigSvg(p.strokes)) : null,
          h('span', { class: 'rowtools' }, h('button', { class: 'btn small' + (p.strokes ? ' ghost' : ''), type: 'button', 'data-sign': id, onclick: () => { st.signing = id; render(); } }, p.strokes ? 'Sign again' : 'Sign')));
        const save = h('button', { class: 'btn', id: 'd-save', type: 'button', onclick: (e) => ctx.busy(e.target, async () => {
          if (!st.site) return ctx.message(box, 'err', 'Please choose a site.');
          if (!st.presenter.trim()) return ctx.message(box, 'err', 'Please enter who is giving the talk.');
          if (!people.length) return ctx.message(box, 'err', 'Choose at least one person who attended.');
          if (people.some(([, p]) => !p.strokes)) return ctx.message(box, 'err', 'Everyone chosen needs to sign before you save the record.');
          const r = await sb.rpc('record_talk', { p_property: st.site, p_talk: t.id, p_date: st.date || null, p_presenter: window.TCFormat.cap(st.presenter.trim()), p_notes: st.notes.trim(), p_attendees: people.map(([, p]) => ({ name: p.name, signature: p.strokes })) });
          if (r.error) return ctx.message(box, 'err', 'Sorry, the record did not save. You may not have permission, or the add-on may have stopped.');
          viewRecord(r.data, 'Record saved. Everyone who signed is on it.');
        }) }, 'Save record');
        const cur = st.signing != null ? st.picked.get(st.signing) : null;
        const pad = cur ? signPad(cur.name, (strokes) => { cur.strokes = strokes; st.signing = null; render(); }, () => { st.signing = null; render(); }) : null;
        api.page('form', h('div', { class: 'card form', 'data-deliver': t.id }, api.back('Back to the talk', () => viewTalk(t)),
          h('h1', {}, t.title), h('p', { class: 'muted' }, 'Read the key points together, tick who attended, then ask each person to sign on the screen.'),
          sel, h('label', { for: 'd-date' }, 'Date'), date, h('label', { for: 'd-presenter' }, 'Given by'), pres, h('label', { for: 'd-notes' }, 'Notes (optional)'), notes,
          h('h2', {}, 'Who attended'),
          roster.length ? [h('div', { class: 'btnrow' }, all, none), h('div', { class: 'checklist' }, ...roster)] : h('p', { class: 'muted' }, 'Nobody is on the people list for this site yet. Add them below, or use People on the talks page.'),
          !pad ? [nm, h('button', { class: 'btn small ghost', id: 'd-add', type: 'button', onclick: addPerson }, 'Add to list and tick')] : null,
          people.length ? h('h2', {}, 'Signatures (' + people.filter(([, p]) => p.strokes).length + ' of ' + people.length + ')') : null, ...people.map(prow),
          pad, !pad ? save : null, box));
      }
      await loadRoster(); render();
    }

    // A signing box: draw with a finger, stylus or mouse.
    function signPad(name, onSave, onCancel) {
      const strokes = []; let cur = null;
      const cv = h('canvas', { class: 'sigpad', id: 'sigpad', width: '600', height: '240', 'aria-label': 'Sign here' });
      const g = cv.getContext('2d');
      const paint = () => { g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, 600, 240); g.strokeStyle = '#f4efe2'; g.lineWidth = 3; g.lineCap = 'round'; g.lineJoin = 'round';
        for (const s of strokes) { g.beginPath(); s.forEach((p, i) => { const x = p[0] * 0.6, y = p[1] * 0.6; if (i) g.lineTo(x, y); else g.moveTo(x, y); }); if (s.length === 1) g.lineTo(s[0][0] * 0.6 + 0.1, s[0][1] * 0.6); g.stroke(); } };
      const at = (e) => { const b = cv.getBoundingClientRect(); return [Math.round(Math.min(Math.max((e.clientX - b.left) / b.width, 0), 1) * SIG_W), Math.round(Math.min(Math.max((e.clientY - b.top) / b.height, 0), 1) * SIG_H)]; };
      cv.addEventListener('pointerdown', (e) => { e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch { /* ignore */ } cur = [at(e)]; strokes.push(cur); paint(); });
      cv.addEventListener('pointermove', (e) => { if (!cur) return; if (cur.length < 500) cur.push(at(e)); paint(); });
      const end = () => { cur = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
      paint();
      const err = h('div', {});
      return h('div', { class: 'sigbox' }, h('h2', {}, 'Signature: ' + name), h('p', { class: 'muted small' }, 'Sign inside the box to confirm you attended this talk and understood it.'), cv, err,
        h('div', { class: 'btnrow' }, h('button', { class: 'btn small', id: 'sig-save', type: 'button', onclick: () => {
          const use = strokes.filter((s) => s.length).slice(0, 50);
          if (!use.length) return ctx.message(err, 'err', 'Please sign in the box first.');
          onSave(use);
        } }, 'Use this signature'), h('button', { class: 'btn small ghost', id: 'sig-clear', type: 'button', onclick: () => { strokes.length = 0; paint(); } }, 'Clear'),
        h('button', { class: 'btn small ghost', type: 'button', onclick: onCancel }, 'Cancel')));
    }

    // ---------- records ----------
    async function viewRecords(msg) {
      api.page('form', h('div', { class: 'card' }, h('p', { class: 'muted center' }, 'Loading…')));
      const [sr, ar] = await Promise.all([sb.from('talk_sessions').select('id,property_id,talk_title,talk_category,delivered_on,presenter').order('delivered_on', { ascending: false }).limit(200), sb.from('talk_attendees').select('session_id')]);
      const sessions = (sr && sr.data) || [], count = {}; ((ar && ar.data) || []).forEach((a) => { count[a.session_id] = (count[a.session_id] || 0) + 1; });
      const multi = api.props().length > 1;
      const row = (s) => h('button', { class: 'talkrow', type: 'button', 'data-record': s.id, onclick: () => viewRecord(s.id) },
        h('span', { class: 'ttitle' }, s.talk_title), h('span', { class: 'muted small' }, api.shortDate(s.delivered_on) + (multi ? ' · ' + api.siteName(s.property_id) : '') + ' · ' + (count[s.id] || 0) + (count[s.id] === 1 ? ' person' : ' people') + ' · ' + s.presenter));
      api.page('form', h('div', { class: 'card' }, api.back('Back to all talks', () => viewLibrary()), h('h1', {}, 'Talk records'),
        msg ? h('div', { class: 'msg ok', role: 'status' }, msg) : null,
        h('p', { class: 'muted' }, 'Every talk you have run, with who attended and their signatures. Records cannot be changed or deleted.'),
        ...(sessions.length ? sessions.map(row) : [h('p', { class: 'muted' }, 'No talks recorded yet.')])));
    }

    async function viewRecord(id, msg) {
      api.page('form', h('div', { class: 'card' }, h('p', { class: 'muted center' }, 'Loading…')));
      const [sr, ar] = await Promise.all([sb.from('talk_sessions').select('*').eq('id', id).maybeSingle(), sb.from('talk_attendees').select('*').eq('session_id', id).order('signed_at')]);
      const s = sr && sr.data;
      if (!s) return viewRecords();
      const people = (ar && ar.data) || [];
      const when = (x) => new Date(x).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      const pdfMsg = h('div', {});
      const pdf = h('button', { class: 'btn', id: 'rec-pdf', type: 'button', onclick: async () => {
        const co = api.companyName();
        const bytes = window.TCPdf.build({ brand: true, title: 'Toolbox Talk Record', subtitle: (co ? co + ' - ' : '') + api.siteName(s.property_id), footer: 'Tremcore Compliance Passport',
          blocks: [{ h: s.talk_title }, { kv: ['Category', s.talk_category || ''] }, { kv: ['Date', api.shortDate(s.delivered_on)] }, { kv: ['Site', api.siteName(s.property_id)] }, { kv: ['Given by', s.presenter] },
            s.notes ? { kv: ['Notes', s.notes] } : { gap: 0 },
            { h: 'Key points covered' }, ...(s.talk_points || []).map((p) => ({ li: p })),
            { h: 'Attendance and signatures (' + people.length + ')' }, { p: 'Each person listed signed on screen to confirm they attended this talk and understood it.' }, { gap: 4 },
            ...people.map((p) => ({ sig: { name: p.full_name, when: 'Signed ' + when(p.signed_at), strokes: p.signature } })),
            { gap: 10 }, { small: 'Talk content is general guidance and does not replace your own risk assessments or professional advice.' }] });
        const name = 'toolbox-talk-' + s.delivered_on + '-' + s.talk_title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) + '.pdf';
        const ok = await window.TCNative.savePdf(name, bytes);
        if (!ok) api.ctx.message(pdfMsg, 'err', 'Sorry, that did not work. Please try again.');
      } }, 'Download PDF');
      api.page('form', h('div', { class: 'card form', 'data-record-page': id }, api.back('Back to records', () => viewRecords()),
        h('h1', {}, s.talk_title), msg ? h('div', { class: 'msg ok', role: 'status' }, msg) : null,
        h('div', { class: 'kv' }, h('span', {}, 'Date'), h('span', {}, api.shortDate(s.delivered_on))), h('div', { class: 'kv' }, h('span', {}, 'Site'), h('span', {}, api.siteName(s.property_id))),
        h('div', { class: 'kv' }, h('span', {}, 'Given by'), h('span', {}, s.presenter)), s.notes ? h('div', { class: 'kv' }, h('span', {}, 'Notes'), h('span', {}, s.notes)) : null,
        h('h2', {}, 'Attendance (' + people.length + ')'),
        ...people.map((p) => h('div', { class: 'econ', 'data-attendee': p.id }, h('span', {}, h('strong', {}, p.full_name), h('span', { class: 'muted small' }, ' · signed ' + when(p.signed_at))), h('span', { class: 'sigwrap' }, sigSvg(p.signature)))),
        pdf, pdfMsg));
    }

    // ---------- the company's own talks (head office) ----------
    async function viewOwn(msg) {
      api.page('form', h('div', { class: 'card' }, h('p', { class: 'muted center' }, 'Loading…')));
      await load();
      const own = talks.filter((t) => t.company_id);
      const row = (t) => h('div', { class: 'econ', 'data-own': t.id }, h('span', {}, h('strong', {}, t.title), h('span', { class: 'muted small' }, ' · ' + t.category)),
        h('span', { class: 'rowtools' }, h('button', { class: 'btn small ghost', type: 'button', 'data-edit-own': t.id, onclick: () => viewOwnForm(t) }, 'Edit'),
          h('button', { class: 'btn small ghost', type: 'button', 'data-remove-own': t.id, onclick: async () => { const r = await sb.from('toolbox_talks').delete().eq('id', t.id); if (r.error) return viewOwn('Sorry, that did not work.'); viewOwn('Talk removed. Records of talks already given are kept.'); } }, 'Remove')));
      api.page('form', h('div', { class: 'card' }, api.back('Back to all talks', () => viewLibrary()), h('h1', {}, 'My own talks'),
        msg ? h('div', { class: 'msg ok', role: 'status' }, msg) : null,
        h('p', { class: 'muted' }, 'Write talks that fit your own sites. You can have up to 10 (' + own.length + ' in use).'),
        ...(own.length ? own.map(row) : [h('p', { class: 'muted' }, 'You have not written any talks yet.')]),
        own.length < 10 ? [h('button', { class: 'btn', id: 'own-generate', type: 'button', onclick: () => viewGenerate() }, 'Generate a talk'), h('button', { class: 'btn ghost', id: 'own-add', type: 'button', onclick: () => viewOwnForm(null) }, 'Write one myself')] : h('p', { class: 'muted' }, 'Remove one to make room for another.')));
    }

    // Say what it is about; a draft comes back in the same shape as the library and opens in the form below to be checked before it is saved.
    function viewGenerate(was) {
      const box = h('div', {}), topic = h('input', { id: 'g-topic', maxlength: '200', autocomplete: 'off', placeholder: 'e.g. Using the deep fat fryer safely', value: (was && was.topic) || '' });
      const about = h('textarea', { id: 'g-about', rows: '3', maxlength: '500', placeholder: 'e.g. Busy pub kitchen, four staff, two fryers' }, (was && was.about) || '');
      const go = h('button', { class: 'btn', id: 'g-go', type: 'button', onclick: (e) => ctx.busy(e.target, async () => {
        const ask = { topic: topic.value.trim(), about: about.value.trim() };
        if (ask.topic.length < 3) { ctx.message(box, 'err', 'Please say what the talk is about.'); topic.focus(); return; }
        ctx.message(box, 'ok', 'Writing your talk. This takes a few seconds\u2026');
        try {
          const { data } = await sb.auth.getSession();
          const r = await fetch(window.TCNative.api('/api/generate-talk'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ((data && data.session && data.session.access_token) || '') }, body: JSON.stringify(ask) });
          const j = await r.json().catch(() => ({}));
          if (!r.ok || !j.talk) return ctx.message(box, 'err', j.error || 'Sorry, we could not write that talk just now. Please try again, or write your own.');
          viewOwnForm(null, j.talk, ask);
        } catch (err) { ctx.message(box, 'err', 'Sorry, we could not reach Tremcore. Please check your signal and try again.'); }
      }) }, 'Generate');
      api.page('form', h('div', { class: 'card form', id: 'talk-generate' }, api.back('Back', () => viewOwn()), h('h1', {}, 'Generate a talk'),
        h('p', { class: 'muted' }, 'Tell us what it is about and we will write a draft for you to check. It is included with Toolbox Talks.'),
        h('label', { for: 'g-topic' }, 'What is the talk about?'), topic, h('label', { for: 'g-about' }, 'Your business or site (optional)'), about,
        h('p', { class: 'muted small' }, 'Please do not include anyone\u2019s name or personal details.'), go, box));
    }

    function viewOwnForm(t, draft, ask) {
      const save0 = t; t = t || draft || null;   // a draft fills the boxes, but is saved as a new talk
      const box = h('div', {});
      const title = h('input', { id: 'o-title', maxlength: '120', value: t ? t.title : '', autocomplete: 'off' });
      const category = h('select', { id: 'o-cat' }, ...CATS.map((c) => h('option', { value: c, selected: t ? t.category === c : c === 'Health & Safety' }, c)));
      const summary = h('textarea', { id: 'o-summary', rows: '2', maxlength: '500' }, t ? t.summary : '');
      const points = h('textarea', { id: 'o-points', rows: '6' }, t ? (t.points || []).join('\n') : '');
      const discuss = h('textarea', { id: 'o-discuss', rows: '3' }, t ? (t.discuss || []).join('\n') : '');
      const mins = h('input', { id: 'o-min', type: 'number', min: '1', max: '120', inputmode: 'numeric', value: t ? String(t.minutes) : '10' });
      const save = h('button', { class: 'btn', id: 'o-save', type: 'button', onclick: (e) => ctx.busy(e.target, async () => {
        const v = { title: title.value.trim(), category: category.value, summary: summary.value.trim(), points: lines(points.value).slice(0, 12), discuss: lines(discuss.value).slice(0, 8), minutes: Math.min(Math.max(parseInt(mins.value, 10) || 10, 1), 120) };
        if (!v.title) return ctx.message(box, 'err', 'Please give the talk a title.');
        if (!v.points.length) return ctx.message(box, 'err', 'Add at least one key point, one per line.');
        const r = save0 ? await sb.from('toolbox_talks').update(v).eq('id', t.id) : await sb.from('toolbox_talks').insert(Object.assign({ company_id: api.companyId() }, v));
        if (r.error) return ctx.message(box, 'err', /talk_limit/.test(r.error.message || '') ? 'You can have up to 10 of your own talks.' : 'Sorry, that did not save. Please try again.');
        viewOwn(save0 ? 'Talk saved.' : 'Talk added.');
      }) }, 'Save talk');
      api.page('form', h('div', { class: 'card form' }, api.back('Back', () => viewOwn()), h('h1', {}, save0 ? 'Edit talk' : draft ? 'Check your talk' : 'Write my own talk'),
        draft ? h('div', { class: 'msg ok', role: 'status', id: 'o-draft' }, 'Here is your draft. It is not saved yet. Read it through, change anything that is not right for your site, then press Save talk.') : null,
        h('label', { for: 'o-title' }, 'Title'), title, h('label', { for: 'o-cat' }, 'Category'), category, h('label', { for: 'o-summary' }, 'Short summary (optional)'), summary,
        h('label', { for: 'o-points' }, 'Key points (one per line)'), points, h('label', { for: 'o-discuss' }, 'Questions to talk about (optional, one per line)'), discuss,
        h('label', { for: 'o-min' }, 'Minutes'), mins, save, draft ? h('button', { class: 'btn ghost', id: 'o-again', type: 'button', onclick: () => viewGenerate(ask) }, 'Try again with different details') : null, box, draft ? h('p', { class: 'muted small' }, NOTE) : null));
    }

    return viewLibrary(note);
  }
  window.TCToolbox = { open };
})();
