// Push notifications for the phone app (server side only; nothing here ever reaches a browser).
// Android phones: Firebase Cloud Messaging (FCM HTTP v1) with a service account (FCM_SERVICE_ACCOUNT = the JSON file's text).
// iPhones: straight to Apple (APNs over HTTP/2) with a .p8 signing key (APNS_KEY, APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID).
// Neither is required: when a setting is missing that platform is simply skipped and reminders still arrive by email.
'use strict';
const crypto = require('crypto');
const http2 = require('http2');

const b64url = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pem = (k) => String(k || '').replace(/\\n/g, '\n').trim();

// ---------- Firebase (Android) ----------
function fcmSettings() {
  try { const sa = JSON.parse(process.env.FCM_SERVICE_ACCOUNT || ''); if (sa && sa.client_email && sa.private_key && sa.project_id) return sa; } catch (e) { /* not set */ }
  return null;
}
let fcmToken = { value: '', until: 0 };
async function fcmAccessToken(sa) {
  if (fcmToken.value && Date.now() < fcmToken.until) return fcmToken.value;
  const now = Math.floor(Date.now() / 1000);
  const tokenUrl = process.env.FCM_TOKEN_URL || sa.token_uri || 'https://oauth2.googleapis.com/token';
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: tokenUrl, iat: now, exp: now + 3600 }));
  const sig = b64url(crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), pem(sa.private_key)));
  const r = await fetch(tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + head + '.' + body + '.' + sig, signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error('fcm token ' + r.status);
  const j = await r.json();
  fcmToken = { value: j.access_token, until: Date.now() + Math.max(60, (Number(j.expires_in) || 3600) - 300) * 1000 };
  return fcmToken.value;
}
// Returns 'sent', 'dead' (the token is no longer valid and should be switched off) or 'failed'.
async function sendFcm(sa, token, msg) {
  const access = await fcmAccessToken(sa);
  const base = process.env.FCM_API_BASE || 'https://fcm.googleapis.com';
  const r = await fetch(base + '/v1/projects/' + encodeURIComponent(sa.project_id) + '/messages:send', {
    method: 'POST', headers: { Authorization: 'Bearer ' + access, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token, notification: { title: msg.title, body: msg.body }, data: { url: msg.url || '/app/' },
      android: { priority: 'high', notification: { channel_id: 'reminders', sound: 'default' } } } }), signal: AbortSignal.timeout(10000) });
  if (r.ok) return 'sent';
  const text = await r.text().catch(() => '');
  if (r.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(text)) return 'dead';
  console.error('fcm failed', r.status, text.slice(0, 200));
  return 'failed';
}

