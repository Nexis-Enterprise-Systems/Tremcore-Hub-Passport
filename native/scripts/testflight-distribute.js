// After an upload to App Store Connect: wait for Apple to finish processing the newest build, add it to every EXTERNAL
// TestFlight group (the public-link testers), and submit it for beta review. Internal groups get every build by themselves;
// external groups do not, which is how testers were left on an old build on 2 Dec 2026.
// Needs ASC_KEY (the .p8 text), ASC_KEY_ID, ASC_ISSUER_ID and APP_ID in the environment. Never fails the build: it only reports.
'use strict';
const crypto = require('crypto');
const { ASC_KEY, ASC_KEY_ID, ASC_ISSUER_ID, APP_ID } = process.env;
const DRY = process.argv.includes('--dry-run');
if (!ASC_KEY || !ASC_KEY_ID || !ASC_ISSUER_ID || !APP_ID) { console.log('TestFlight distribution skipped: settings missing.'); process.exit(0); }

const b64 = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function token() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }));
  const body = b64(JSON.stringify({ iss: ASC_ISSUER_ID, iat: now, exp: now + 1200, aud: 'appstoreconnect-v1' }));
  return head + '.' + body + '.' + b64(crypto.sign('sha256', Buffer.from(head + '.' + body), { key: ASC_KEY.replace(/\\n/g, '\n'), dsaEncoding: 'ieee-p1363' }));
}
async function call(method, path, data) {
  const r = await fetch('https://api.appstoreconnect.apple.com/v1' + path, { method, headers: { Authorization: 'Bearer ' + token(), 'Content-Type': 'application/json' }, body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(30000) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (e) { /* no body */ }
  return { status: r.status, ok: r.ok, json, text: text.slice(0, 300) };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const wanted = process.env.BUILD_NUMBER ? String(process.env.BUILD_NUMBER) : null;   // the build this run uploaded (CFBundleVersion)
  let build = null;
  for (let i = 0; i < 50; i++) {   // up to ~25 minutes for Apple to process the upload
    const r = await call('GET', '/builds?filter[app]=' + APP_ID + '&sort=-uploadedDate&limit=5&fields[builds]=version,processingState');
    if (!r.ok) { console.log('Could not list builds:', r.status, r.text); process.exit(0); }
    const b = wanted ? r.json.data.find((x) => x.attributes.version === wanted) : r.json.data[0];
    if (b && b.attributes.processingState === 'VALID') { build = b; break; }
    console.log((b ? 'Build ' + b.attributes.version + ' is ' + b.attributes.processingState : 'Build ' + wanted + ' not seen yet') + '; waiting 30 s');
    await sleep(30000);
  }
  if (!build) { console.log('Gave up waiting for Apple to process the build. Add it to the tester group in App Store Connect by hand.'); process.exit(0); }
  const groups = await call('GET', '/apps/' + APP_ID + '/betaGroups?fields[betaGroups]=name,isInternalGroup');
  const external = (groups.json && groups.json.data || []).filter((g) => g.attributes.isInternalGroup === false);
  if (!external.length) { console.log('No external TestFlight groups: nothing to do.'); process.exit(0); }
  for (const g of external) {
    if (DRY) { console.log('Would add build ' + build.attributes.version + ' to "' + g.attributes.name + '"'); continue; }
    // Apple can list a build as VALID a minute before it can be linked (a 404 "no resource of type builds", seen on build 27), so try a few times.
    let add = null;
    for (let i = 0; i < 8; i++) {
      add = await call('POST', '/betaGroups/' + g.id + '/relationships/builds', { data: [{ type: 'builds', id: build.id }] });
      if (add.ok || add.status !== 404) break;
      console.log('Build ' + build.attributes.version + ' not ready to join a group yet; waiting 30 s'); await sleep(30000);
    }
    console.log('Build ' + build.attributes.version + ' -> group "' + g.attributes.name + '": ' + (add.ok ? 'added' : add.status + ' ' + add.text));
  }
  if (DRY) process.exit(0);
  const sub = await call('POST', '/betaAppReviewSubmissions', { data: { type: 'betaAppReviewSubmissions', relationships: { build: { data: { type: 'builds', id: build.id } } } } });
  console.log('Beta review: ' + (sub.ok ? sub.json.data.attributes.betaReviewState : sub.status + ' ' + sub.text));
  const d = await call('GET', '/builds/' + build.id + '/buildBetaDetail?fields[buildBetaDetails]=externalBuildState');
  console.log('External testers now see build ' + build.attributes.version + ': ' + (d.json && d.json.data ? d.json.data.attributes.externalBuildState : d.status));
})().catch((e) => { console.log('TestFlight distribution problem (build still uploaded):', e.message); process.exit(0); });
