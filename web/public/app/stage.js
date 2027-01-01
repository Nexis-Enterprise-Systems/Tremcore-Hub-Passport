// The stage Clive and Relay share (Lee, 1 Jan 2027): one living night sky, one set of bars, and a 3D centrepiece each.
// The sky is drawn live: a painted galaxy, thousands of stars at different depths, and shooting stars with tapering tails, sparks, now and then
// a fireball or a shower. It is one canvas kept on the page while either tool is open, so moving between pages never restarts it, and it stops
// completely when you leave, when the tab is hidden, and for anyone whose device asks for less movement (they get a still sky).
(function () {
  'use strict';
  const TAU = Math.PI * 2, still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rnd = (a, b) => a + Math.random() * (b - a), on = () => document.body.classList.contains('clive');

  // ---------- small pictures drawn once, then stamped: far quicker than drawing glows afresh ----------
  function glow(rgb, size) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), r = size / 2, g = x.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.09, 'rgba(' + rgb + ',.95)'); g.addColorStop(.24, 'rgba(' + rgb + ',.3)'); g.addColorStop(.55, 'rgba(' + rgb + ',.07)'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
    x.fillStyle = g; x.fillRect(0, 0, size, size); return c;
  }
  // A bright star as a telescope shows it: a hot centre with four long rays and four short ones
  function flare(rgb, size) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), r = size / 2; x.globalCompositeOperation = 'lighter';
    x.drawImage(glow(rgb, size), r * .45, r * .45, size * .55, size * .55);
    for (let i = 0; i < 8; i++) {
      const long = i % 2 === 0, len = r * (long ? .98 : .36), w = size * (long ? .0075 : .005); x.save(); x.translate(r, r); x.rotate(i * Math.PI / 4);
      const g = x.createLinearGradient(0, 0, len, 0); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(.18, 'rgba(' + rgb + ',.55)'); g.addColorStop(1, 'rgba(' + rgb + ',0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(0, -w); x.lineTo(len, 0); x.lineTo(0, w); x.fill(); x.restore();
    }
    return c;
  }
  const TINT = { white: '255,246,228', gold: '255,206,112', blue: '186,208,255', amber: '255,168,84' };
  let art = null;
  const pictures = () => art || (art = { glow: Object.fromEntries(Object.entries(TINT).map(([k, v]) => [k, glow(v, 64)])), flare: Object.fromEntries(Object.entries(TINT).map(([k, v]) => [k, flare(v, 200)])), head: glow('255,232,180', 128) });
  const tint = () => { const r = Math.random(); return r < .56 ? 'white' : r < .84 ? 'gold' : r < .95 ? 'blue' : 'amber'; };

  // ---------- the sky ----------
  let S = null;
  function build() {
    const box = document.createElement('div'); box.id = 'tc-sky'; box.setAttribute('aria-hidden', 'true');
    const bg = document.createElement('div'); bg.className = 'skybg'; const cv = document.createElement('canvas'); box.append(bg, cv); document.body.prepend(box);
    S = { box, bg, cv, x: cv.getContext('2d'), layers: [], live: [], big: [], motes: [], shoots: [], sparks: [], trains: [], px: 0, py: 0, tx: 0, ty: 0, next: 0, fire: 7, shower: 22, warp: 0, t: 0, last: 0, raf: 0 };
    size();
  }
  function size() {
    if (!S) return; const W = window.innerWidth, H = window.innerHeight, D = Math.min(2, window.devicePixelRatio || 1), P = pictures();
    if (S.W === W && Math.abs(S.H - H) < 120 && S.layers.length) return;   // a phone's address bar sliding away is not a new screen
    S.W = W; S.H = H; S.D = D; S.cv.width = W * D; S.cv.height = H * D;
    // Far stars: three sheets painted once and slid past each other, so the sky has depth
    S.layers = [[1 / 900, .3, .75, 2], [1 / 2400, .6, 1.15, 5], [1 / 7000, 1, 1.7, 10]].map(([per, lo, hi, speed]) => {
      const c = document.createElement('canvas'); c.width = W * D; c.height = H * D; const x = c.getContext('2d'); x.scale(D, D);
      for (let i = Math.min(2600, W * H * per); i > 0; i--) {
        const k = tint(), r = rnd(lo, hi) * (Math.random() < .08 ? 1.5 : 1), a = .25 + Math.pow(Math.random(), 2) * .75, px = Math.random() * W, py = Math.random() * H;
        x.globalAlpha = a; x.fillStyle = 'rgb(' + TINT[k] + ')'; x.beginPath(); x.arc(px, py, r * .62, 0, TAU); x.fill(); if (r > 1) { x.globalAlpha = a * .5; x.drawImage(P.glow[k], px - r * 5, py - r * 5, r * 10, r * 10); }
      }
      return { c, speed, off: 0 };
    });
    const n = Math.round(W * H / 5200);
    S.live = Array.from({ length: Math.min(330, Math.max(70, n)) }, () => ({ x: Math.random(), y: Math.random(), r: rnd(.7, 1.9), k: tint(), p: Math.random() * TAU, s: rnd(.7, 2.9), d: rnd(.3, 1) }));
    S.big = Array.from({ length: Math.round(Math.min(16, 6 + W / 130)) }, () => ({ x: Math.random(), y: Math.random(), r: Math.pow(Math.random(), 1.7) * 34 + 20, k: tint(), p: Math.random() * TAU, s: rnd(.35, 1.1), d: rnd(.6, 1.3) }));
    S.motes = Array.from({ length: Math.round(Math.min(30, 10 + W / 70)) }, () => ({ x: Math.random(), y: Math.random(), r: rnd(3, 11), v: rnd(.004, .014), p: Math.random() * TAU, a: rnd(.05, .17) }));
  }
  function shoot(o) {
    const W = S.W, H = S.H, far = Math.random(), fromTop = Math.random() < .62, sp = (o && o.sp) || rnd(520, 1050) * (.55 + far * .75), ang = (o && o.ang) != null ? o.ang : rnd(2.42, 2.78);   // down and to the left
    S.shoots.push(Object.assign({ x: fromTop ? rnd(.12, 1.15) * W : W + 30, y: fromTop ? -30 : rnd(0, .55) * H, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0, max: rnd(.75, 1.5), len: rnd(110, 260) * (.5 + far * .8), w: .9 + far * 1.9, gold: Math.random() < .55, sparks: far > .55 ? rnd(10, 34) : 0 }, o || {}));
  }
  function spark(x, y, vx, vy, big) { if (S.sparks.length < 260) S.sparks.push({ x, y, vx: vx * rnd(.05, .3) + rnd(-26, 26), vy: vy * rnd(.05, .3) + rnd(-26, 26), life: 0, max: rnd(.35, big ? 1.5 : .95), r: rnd(.5, big ? 1.8 : 1.2) }); }

  // The sky is decoration: if a device ever objects to it, it stops quietly and the tool carries on
  function frame(now) { try { draw(now); } catch (e) { if (S) { cancelAnimationFrame(S.raf); S.raf = 0; } document.body.classList.remove('arriving'); } }
  function draw(now) {
    if (!S) return;
    if (!on()) { S.box.remove(); cancelAnimationFrame(S.raf); S = null; return; }   // left the tools: nothing is kept running
    if (document.hidden) { S.last = 0; S.raf = requestAnimationFrame(frame); return; }
    const dt = Math.min(.05, S.last ? (now - S.last) / 1000 : .016); S.last = now; S.t += dt;
    const { x, W, H, D, t } = S, P = pictures(), calm = still();
    S.px += (S.tx - S.px) * Math.min(1, dt * 3); S.py += (S.ty - S.py) * Math.min(1, dt * 3);
    const scroll = window.scrollY || 0; x.setTransform(D, 0, 0, D, 0, 0); x.clearRect(0, 0, W, H);
    if (S.warp > 0) { warp(dt); S.raf = requestAnimationFrame(frame); return; }
    const wrap = (v, m) => ((v % m) + m) % m;
    S.layers.forEach((l, i) => { const k = i + 1; l.off += calm ? 0 : l.speed * dt * .55; const ox = wrap(l.off + S.px * 7 * k, W), oy = wrap(-scroll * .035 * k + S.py * 5 * k, H); for (const a of [ox - W, ox]) for (const b of [oy - H, oy]) if (a < W && b < H) x.drawImage(l.c, a, b, W, H); });
    x.globalCompositeOperation = 'lighter';
    for (const s of S.live) { const tw = .5 + .5 * Math.sin(t * s.s + s.p) * Math.sin(t * s.s * .37 + s.p * 2), a = .18 + .82 * tw * tw, px = wrap(s.x * W + S.px * 16 * s.d + t * 3 * s.d, W), py = wrap(s.y * H - scroll * .1 * s.d + S.py * 11 * s.d, H), z = s.r * (3.4 + tw * 2.4); x.globalAlpha = a; x.drawImage(P.glow[s.k], px - z, py - z, z * 2, z * 2); }
    for (const s of S.big) { const tw = .5 + .5 * Math.sin(t * s.s + s.p), a = .2 + .75 * tw * tw, px = wrap(s.x * W + S.px * 26 * s.d + t * 4 * s.d, W + 80) - 40, py = wrap(s.y * H - scroll * .16 * s.d + S.py * 18 * s.d, H + 80) - 40, z = s.r * (.72 + tw * .5); x.globalAlpha = a; x.drawImage(P.flare[s.k], px - z, py - z, z * 2, z * 2); }
    for (const m of S.motes) { m.y -= calm ? 0 : m.v * dt; if (m.y < -.05) { m.y = 1.05; m.x = Math.random(); } const px = (m.x + Math.sin(t * .23 + m.p) * .02) * W + S.px * 42, py = m.y * H + S.py * 28; x.globalAlpha = m.a * (.6 + .4 * Math.sin(t * .8 + m.p)); x.drawImage(P.glow.gold, px - m.r, py - m.r, m.r * 2, m.r * 2); }
    if (!calm) meteors(dt, P);
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    if (!calm) S.raf = requestAnimationFrame(frame); else { clearTimeout(S.slow); S.slow = setTimeout(() => { if (S) S.raf = requestAnimationFrame(frame); }, 700); }
  }
  function meteors(dt, P) {
    const { x, t } = S;
    if (t > S.next) { shoot(); if (Math.random() < .42) shoot(); S.next = t + rnd(.28, 1.25); }
    if (t > S.fire) { shoot({ sp: rnd(330, 470), max: rnd(2.3, 3), len: 420, w: 4.6, gold: true, sparks: 120, ball: true, x: rnd(.55, 1.1) * S.W, y: -40 }); S.fire = t + rnd(13, 22); }
    if (t > S.shower) { const ang = rnd(2.5, 2.7); for (let i = 0; i < 11; i++) setTimeout(() => { if (S) shoot({ ang, sp: rnd(760, 1150) }); }, i * rnd(70, 170)); S.shower = t + rnd(32, 52); }
    for (const q of S.trains) { q.life += dt; const k = 1 - q.life / q.max; if (k > 0) { x.globalAlpha = k * k * .3; x.drawImage(P.glow.gold, q.x - q.r, q.y - q.r, q.r * 2, q.r * 2); q.r += dt * 5; } } S.trains = S.trains.filter((q) => q.life < q.max);
    for (const s of S.shoots) {
      s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += dt * 22;
      const k = Math.min(1, s.life / s.max), a = Math.min(1, k * 7) * Math.pow(1 - k, .8), sp = Math.hypot(s.vx, s.vy), ux = s.vx / sp, uy = s.vy / sp, len = s.len * Math.min(1, k * 4.5) * (.55 + .45 * a), nx = -uy, ny = ux;
      const c = s.gold ? '255,206,112' : '255,248,232', hot = s.gold ? '255,244,214' : '255,255,255';
      // the tail: a soft wide glow with a thin white-hot core, both tapering to nothing
      for (const [w, rgb, al, l] of [[s.w * 3.1, c, .20, 1], [s.w * 1.25, c, .7, .9], [s.w * .55, hot, 1, .5]]) {
        const ex = s.x - ux * len * l, ey = s.y - uy * len * l, g = x.createLinearGradient(s.x, s.y, ex, ey); g.addColorStop(0, 'rgba(' + rgb + ',' + al + ')'); g.addColorStop(.35, 'rgba(' + rgb + ',' + al * .42 + ')'); g.addColorStop(1, 'rgba(' + c + ',0)');
        x.globalAlpha = a; x.fillStyle = g; x.beginPath(); x.moveTo(s.x + nx * w, s.y + ny * w); x.quadraticCurveTo(s.x + ux * w * 1.8, s.y + uy * w * 1.8, s.x - nx * w, s.y - ny * w); x.lineTo(ex, ey); x.fill();
      }
      const z = s.w * (s.ball ? 17 : 9) * (.85 + .15 * Math.sin(s.life * 60)); x.globalAlpha = a; x.drawImage(P.head, s.x - z, s.y - z, z * 2, z * 2);
      if (s.ball) { const f = z * 2.5; x.globalAlpha = a * .8; x.drawImage(P.flare.gold, s.x - f, s.y - f, f * 2, f * 2); if (Math.random() < dt * 46) S.trains.push({ x: s.x - ux * 12 + rnd(-3, 3), y: s.y - uy * 12 + rnd(-3, 3), r: rnd(6, 15), life: 0, max: rnd(1, 2.3) }); }
      for (let i = s.sparks * dt + Math.random(); i >= 1; i--) spark(s.x - ux * rnd(0, 20), s.y - uy * rnd(0, 20), s.vx, s.vy, s.ball);
    }
    S.shoots = S.shoots.filter((s) => s.life < s.max && s.y < S.H + 300 && s.x > -400);
    for (const q of S.sparks) { q.life += dt; q.vy += 62 * dt; q.vx *= 1 - dt * 1.3; q.x += q.vx * dt; q.y += q.vy * dt; const k = 1 - q.life / q.max; if (k > 0) { const z = q.r * (2 + k * 2.4); x.globalAlpha = k * (.55 + Math.random() * .45); x.drawImage(P.glow[k > .6 ? 'white' : k > .3 ? 'gold' : 'amber'], q.x - z, q.y - z, z * 2, z * 2); } }
    S.sparks = S.sparks.filter((q) => q.life < q.max);
  }
  // Opening one of the tools: fly through the stars, then arrive
  function warp(dt) {
    const { x, W, H } = S, T = 1.5, left = S.warp; S.warp = Math.max(0, left - dt); const k = 1 - left / T, cx = W / 2, cy = H * .42, M = Math.hypot(W, H) * .62, v = Math.sin(Math.min(1, k * 1.15) * Math.PI) ** 1.3;
    x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
    for (const s of S.rays) {
      s.z -= dt * (.25 + v * 2.5) * s.s; if (s.z <= .03) s.z += 1;
      const r0 = M * .10 / s.z * s.r, r1 = M * .10 / Math.min(1.4, s.z + .012 + v * .17) * s.r, a = Math.min(1, (1 - s.z) * 1.7) * (k > .8 ? (1 - k) * 5 : 1); if (r1 > M * 1.5) continue;
      const ux = Math.cos(s.a), uy = Math.sin(s.a); x.globalAlpha = a; x.strokeStyle = 'rgb(' + TINT[s.k] + ')'; x.lineWidth = .6 + (1 - s.z) * 2.1; x.beginPath(); x.moveTo(cx + ux * r1, cy + uy * r1); x.lineTo(cx + ux * r0, cy + uy * r0); x.stroke();
    }
    x.globalAlpha = Math.max(0, v * .5); const z = M * (.25 + k * .5); x.drawImage(pictures().glow.gold, cx - z, cy - z, z * 2, z * 2); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    if (k > .8) for (const l of S.layers) { x.globalAlpha = (k - .8) * 5; x.drawImage(l.c, 0, 0, W, H); } x.globalAlpha = 1;
  }
  function open() {
    document.body.classList.add('clive'); document.body.classList.remove('hub');
    if (S) return; try { build(); } catch (e) { if (S) S.box.remove(); S = null; return; }
    if (!still()) { S.warp = 1.5; S.rays = Array.from({ length: Math.min(760, Math.round(S.W * S.H / 1500)) }, () => ({ a: Math.random() * TAU, r: rnd(.25, 1.5), z: Math.random(), s: rnd(.6, 1.3), k: tint() })); document.body.classList.add('arriving'); setTimeout(() => document.body.classList.remove('arriving'), 2600); }
    S.raf = requestAnimationFrame(frame);
  }
  window.addEventListener('resize', () => { try { size(); } catch (e) { /* the sky simply keeps its old size */ } });
  window.addEventListener('pointermove', (e) => { if (S && e.pointerType !== 'touch') { S.tx = (e.clientX / S.W - .5) * -2; S.ty = (e.clientY / S.H - .5) * -2; } }, { passive: true });

  // ---------- shared pieces ----------
  // The slim bar along the top. On a phone its pages sit behind a menu button, as in the rest of the hub.
  function bar(h, o) {
    const burger = h('button', { class: 'cburger', type: 'button', 'aria-label': 'Menu', 'aria-expanded': 'false', 'aria-controls': 'clive-nav', onclick: () => burger.setAttribute('aria-expanded', String(top.classList.toggle('open'))) }, h('i', {}), h('i', {}), h('i', {}));
    const top = h('div', { class: 'ctop' }, h('a', { href: o.home, class: 'cbrand' }, h('img', { src: '/img/logo-3d-mark.webp', alt: '' }), h('span', {}, o.name)),
      h('nav', { class: 'cnav', id: 'clive-nav' }, o.nav.map(([href, label, cur]) => h('a', { href, class: cur ? 'on' : null, 'aria-current': cur ? 'page' : null }, label))),
      h('div', { class: 'cr' }, o.right, h('a', { href: '#/dashboard', class: 'clinkbtn' }, '\u2039 Hub'), burger));
    return top;
  }
  // The 3D centrepiece: a glass globe with the Tremcore mark inside, and gold rings turning round it. Black in the film is see-through on the page.
  function core(h, kind) {
    const v = h('video', { class: 'tcfilm', poster: '/img/core-' + kind + '.webp', width: '600', height: '600', playsinline: true, loop: true, preload: 'auto', tabindex: '-1', 'aria-hidden': 'true', 'disablepictureinpicture': true });
    v.muted = true; v.defaultMuted = true;
    if (!still()) { v.append(h('source', { src: '/img/core-' + kind + '.mp4', type: 'video/mp4' })); const play = () => { const p = v.play(); if (p && p.catch) p.catch(() => {}); }; v.addEventListener('canplay', play, { once: true }); setTimeout(play, 300); document.addEventListener('visibilitychange', () => { if (!document.hidden && v.isConnected) play(); }); }
    return h('div', { class: 'tccore' }, h('div', { class: 'tcveil' }), h('div', { class: 'tchalo' }), v);
  }
  // The home stage: logo and slogan, then the centrepiece with its six gold planets. orbs = [position 1-6, label, small text, link, main?]
  function home(h, kind, o) {
    return h('div', { class: 'chomestage' }, h('section', { class: 'chero' }, h('img', { class: 'clogo', src: '/img/logo-3d.webp', alt: 'Tremcore' }), h('p', { class: 'cslogan' }, 'The smart way to stay compliant'), h('p', { class: 'ctag' }, o.tag)),
      h('section', { class: 'corbit' }, h('div', { class: 'oring' }), h('div', { class: 'oring r2' }), core(h, kind), o.orbs.map(([at, label, sub, href, main]) => h('a', { class: 'orb p' + at + (main ? ' main' : ''), href }, h('span', { class: 'oname' }, label), h('span', { class: 'osub' }, sub)))), o.status ? h('p', { class: 'cstatusline' }, h('i', {}), o.status) : null);
  }
  const plate = (h, kind, href, title, sub) => h('a', { class: 'cbar ' + kind, href }, h('span', { class: 'cbt' }, h('b', {}, title), h('span', {}, sub)), h('i', { class: 'cgo', 'aria-hidden': 'true' }));
  window.TCStage = { open, bar, core, home, plate, _sky: () => S };
})();
