// Company overview (hub dashboard): active subscriptions day by day, as one gold line with the Tremcore mark on today's figure.
// It is worked out from each customer's own dates, so nothing extra is stored: they count from the day they joined until the day they left
// (access_ends_at) or the day their payment failed (payment_failed_at). Free accounts and unfinished sign-ups never count, so today's figure
// always equals "Paying clients" on the same page.
(function () {
  'use strict';
  const DAY = 864e5, NS = 'http://www.w3.org/2000/svg';
  const sv = (tag, at, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in at || {}) if (at[k] != null) e.setAttribute(k, at[k]); e.append(...kids); return e; };
  const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d; };
  const nextDay = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };   // by calendar day, so clock changes do not matter
  const fmt = (d, o) => d.toLocaleDateString('en-GB', o || { day: 'numeric', month: 'short' });

  // One entry per customer: the day they start counting and, if they stopped, the day they stop.
  function spans(companies, now) {
    return companies.filter((c) => !c.free_access && c.subscription !== 'trial' && c.created_at).map((c) => {
      const stop = c.subscription === 'past_due' ? c.payment_failed_at || now : c.subscription === 'cancelled' ? c.access_ends_at || c.cancel_requested_at : null;
      if (c.subscription === 'cancelled' && !stop) return null;   // left, but nobody knows when: leaving them out is better than guessing
      const to = stop ? midnight(Math.min(new Date(stop), now)) : null, from = midnight(c.created_at);
      return to && to <= from ? null : { name: c.name, from, to, late: c.subscription === 'past_due' };
    }).filter(Boolean);
  }
  function series(companies, nDays, now) {
    const list = spans(companies, now || new Date()), today = midnight(now || new Date());
    const first = list.length ? Math.min(...list.map((x) => +x.from)) : +today;
    const since = Math.max(13, Math.min(nDays - 1, Math.round((today - first) / DAY) + 1));   // no empty months from before the first customer
    const out = [];
    for (let i = since; i >= 0; i--) {
      const d = nextDay(today, -i), same = (x) => x && +x === +d;
      out.push({ d, n: list.filter((x) => x.from <= d && (!x.to || x.to > d)).length, joined: list.filter((x) => same(x.from)).map((x) => x.name), left: list.filter((x) => same(x.to) && !x.late).map((x) => x.name), failed: list.filter((x) => same(x.to) && x.late).map((x) => x.name) });
    }
    return out;
  }
  // In words: is it time to push something?
  function verdict(rows) {
    const last = rows.slice(-30), won = last.reduce((t, r) => t + r.joined.length, 0), lost = last.reduce((t, r) => t + r.left.length + r.failed.length, 0);
    let quiet = 0; for (let i = rows.length - 1; i >= 0 && !rows[i].joined.length; i--) quiet++;
    const gone = lost + ' lost or overdue';
    if (!rows[rows.length - 1].n && !won) return ['', 'No active subscriptions yet. The line starts with your first paying customer.'];
    if (lost > won) return ['down', 'Falling: ' + won + ' new and ' + gone + ' in the last 30 days. Time to push something.'];
    if (quiet >= 14) return ['flat', 'Nobody new for ' + quiet + ' days. Worth a push.'];
    if (won > lost) return ['up', 'Growing: ' + won + ' new and ' + gone + ' in the last 30 days.'];
    return ['flat', 'Level: ' + won + ' new and ' + gone + ' in the last 30 days.'];
  }
  // A smooth line that goes through every day's figure and never above or below it (monotone curve).
  function curve(p) {
    const n = p.length; if (n < 3) return 'M' + p.map((q) => q.join(' ')).join('L');
    const dx = [], m = [], t = []; for (let i = 0; i < n - 1; i++) { dx.push(p[i + 1][0] - p[i][0]); m.push((p[i + 1][1] - p[i][1]) / dx[i]); }
    t.push(m[0]); for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : 2 * m[i - 1] * m[i] / (m[i - 1] + m[i])); t.push(m[n - 2]);
    let d = 'M' + p[0][0].toFixed(1) + ' ' + p[0][1].toFixed(1);
    for (let i = 0; i < n - 1; i++) d += 'C' + [p[i][0] + dx[i] / 3, p[i][1] + t[i] * dx[i] / 3, p[i + 1][0] - dx[i] / 3, p[i + 1][1] - t[i + 1] * dx[i] / 3, p[i + 1][0], p[i + 1][1]].map((v) => v.toFixed(1)).join(' ');
    return d;
  }

  const RANGES = [[30, '30 days'], [90, '90 days'], [365, '12 months']];
  function card(h, companies) {
    let range = 30, rows = [], drawn = false;
    const plot = h('div', { class: 'tplot' }), tip = h('div', { class: 'ttip', hidden: true }), big = h('strong', { class: 'tbig' }), chip = h('span', { class: 'tchip' }), say = h('p', { class: 'tsay', id: 'tally-say' }), table = h('div');
    const buttons = RANGES.map(([n, l]) => h('button', { type: 'button', 'data-range': String(n), onclick: () => { range = n; drawn = false; fill(); } }, l));
    const el = h('section', { class: 'card tally', id: 'overview' }, h('div', { class: 'tlhead' }, h('div', {}, h('h2', {}, 'Company overview'), h('p', { class: 'hint' }, 'Active subscriptions, day by day')), h('div', { class: 'trange', role: 'group', 'aria-label': 'How far back' }, buttons)),
      h('div', { class: 'tnow' }, big, h('span', { class: 'tnowl' }, 'active today'), chip), say, h('div', { class: 'tbox' }, plot, tip), h('details', { class: 'ttable' }, h('summary', {}, 'See who joined and left'), table));

    function fill() {
      rows = series(companies, range);
      buttons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.range) === range)));
      const n = rows[rows.length - 1].n, diff = n - rows[0].n, v = verdict(series(companies, 365));
      big.textContent = String(n);
      chip.className = 'tchip ' + (diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat'); chip.textContent = (diff > 0 ? '\u25b2 ' + diff + ' more' : diff < 0 ? '\u25bc ' + -diff + ' fewer' : 'No change') + ' since ' + fmt(rows[0].d);
      say.className = 'tsay ' + v[0]; say.textContent = v[1];
      const moves = rows.filter((r) => r.joined.length || r.left.length || r.failed.length).reverse();
      table.replaceChildren(moves.length ? h('table', {}, h('thead', {}, h('tr', {}, ['Day', 'What happened', 'Active'].map((x) => h('th', {}, x)))), h('tbody', {}, moves.map((r) => h('tr', {}, h('td', {}, fmt(r.d)), h('td', {}, happened(r).map((x) => h('span', { class: 'block' }, x))), h('td', { class: 'num' }, String(r.n)))))) : h('p', { class: 'muted' }, 'Nobody joined or left in this time.'));
      draw();
    }
    const happened = (r) => [].concat(r.joined.map((x) => x + ' joined'), r.left.map((x) => x + ' left'), r.failed.map((x) => x + ': payment overdue'));

    function draw() {
      const W = plot.clientWidth; if (!W) return;
      const phone = W < 520, H = phone ? 270 : 340, logo = phone ? 24 : 30, L = 30, R = logo / 2 + 14, top = logo / 2 + 36, B = 30;
      const peak = Math.max(4, ...rows.map((r) => r.n)), step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((x) => peak / x <= 6) || Math.ceil(peak / 6), hi = Math.ceil(peak / step) * step;
      const X = (i) => L + i * (W - L - R) / (rows.length - 1), Y = (v) => H - B - v * (H - B - top) / hi, pts = rows.map((r, i) => [X(i), Y(r.n)]), end = pts[pts.length - 1], path = curve(pts);
      const svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, tabindex: 0, role: 'img', 'aria-label': 'Active subscriptions from ' + fmt(rows[0].d) + ' to today: ' + rows[0].n + ' then, ' + rows[rows.length - 1].n + ' now. Use the left and right arrow keys to read each day.' });
      svg.append(sv('defs', {},
        sv('linearGradient', { id: 'ty-line', gradientUnits: 'userSpaceOnUse', x1: L, y1: 0, x2: W - R, y2: 0 }, sv('stop', { offset: 0, 'stop-color': '#9c7428' }), sv('stop', { offset: .55, 'stop-color': '#dcb65c' }), sv('stop', { offset: 1, 'stop-color': '#fdeebb' })),
        sv('linearGradient', { id: 'ty-area', x1: 0, y1: 0, x2: 0, y2: 1 }, sv('stop', { offset: 0, 'stop-color': '#dcb65c', 'stop-opacity': .34 }), sv('stop', { offset: .7, 'stop-color': '#b98a30', 'stop-opacity': .07 }), sv('stop', { offset: 1, 'stop-color': '#b98a30', 'stop-opacity': 0 })),
        sv('radialGradient', { id: 'ty-halo' }, sv('stop', { offset: .35, 'stop-color': '#f7dd96', 'stop-opacity': .55 }), sv('stop', { offset: 1, 'stop-color': '#dcb65c', 'stop-opacity': 0 })),
        sv('filter', { id: 'ty-glow', x: '-10%', y: '-60%', width: '120%', height: '220%' }, sv('feGaussianBlur', { stdDeviation: 7 }))));
      for (let v = 0; v <= hi; v += step) svg.append(sv('line', { x1: L, x2: W - R, y1: Y(v), y2: Y(v), class: v ? 'tgrid' : 'tgrid base' }), sv('text', { x: L - 9, y: Y(v) + 4, 'text-anchor': 'end', class: 'tax' }, String(v)));
      const k = phone ? 3 : 5; for (let i = 0; i < k; i++) { const at = Math.round(i * (rows.length - 1) / k); svg.append(sv('text', { x: X(at), y: H - 8, 'text-anchor': i ? 'middle' : 'start', class: 'tax' }, fmt(rows[at].d))); }
      svg.append(sv('text', { x: end[0], y: H - 8, 'text-anchor': 'middle', class: 'tax today' }, 'Today'));
      const live = sv('g', { class: drawn ? 'tlive' : 'tlive go' });
      live.append(sv('path', { d: path + 'L' + end[0] + ' ' + Y(0) + 'L' + pts[0][0] + ' ' + Y(0) + 'Z', fill: 'url(#ty-area)', class: 'tarea' }),
        sv('path', { d: path, class: 'tshine', filter: 'url(#ty-glow)', pathLength: 1 }), sv('path', { d: path, class: 'tline', stroke: 'url(#ty-line)', pathLength: 1 }));
      svg.append(live);
      const cross = sv('g', { class: 'tcross', visibility: 'hidden' }, sv('line', { y1: top - 20, y2: H - B }), sv('circle', { r: 5 })); svg.append(cross);
      // The Tremcore mark sits on today's figure, with the figure above it
      svg.append(sv('g', { class: 'ttipmark' + (drawn ? '' : ' go'), transform: 'translate(' + end[0].toFixed(1) + ' ' + end[1].toFixed(1) + ')' }, sv('g', { class: 'tin' }, sv('circle', { r: logo * .86, fill: 'url(#ty-halo)', class: 'thalo' }), sv('circle', { r: logo / 2, fill: '#0b0906', stroke: 'url(#ty-line)', 'stroke-width': 1.5 }),
        sv('image', { href: '/img/logo-3d-mark.webp', x: -logo * .5, y: -logo * .5, width: logo, height: logo, preserveAspectRatio: 'xMidYMid meet' }), sv('text', { y: -logo / 2 - 8, 'text-anchor': 'middle', class: 'ttally' }, String(rows[rows.length - 1].n)))));
      plot.replaceChildren(svg); drawn = true; tip.hidden = true;
      let at = rows.length - 1;
      const show = (i) => {
        at = Math.max(0, Math.min(rows.length - 1, i)); const r = rows[at], x = X(at), what = happened(r);
        cross.setAttribute('visibility', 'visible'); cross.firstChild.setAttribute('x1', x); cross.firstChild.setAttribute('x2', x); cross.lastChild.setAttribute('cx', x); cross.lastChild.setAttribute('cy', Y(r.n));
        tip.replaceChildren(h('strong', {}, r.n + ' active'), h('span', { class: 'block' }, fmt(r.d, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })), ...what.slice(0, 4).map((w) => h('span', { class: 'block what' }, w)), ...(what.length > 4 ? [h('span', { class: 'block what' }, 'and ' + (what.length - 4) + ' more')] : [])); tip.hidden = false;
        const w = tip.offsetWidth, left = x + 14 + w > W ? x - w - 14 : x + 14; tip.style.left = Math.max(0, left) + 'px'; tip.style.top = Math.max(0, Math.min(Y(r.n) - 20, H - B - tip.offsetHeight)) + 'px';
      };
      const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
      const move = (e) => { const b = svg.getBoundingClientRect(); show(Math.round((e.clientX - b.left - L) / (W - L - R) * (rows.length - 1))); };
      svg.addEventListener('pointermove', move); svg.addEventListener('pointerdown', move); svg.addEventListener('pointerleave', hide); svg.addEventListener('blur', hide);
      svg.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); show(at + (e.key === 'ArrowLeft' ? -1 : 1)); } else if (e.key === 'Escape') hide(); });
    }
    let was = 0; if (window.ResizeObserver) new ResizeObserver(() => { const w = plot.clientWidth; if (w && w !== was) { was = w; requestAnimationFrame(draw); } }).observe(plot);
    fill(); return el;
  }
  window.TCTally = { card, series, verdict };
})();