// ---------- Apple (iPhone) ----------
function apnsSettings() {
  const key = pem(process.env.APNS_KEY), kid = process.env.APNS_KEY_ID || '', team = process.env.APNS_TEAM_ID || '';
  if (!key || !kid || !team) return null;
  return { key, kid, team, topic: process.env.APNS_BUNDLE_ID || 'co.uk.tremcore.passport',
    host: process.env.APNS_API_BASE || (process.env.APNS_SANDBOX === '1' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com') };
}
let apnsJwt = { value: '', at: 0 };
function apnsBearer(s) {
  if (apnsJwt.value && Date.now() - apnsJwt.at < 45 * 60 * 1000) return apnsJwt.value;   // Apple wants a fresh one at least every hour
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'ES256', kid: s.kid })), body = b64url(JSON.stringify({ iss: s.team, iat: now }));
  const sig = b64url(crypto.sign('sha256', Buffer.from(head + '.' + body), { key: s.key, dsaEncoding: 'ieee-p1363' }));
  apnsJwt = { value: head + '.' + body + '.' + sig, at: Date.now() };
  return apnsJwt.value;
}
function sendApns(s, token, msg) {
  return new Promise((resolve) => {
    let done = false; const finish = (v) => { if (!done) { done = true; resolve(v); } };
    let client;
    try { client = http2.connect(s.host); } catch (e) { console.error('apns connect', e.message); return finish('failed'); }
    const timer = setTimeout(() => { try { client.close(); } catch (e) { /* ignore */ } finish('failed'); }, 10000);
    client.on('error', (e) => { console.error('apns', e.message); clearTimeout(timer); finish('failed'); });
    const req = client.request({ ':method': 'POST', ':path': '/3/device/' + token, authorization: 'bearer ' + apnsBearer(s),
      'apns-topic': s.topic, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json' });
    let status = 0, text = '';
    req.on('response', (h) => { status = Number(h[':status']) || 0; });
    req.setEncoding('utf8'); req.on('data', (c) => { text += c; });
    req.on('end', () => {
      clearTimeout(timer); try { client.close(); } catch (e) { /* ignore */ }
      if (status === 200) return finish('sent');
      if (status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(text)) return finish('dead');
      console.error('apns failed', status, text.slice(0, 200)); finish('failed');
    });
    req.on('error', (e) => { clearTimeout(timer); console.error('apns', e.message); finish('failed'); });
    req.end(JSON.stringify({ aps: { alert: { title: msg.title, body: msg.body }, sound: 'default' }, url: msg.url || '/app/' }));
  });
}

// ---------- the one call the server makes ----------
// targets: [{ profile_id, platform, token }]; messages: profile_id -> { title, body, url }.
// Returns the counts and the tokens that must be switched off (the caller records those through push_disable).
async function sendPush(targets, messageFor) {
  const out = { sent: 0, failed: 0, skipped: 0, dead: [] };
  const fcm = fcmSettings(), apns = apnsSettings();
  for (const t of targets || []) {
    const msg = messageFor(t.profile_id); if (!msg) { out.skipped++; continue; }
    try {
      let r = 'skipped';
      if (t.platform === 'android') r = fcm ? await sendFcm(fcm, t.token, msg) : 'skipped';
      else if (t.platform === 'ios') r = apns ? await sendApns(apns, t.token, msg) : 'skipped';
      if (r === 'sent') out.sent++; else if (r === 'dead') { out.dead.push(t.token); out.failed++; } else if (r === 'failed') out.failed++; else out.skipped++;
    } catch (e) { out.failed++; console.error('push error', e.message); }
  }
  return out;
}
const pushConfigured = () => !!(fcmSettings() || apnsSettings());

// ---------- the short texts shown on the phone (the email carries the detail) ----------
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
function reminderPush(rec) {
  const items = Array.isArray(rec.items) ? rec.items : []; if (!items.length) return null;
  if (Number(rec.level) > 1) return { title: 'Renewal coming up', body: plural(items.length, 'compliance item', 'compliance items') + ' for ' + rec.company + ' will soon be due. Tremcore is on it.', url: '/app/' };
  const overdue = items.filter((i) => Number(i.days_left) < 0).length;
  const first = items[0].title + (items.length > 1 ? ' and ' + plural(items.length - 1, 'more', 'more') : '');
  return overdue
    ? { title: 'Action needed: ' + plural(overdue, 'compliance item', 'compliance items') + ' overdue', body: first + ' for ' + rec.company + '. Open your passport to see what needs doing.', url: '/app/' }
    : { title: 'Compliance due soon', body: first + ' for ' + rec.company + ' ' + (items.length === 1 ? 'is' : 'are') + ' coming due.', url: '/app/' };
}
function taskPush(rec) {
  const items = Array.isArray(rec.items) ? rec.items : []; if (!items.length) return null;
  const i = items[0];
  const d = new Date(String(i.due_date).slice(0, 10) + 'T12:00:00Z');
  const when = isNaN(d) ? '' : d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) + (!i.all_day && i.due_time ? ' at ' + String(i.due_time).slice(0, 5) : '');
  return { title: items.length === 1 ? 'Task reminder: ' + i.title : 'Task reminders: ' + plural(items.length, 'task', 'tasks'), body: (items.length === 1 ? (when ? 'Due ' + when : 'Due soon') : i.title + (when ? ' (' + when + ')' : '') + ' and more') + (i.priority === 'urgent' ? ' \u00b7 URGENT' : '') + ' \u00b7 ' + rec.company, url: '/app/' };
}

module.exports = { sendPush, pushConfigured, reminderPush, taskPush, _reset: () => { fcmToken = { value: '', until: 0 }; apnsJwt = { value: '', at: 0 }; } };
