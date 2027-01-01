// If the app cannot start (a file fails to load, or something throws before the app can show its own message), this shows
// a plain message instead of leaving the screen blank, so a problem can be read straight off the phone with no computer needed.
// Loaded first, in the head, so it is in place before any other script runs (a separate file: the app page allows no inline scripts).
(function () {
  'use strict';
  try {
    var errors = [], shown = false;
    // The exact DOM node the page started with ("Loading..."). Captured once, right now, before anything else can touch it.
    // Once the real app replaces it (with anything at all, even another screen's own "Loading..." message), this node is
    // detached and isConnected turns false for good, so the stuck-at-start check below can never fire on a later, ordinary
    // loading moment elsewhere in the app - only on a genuine failure to get past the very first screen.
    var bootApp = document.getElementById('app');
    var bootNode = bootApp ? bootApp.firstElementChild : null;
    function record(line) { errors.push(line); if (errors.length > 20) errors.shift(); }
    function show() {
      var app = document.getElementById('app'); if (!app) return;
      if (shown) { var pre = document.getElementById('tc-boot-detail'); if (pre) pre.textContent = errors.join('\n'); return; }
      shown = true;
      app.innerHTML = '';
      var wrap = document.createElement('div');
      wrap.setAttribute('style', 'min-height:100vh;min-height:100dvh;background:#0a0a0a;color:#f2e9d0;font-family:-apple-system,system-ui,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:32px 20px;text-align:center;box-sizing:border-box;');
      var h1 = document.createElement('h1'); h1.textContent = 'Sorry, something went wrong';
      h1.setAttribute('style', 'font-size:1.25rem;margin:0 0 10px;color:#e9b949;');
      var p = document.createElement('p'); p.textContent = 'The app could not start properly. Please try again, or send Tremcore what is shown below if it keeps happening.';
      p.setAttribute('style', 'margin:0 0 20px;max-width:360px;line-height:1.4;');
      var btn = document.createElement('button'); btn.textContent = 'Try again';
      btn.setAttribute('style', 'background:#e9b949;color:#0a0a0a;border:0;border-radius:8px;padding:12px 26px;font-weight:700;font-size:1rem;');
      btn.onclick = function () { location.reload(); };
      var pre = document.createElement('pre'); pre.id = 'tc-boot-detail'; pre.textContent = errors.join('\n');
      pre.setAttribute('style', 'margin-top:22px;max-width:100%;overflow:auto;white-space:pre-wrap;word-break:break-word;font-size:.72rem;color:#9a9284;text-align:left;background:#15130f;border:1px solid #2a2619;border-radius:8px;padding:10px;');
      wrap.appendChild(h1); wrap.appendChild(p); wrap.appendChild(btn); wrap.appendChild(pre);
      app.appendChild(wrap);
    }
    // A file (a script or stylesheet) that failed to load is fatal; a missing image is just noted, not shown straight away.
    window.addEventListener('error', function (e) {
      // Browsers report this when something is resized while it is being drawn. It harms nothing, so it is never a reason to stop.
      if (e && /ResizeObserver loop/.test(String(e.message || ''))) return;
      if (e && e.target && e.target !== window && e.target.tagName) {
        var tag = e.target.tagName.toUpperCase();
        record('Could not load the ' + tag.toLowerCase() + ': ' + (e.target.src || e.target.href || ''));
        // Clive's lettering comes from Google. Without it the page simply uses the phone's own font, so that is never a reason to stop.
        var lettering = tag === 'LINK' && /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(String(e.target.href || ''));
        if (tag === 'SCRIPT' || (tag === 'LINK' && !lettering)) show();
        return;
      }
      record('Script error: ' + ((e && e.message) || 'unknown') + (e && e.filename ? ' (' + String(e.filename).split('/').pop() + ':' + e.lineno + ')' : ''));
      show();
    }, true);
    window.addEventListener('unhandledrejection', function (e) {
      var r = e && e.reason;
      record('Unhandled error: ' + ((r && (r.message || String(r))) || 'unknown'));
      show();
    });
    // Nothing threw, but nothing replaced the start-up message either: say so rather than leaving the screen as it was.
    setTimeout(function () {
      if (bootNode && bootNode.isConnected) {
        record(errors.length ? 'Nothing finished starting up' : 'Nothing finished starting up (no specific error was seen)');
        show();
      }
    }, 15000);
  } catch (e) { /* this safety net must never itself break the page */ }
})();
