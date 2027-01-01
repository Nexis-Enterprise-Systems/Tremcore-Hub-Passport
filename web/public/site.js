// Tremcore website behaviour. No packages, no inline code (the security policy forbids it).
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // Prices come from the hub (Prices page). The page already shows the usual price, so if this fails nothing changes.
  // data-price="l1.m0" (monthly first site), "l1.m1" (each extra site), "x.<add-on code>" (add-on price, with the app), plus "+200" for the price on its own, "both" (both add-ons together).
  var priced = $$('[data-price]');
  if (priced.length && window.fetch) {
    fetch('/api/prices', { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (pr) {
      if (!pr || !pr.monthly) return;
      var ex = {}; (pr.extras || []).forEach(function (e) { ex[e.code] = e.price_pence; });
      function pence(k) {
        if (k === 'both') return typeof pr.both_pence === 'number' ? pr.both_pence : null;
        var m = /^(l1\.m[01]|x\.[a-z_]+)(\+(\d+))?$/.exec(k); if (!m) return null;
        var base = m[1].indexOf('l1.') === 0 ? pr.monthly[Number(m[1].slice(4))] : ex[m[1].slice(2)];
        return typeof base === 'number' && base >= 0 ? base + (m[3] ? Number(m[3]) : 0) : null;
      }
      priced.forEach(function (el) { var p = pence(el.getAttribute('data-price')); if (p != null) el.textContent = '\u00a3' + (p / 100).toFixed(2); });
    }).catch(function () { /* keep the printed prices */ });
  }

  // silent looping pictures: start by themselves and keep going whenever they are on screen; a small button lets people pause them
  Array.prototype.forEach.call(document.querySelectorAll('video.loop'), function (v) {
    var btn = v.parentNode.querySelector('.loop-btn'), held = false, seen = false;
    v.muted = true; v.defaultMuted = true;
    function go() { if (seen && !held) { if (v.paused) { var p = v.play(); if (p && p.catch) p.catch(function () { /* scrolled away while loading, or the phone said not yet: the next scroll or touch tries again */ }); } } else v.pause(); }
    if (btn) { btn.hidden = false; btn.addEventListener('click', function () { held = !held; btn.textContent = held ? 'Play' : 'Pause'; go(); }); }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; go(); }, { rootMargin: '250px 0px', threshold: 0 }).observe(v);
    else { seen = true; go(); }
    ['scroll', 'touchend', 'click', 'canplay', 'visibilitychange'].forEach(function (n) { (n === 'canplay' ? v : document).addEventListener(n, function () { if (seen && !held && v.paused) go(); }, { passive: true }); });
  });

  // rolling Core Compliance bar: tap it to hold it still, tap again to carry on
  Array.prototype.forEach.call(document.querySelectorAll('.core-track'), function (c) { c.addEventListener('click', function () { c.classList.toggle('held'); }); });

  // footer year
  var yr = $('#yr'); if (yr) yr.textContent = String(new Date().getFullYear());

  // mobile menu
  var mb = $('.menu'), nav = $('nav.main');
  if (mb && nav) mb.addEventListener('click', function () {
    var open = nav.classList.toggle('open'); mb.setAttribute('aria-expanded', open ? 'true' : 'false');
  });

  // donut: sweep is 0..1 of the sample split
  var SPLIT = [['--green', 0.55], ['--amber', 0.25], ['--red', 0.10], ['--grey', 0.10]];
  function paintDonut(el, sweep) {
    var css = getComputedStyle(document.documentElement), at = 0, parts = [];
    SPLIT.forEach(function (s) {
      var w = s[1] * sweep * 100, col = css.getPropertyValue(s[0]).trim();
      parts.push(col + ' ' + at + '% ' + (at + w) + '%'); at += w;
    });
    if (at < 100) parts.push('#2a271e ' + at + '% 100%');
    el.style.background = 'conic-gradient(' + parts.join(',') + ')';
  }
  $$('[data-donut]').forEach(function (d) { paintDonut(d, 1); });

  // ---------- demo walkthrough ----------
  var demo = $('#demo-player');
  if (demo) {
    var SCENE = 5000, TOTAL = 20000, TICK = 200;
    var CAPS = [['Your dashboard', 'Every property in one traffic-light view.'], ['Add a certificate', 'Upload it, set the date and the status updates.'], ['Reminders', 'An email arrives before anything lapses.'], ['There is more to see', 'Book a walkthrough to see the rest.']];
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    // On a phone the walkthrough opens full screen by itself when someone presses play (same query as the CSS).
    var phoneQ = window.matchMedia && matchMedia('(max-width: 700px), (pointer: coarse) and (max-height: 500px)');
    var isPhone = function () { return !!(phoneQ && phoneQ.matches); };
    var t = 0, timer = null, popped = false, lastFocus = null;
    var scenes = $$('.scene', demo), chap = $$('.chap button', demo), btn = $('#d-toggle'), bar = $('#d-bar'), prog = $('#d-prog'), tl = $('#d-time');
    var poster = $('.poster', demo), cap = $('#d-cap'), donut = $('#d-donut'), pct = $('#d-pct');
    var upPill = $('#u-pill'), upFile = $('#u-file'), upDate = $('#u-date'), upDone = $('#u-done'), note = $('#n-card'), dateTxt = $('#u-datetxt');
    var fmt = function (ms) { var s = Math.floor(ms / 1000); return '0:' + (s < 10 ? '0' : '') + s; };
    var future = new Date(Date.now() + 182 * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    if (dateTxt) dateTxt.textContent = future;
    // The dashboard is shown complete from the first moment (no build-up): paint it once, before anything plays.
    paintDonut(donut, 1); pct.textContent = '80';
    function render() {
      var si = Math.min(3, Math.floor(t / SCENE)), p = (t % SCENE) / SCENE;
      if (t >= TOTAL) { si = 3; p = 1; }
      scenes.forEach(function (s, i) { s.classList.toggle('on', i === si); });
      chap.forEach(function (c, i) { c.setAttribute('aria-pressed', i === si ? 'true' : 'false'); });
      cap.querySelector('b').textContent = CAPS[si][0]; cap.querySelector('span').textContent = CAPS[si][1];
      if (si === 1) {
        var ok = p >= 0.7; upPill.textContent = ok ? 'In date' : 'Due in 12d'; upPill.className = 'pill ' + (ok ? 'g' : 'a');
        upFile.classList.toggle('hid', p < 0.2); upDate.classList.toggle('hid', p < 0.4); upDone.classList.toggle('hid', p < 0.82);
      }
      if (si === 2) note.classList.toggle('in', p >= 0.12);
      var pc = Math.min(100, t / TOTAL * 100);
      bar.style.width = pc + '%'; prog.setAttribute('aria-valuenow', Math.round(pc)); tl.textContent = fmt(Math.min(t, TOTAL)) + ' / 0:20';
      var ended = t >= TOTAL;
      btn.querySelector('span').textContent = ended ? 'Replay' : (timer ? 'Pause' : (t > 0 ? 'Resume' : 'Play'));
      poster.hidden = !(t === 0 && !timer);
    }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }
    function play() {
      if (t >= TOTAL) t = 0; stop();
      timer = setInterval(function () { t += TICK; if (t >= TOTAL) { t = TOTAL; stop(); } render(); }, TICK); render();
    }
    function start() { if (isPhone() && !popped) openPop(); play(); }
    function toggle() { if (timer) { stop(); render(); } else start(); }
    btn.addEventListener('click', toggle);
    $('.poster .play', demo).addEventListener('click', start);
    chap.forEach(function (c, i) { c.addEventListener('click', function () { t = i * SCENE; start(); }); });

    var bd = null, closeBtn = $('#d-close'), popBtn = $('#d-pop');
    function openPop() {
      if (popped) return; popped = true; lastFocus = document.activeElement;
      bd = document.createElement('div'); bd.className = 'backdrop'; bd.addEventListener('click', closePop); document.body.appendChild(bd);
      document.documentElement.classList.add('lock');
      demo.classList.add('pop'); demo.setAttribute('role', 'dialog'); demo.setAttribute('aria-modal', 'true'); demo.setAttribute('aria-label', 'Walkthrough');
      closeBtn.focus();
    }
    function closePop() {
      if (!popped) return; popped = false; if (bd) { bd.remove(); bd = null; }
      document.documentElement.classList.remove('lock');
      demo.classList.remove('pop'); demo.removeAttribute('role'); demo.removeAttribute('aria-modal'); demo.removeAttribute('aria-label');
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }
    closeBtn.addEventListener('click', closePop); popBtn.addEventListener('click', function () { openPop(); if (!reduce && !timer) play(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closePop(); });
    render();
    if (/[?&]play=1/.test(location.search) && !reduce) { openPop(); play(); }
  }

  // ---------- Managed Service postcode check ----------
  var area = $('#area-check');
  if (area) {
    var out = $('#area-out'), ask = $('#area-ask'), go = $('#area-go');
    area.addEventListener('submit', function (e) {
      e.preventDefault();
      var pc = area.postcode.value.trim();
      ask.hidden = true; out.textContent = '';
      if (!pc) { out.textContent = 'Please enter your postcode.'; return; }
      go.disabled = true; out.textContent = 'Checking...';
      fetch('/api/managed-check?postcode=' + encodeURIComponent(pc), { headers: { Accept: 'application/json' } })
        .then(function (r) { return r.json().then(function (j) { return { s: r.status, j: j }; }); })
        .then(function (x) {
          if (x.j && x.j.ok && x.j.available) { out.textContent = 'Good news: the Managed Service is available at your premises.'; ask.hidden = false; }
          else if (x.j && x.j.ok) out.textContent = 'Sorry, the Managed Service is not available at that postcode yet. Self-Managed works anywhere in the UK, and we will let you know if we cover your area in future.';
          else out.textContent = (x.j && x.j.error) || 'Sorry, we could not check that just now. Please call us.';
        })
        .catch(function () { out.textContent = 'Sorry, we could not check that just now. Please call us.'; })
        .then(function () { go.disabled = false; });
    });
  }

  // ---------- enquiry form ----------
  var form = $('#enquiry');
  if (form) {
    var out = $('#f-out'), go = $('#f-go');
    var pre = (location.search.match(/[?&]package=([^&]*)/) || [])[1]; if (pre && form.package) form.package.value = decodeURIComponent(pre);
    var top = (location.search.match(/[?&]topic=([^&]*)/) || [])[1]; if (top && form.topic) form.topic.value = decodeURIComponent(top);
    form.addEventListener('submit', function (e) {
      e.preventDefault(); out.className = ''; out.textContent = '';
      var data = {}; new FormData(form).forEach(function (v, k) { data[k] = String(v); });
      go.disabled = true; go.textContent = 'Sending…';
      fetch('/api/enquiry', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (r) {
          if (r.ok) { form.reset(); out.className = 'msg ok'; out.textContent = 'Thank you. We have your details and will be in touch to arrange a time.'; }
          else { out.className = 'msg err'; out.textContent = (r.j && r.j.error) || 'Sorry, that did not send. Please try again or call us.'; }
        })
        .catch(function () { out.className = 'msg err'; out.textContent = 'Sorry, that did not send. Please check your connection and try again.'; })
        .then(function () { go.disabled = false; go.textContent = 'Send to Tremcore'; });
    });
  }

  // ---------- register your interest ----------
  var reg = $('#interest');
  if (reg) {
    var rout = $('#r-out'), rgo = $('#r-go');
    reg.addEventListener('submit', function (e) {
      e.preventDefault(); rout.className = ''; rout.textContent = '';
      var data = {}; new FormData(reg).forEach(function (v, k) { data[k] = String(v); }); data.consent = !!$('#r-consent').checked;
      rgo.disabled = true; rgo.textContent = 'Sending…';
      fetch('/api/interest', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, body: JSON.stringify(data) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (r) {
          if (r.ok) { reg.reset(); rout.className = 'msg ok'; rout.textContent = 'Thank you, you are on the list. We will email you as soon as the passport opens.'; }
          else { rout.className = 'msg err'; rout.textContent = (r.j && r.j.error) || 'Sorry, that did not send. Please try again.'; }
        })
        .catch(function () { rout.className = 'msg err'; rout.textContent = 'Sorry, that did not send. Please check your connection and try again.'; })
        .then(function () { rgo.disabled = false; rgo.textContent = 'Register my interest'; });
    });
  }
})();

// A big gold play button in the middle of every video (the normal controls stay underneath).
(function () {
  document.querySelectorAll('.vidwrap video').forEach(function (v) {
    var wrap = v.parentNode;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'vplay'; b.setAttribute('aria-label', 'Play video');
    b.innerHTML = '<svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
    wrap.appendChild(b);
    var sync = function () { b.hidden = !v.paused && !v.ended; };
    b.addEventListener('click', function () { v.play(); });
    v.addEventListener('play', sync); v.addEventListener('pause', sync); v.addEventListener('ended', sync);
    sync();
  });
})();

// "Ask us a question" drop-down: closes when you click elsewhere or press Escape.
(function () {
  var all = document.querySelectorAll('details.askdd');
  if (!all.length) return;
  document.addEventListener('click', function (e) { all.forEach(function (d) { if (d.open && !d.contains(e.target)) d.open = false; }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') all.forEach(function (d) { d.open = false; }); });
  all.forEach(function (d) { d.addEventListener('toggle', function () { if (d.open) all.forEach(function (o) { if (o !== d) o.open = false; }); }); });
})();
