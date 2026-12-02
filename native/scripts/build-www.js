// Copies the web app (web/public/app, the images and fonts) into native/www, which Capacitor packs into the phone app.
// The phone app then runs the SAME code as the website's /app/: nothing is rewritten, only copied.
// Also copies supabase-js from node_modules so the app shell does not depend on the CDN to start.
// Usage: node scripts/build-www.js [--site https://www.tremcore.co.uk]
'use strict';
const fs = require('fs');
const path = require('path');

const here = path.resolve(__dirname, '..');
const pub = path.resolve(here, '..', 'web', 'public');
const out = path.join(here, 'www');
const args = process.argv.slice(2);
const siteArg = args.indexOf('--site');
const site = (siteArg >= 0 && args[siteArg + 1]) || process.env.TREMCORE_SITE || 'https://www.tremcore.co.uk';
if (!/^https:\/\/[a-z0-9.-]+$/i.test(site)) { console.error('The --site address must look like https://www.tremcore.co.uk (no path, https only).'); process.exit(1); }

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
const copyDir = (from, to, keep) => {
  fs.mkdirSync(to, { recursive: true });
  for (const name of fs.readdirSync(from)) {
    const f = path.join(from, name), t = path.join(to, name);
    if (fs.statSync(f).isDirectory()) copyDir(f, t, keep);
    else if (!keep || keep(name)) fs.copyFileSync(f, t);
  }
};
// The app itself. The service worker is left out on purpose: the phone app has no use for it (the files are already on the phone).
copyDir(path.join(pub, 'app'), path.join(out, 'app'), (n) => n !== 'sw.js' && n !== 'manifest.webmanifest');
copyDir(path.join(pub, 'img'), path.join(out, 'img'));
copyDir(path.join(pub, 'fonts'), path.join(out, 'fonts'));

// supabase-js: the same pinned version the website loads from the CDN, taken from node_modules so the app can start offline.
const sbSrc = path.join(here, 'node_modules', '@supabase', 'supabase-js', 'dist', 'umd', 'supabase.js');
fs.mkdirSync(path.join(out, 'vendor'), { recursive: true });
fs.copyFileSync(sbSrc, path.join(out, 'vendor', 'supabase.js'));

// The app's index.html, with three changes: supabase-js from the bundle, the native bridge script first, and the website address it must talk to.
const idx = path.join(out, 'app', 'index.html');
let html = fs.readFileSync(idx, 'utf8');
const cdn = /<script src="https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@[^"]+"><\/script>/;
if (!cdn.test(html)) { console.error('Could not find the supabase-js script tag in web/public/app/index.html'); process.exit(1); }
html = html.replace(cdn, '<script src="/vendor/supabase.js"></script>');
html = html.replace('<link rel="manifest" href="/app/manifest.webmanifest">\n', '');
html = html.replace('<main id="app"', '<script>window.TC_NATIVE_SITE = ' + JSON.stringify(site) + ';</script>\n<main id="app"');
fs.writeFileSync(idx, html);

// Capacitor opens www/index.html, and its built-in file server answers ANY address without a file extension (such as /app/,
// or /app/?welcome=1) with that same root index.html. So the app page itself must be the root page: a redirect to /app/ would
// only be answered with the redirect again, for ever, and the phone would show a blank screen (that is what happened on 2 Dec 2026).
// Every file the page needs is referenced by an absolute path with an extension (/app/app.js, /img/..., /vendor/...), so it works from the root.
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('www built for ' + site);
