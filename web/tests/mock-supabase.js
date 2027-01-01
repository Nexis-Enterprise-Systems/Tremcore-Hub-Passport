// A pretend Supabase for testing the sign-in pages without internet. Mirrors the parts of supabase-js the app uses.
// Test controls: window.__mock = { users: { email: { password, profile, factor } } }, window.__calls, window.__fire(event).
(function () {
  const M = () => window.__mock;
  const calls = (window.__calls = []);
  let cb = null, current = (window.__mock && window.__mock.startAs) || null, aal = 'aal1', unverified = null, nextId = 1;
  const rec = (n, a) => calls.push([n, a]);
  const userRow = () => (current ? M().users[current] : null);
  const verifiedFactors = () => (userRow() && userRow().factor ? [{ id: 'f-' + current, factor_type: 'totp', status: 'verified' }] : []);

  window.__fire = (event, email) => { if (email) current = email; if (cb) cb(event, current ? { user: { email: current } } : null); };


  // ---- fake database tables (window.__mock.tables) for the management hub ----
  // The two traffic-light views are worked out here the same way the real database views do it, so the hub is tested end to end.
  // The real rule itself is proven in supabase/tests/01_permissions.sql.
  let idn = 1;
  const uuid = () => '00000000-0000-4000-8000-' + String(idn++).padStart(12, '0');
  const db = () => (M().tables = M().tables || {});
  const DEFAULTS = {
    floor_plans: () => ({ public_key: 'abcdef0123456789abcdef0123456789' }),
    tasks: () => ({ status: 'pending', notes: '' }),
    companies: () => ({ level: 1, subscription: 'trial', monthly_value_pence: 0, require_mfa: false, billing_interval: 'monthly' }),
    compliance_items: () => ({ notes: '', grp: 'Other', basis: 'standard' }),
    properties: () => ({}),
    clive_leads: () => ({ channel: 'email', ltd: 'check', stage: 'new', facts: [], approach: [], addons: [], sources: [], log: [], updated_at: new Date().toISOString() })
  };
  // A JS mirror of migration 0050's clive_lead_score / clive_lead_stars, clive_contact_key and clive_is_duplicate,
  // so the Clive hub is tested end to end here; the real SQL rules are proven in supabase/tests/01_permissions.sql.
  const CLIVE_GENERIC = ['gmail', 'googlemail', 'hotmail', 'outlook', 'live', 'yahoo', 'ymail', 'icloud', 'me', 'aol', 'btinternet', 'sky', 'talktalk', 'virginmedia', 'msn', 'mail', 'protonmail'];
  const cliveNormalise = (n) => String(n || '').toLowerCase().replace(/&/g, 'and').replace(/\b(the|ltd|limited|llp|plc|co|uk)\b/g, '').replace(/[^a-z0-9]/g, '');
  const cliveFirstEmail = (e) => String(e || '').split(',')[0].trim().toLowerCase();
  function cliveContactKey(email, name, town) {
    const e1 = cliveFirstEmail(email), domain = e1.split('@')[1] || '';
    let key = domain && !CLIVE_GENERIC.includes(domain.split('.')[0]) ? 'd-' + domain : 'n-' + cliveNormalise(name) + cliveNormalise(town);
    return key.replace(/[^a-z0-9-]/g, '-').slice(0, 80);
  }
  function cliveLeadScore(l) {
    if (l.stage === 'lost' || l.opted_out_at) return 0;
    let s = 0;
    s += l.sites >= 10 ? 30 : l.sites >= 4 ? 25 : l.sites >= 2 ? 15 : 0;
    const words = ((l.sector || '') + ' ' + (l.name || '')).toLowerCase();
    s += /nursery|pre-school|preschool|care home|hotel|\binn\b|rooms|pool|spa|leisure|school|clinic|dental|vet|kitchen|restaurant|gastro/.test(words) ? 15
      : /pub|\bbar\b|caf[eé]|coffee|bakery|takeaway|salon|barber|beauty|gym|fitness|tattoo|grooming|garage|venue|tea room|deli/.test(words) ? 10 : 4;
    if (l.channel === 'email') {
      if (l.ltd === 'yes') s += 15;
      if (l.email) { const d = cliveFirstEmail(l.email).split('@')[1] || ''; s += d && !CLIVE_GENERIC.includes(d.split('.')[0]) ? 10 : 3; }
      if (l.contact) s += 8;
    } else { if (l.contact) s += 10; if (l.phone) s += 5; }
    if (l.group_data && (l.group_data.venues || []).length) s += 5;
    s += l.priority === 'hot' ? 10 : l.priority === 'warm' ? 5 : 0;
    s += l.stage === 'offer' ? 20 : l.stage === 'replied' ? 15 : 0;
    if (l.snooze_woke) s += 5;
    if (l.new_business) s += 10;
    return Math.min(s, 100);
  }
  const cliveLeadStars = (l) => { const sc = cliveLeadScore(l); return sc === 0 ? 0 : Math.ceil(sc / 20); };
  function statusRows() {
    const today = new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime();
    return (db().compliance_items || []).map((i) => {
      let status = 'missing', days = null;
      if (i.due_date) {
        days = Math.round((new Date(i.due_date + 'T00:00:00Z').getTime() - today) / 86400000);
        status = days < 0 ? 'red' : days <= 30 ? 'amber' : 'green';
      }
      return Object.assign({}, i, { status, days_left: days });
    });
  }
  function viewRows(name, raw) {
    if (name === 'compliance_status') return statusRows();
    if (name === 'clive_leads_scored') return (db().clive_leads || []).map((l) => Object.assign({}, l, { score: cliveLeadScore(l), stars: cliveLeadStars(l) }));
    if (name === 'property_summary') {
      const st = statusRows();
      return (db().properties || []).map((p) => {
        const mine = st.filter((x) => x.property_id === p.id && !(raw !== true && staffBlocked('compliance_status', x))), n = (k) => mine.filter((x) => x.status === k).length;
        const g = n('green'), a = n('amber');
        return { property_id: p.id, company_id: p.company_id, name: p.name, green: g, amber: a, red: n('red'), missing: n('missing'), total: mine.length,
          pct_in_date: mine.length ? Math.round(100 * (g + a) / mine.length) : null };
      });
    }
    return db()[name] || [];
  }
  // Like the real database (migration 0053): Tremcore staff cannot read or change a Self-Managed customer's records, only the property itself.
  const PRIVATE = ['compliance_items', 'compliance_status', 'documents', 'renewal_tasks', 'tasks', 'task_events', 'site_emergency', 'emergency_contacts', 'staff_members', 'staff_shifts', 'staff_attendance', 'talk_sessions', 'audit_log', 'floor_plans'];
  const staffBlocked = (table, r) => {
    const u = userRow(), role = u && u.profile && u.profile.role_name;
    if (!/^tremcore/.test(role || '') || !(PRIVATE.includes(table) || table === 'property_summary')) return false;
    const p = (db().properties || []).find((x) => x.id === r.property_id), c = p && (db().companies || []).find((x) => x.id === p.company_id);
    return !!c && (c.level || 1) < 2;
  };
  function from(table) {
    const st = { op: 'select', filters: [], order: null, lim: null, payload: null, single: null, returning: false };
    const run = () => {
      calls.push(['db', { table, op: st.op, payload: st.payload, filters: st.filters.map((f) => f[1] + '=' + f[2]) }]);
      if (st.op === 'insert' && [].concat(st.payload).some((r) => staffBlocked(table, r))) return { data: null, error: { message: 'new row violates row-level security policy', code: '42501' } };
      const errs = M().dbError || {};
      const err = errs[table + ':' + st.op] || errs[table];
      if (err) return { data: null, error: { message: err } };
      const match = (r) => (table === 'property_summary' || table === 'properties' || !staffBlocked(table, r)) && st.filters.every(([k, col, v]) => (k === 'eq' ? r[col] === v : k === 'gte' ? r[col] >= v : k === 'lt' ? r[col] < v : k === 'notnull' ? r[col] != null : v.includes(r[col])));
      let out;
      if (st.op === 'insert') {
        const list = db()[table] = db()[table] || [];
        out = (Array.isArray(st.payload) ? st.payload : [st.payload]).map((p) => Object.assign({ id: uuid(), created_at: new Date().toISOString() }, (DEFAULTS[table] || (() => ({})))(), p));
        if (table === 'staff_shifts') out.forEach((r) => { const m = (db().staff_members || []).find((x) => x.id === r.member_id); r.property_id = m ? m.property_id : null; });   // the database does this with a trigger
        list.push(...out);
      } else if (st.op === 'update') {
        out = (db()[table] || []).filter(match); out.forEach((r) => Object.assign(r, st.payload));
      } else if (st.op === 'upsert') {
        const list = db()[table] = db()[table] || []; const key = st.onConflict || 'id';
        out = (Array.isArray(st.payload) ? st.payload : [st.payload]).map((p) => {
          const existing = list.find((r) => r[key] === p[key]);
          if (existing) { Object.assign(existing, p); return existing; }
          const row = Object.assign((DEFAULTS[table] || (() => ({})))(), p[key] != null ? p : { id: uuid() }, p);
          list.push(row); return row;
        });
      } else if (st.op === 'delete') {
        out = (db()[table] || []).filter(match); db()[table] = (db()[table] || []).filter((r) => !match(r));
      } else out = viewRows(table).filter(match).map((r) => Object.assign({}, r));
      if (st.order) out = out.slice().sort((a, b) => (a[st.order.col] > b[st.order.col] ? 1 : a[st.order.col] < b[st.order.col] ? -1 : 0) * (st.order.asc ? 1 : -1));
      if (st.lim != null) out = out.slice(0, st.lim);
      if (st.op !== 'select' && !st.returning) return { data: null, error: null };
      if (st.single === 'single') return out.length === 1 ? { data: out[0], error: null } : { data: null, error: { message: 'Expected one row' } };
      if (st.single === 'maybe') return { data: out[0] || null, error: null };
      return { data: out, error: null };
    };
    const qb = {
      select() { if (st.op !== 'select') st.returning = true; return qb; },
      insert(p) { st.op = 'insert'; st.payload = p; return qb; },
      update(p) { st.op = 'update'; st.payload = p; return qb; },
      upsert(p, opts) { st.op = 'upsert'; st.payload = p; st.onConflict = opts && opts.onConflict; return qb; },
      delete() { st.op = 'delete'; return qb; },
      eq(col, v) { st.filters.push(['eq', col, v]); return qb; },
      in(col, v) { st.filters.push(['in', col, v]); return qb; },
      gte(col, v) { st.filters.push(['gte', col, v]); return qb; },
      lt(col, v) { st.filters.push(['lt', col, v]); return qb; },
      not(col, op, v) { if (op === 'is' && v === null) st.filters.push(['notnull', col, null]); return qb; },
      order(col, o) { st.order = { col, asc: !o || o.ascending !== false }; return qb; },
      limit(n) { st.lim = n; return qb; },
      single() { st.single = 'single'; return qb; },
      maybeSingle() { st.single = 'maybe'; return qb; },
      then(res, rej) { return Promise.resolve().then(run).then(res, rej); }
    };
    return qb;
  }

  window.supabase = { createClient() { return {
    from,
    storage: { from(bucket) { return {
      async upload(path, file) { rec('upload', bucket + ':' + path); if (M().uploadError) return { data: null, error: { message: 'x' } }; (M().objects = M().objects || {})[path] = file.size; return { data: { path }, error: null }; },
      async remove(paths) { rec('remove', paths.join(',')); if (M().removeError) return { data: null, error: { message: 'x' } }; paths.forEach((p) => { delete (M().objects || {})[p]; }); return { data: [], error: null }; },
      async createSignedUrl(path) { rec('signed', path); return { data: { signedUrl: location.origin + '/healthz?doc=' + encodeURIComponent(path) }, error: null }; },
      async download(path) { rec('download', path); const t = (M().fileText || {})[path]; if (t == null) return { data: null, error: { message: 'missing' } }; return { data: new Blob([t]), error: null }; }
    }; } },
    auth: {
      async getSession() { return { data: { session: current ? { access_token: 'tok-' + current, user: { id: 'user-' + current, email: current, user_metadata: (userRow() && userRow().meta) || {} } } : null } }; },
      async signUp({ email, password, options }) {
        rec('signUp', { email, meta: options && options.data, redirect: options && options.emailRedirectTo });
        if (M().signupError) return { data: {}, error: Object.assign({ message: M().signupError.message }, M().signupError) };
        if (M().signupHidden) return { data: { user: { email, identities: [] }, session: null }, error: null };
        if (M().users[email]) return { data: {}, error: { status: 422, message: 'User already registered' } };
        if (M().signupSession) { M().users[email] = { password, factor: false, profile: null, confirmed: true, meta: options && options.data }; current = email; aal = 'aal1'; return { data: { user: { email }, session: { access_token: 'tok-' + email } }, error: null }; }
        M().users[email] = { password, factor: false, profile: null, confirmed: false, meta: options && options.data };
        return { data: { user: { email }, session: null }, error: null };
      },
      async resend(args) { rec('resend', args); return { error: M().resendError ? { status: 429, message: 'rate' } : null }; },
      async signInWithPassword({ email, password }) {
        rec('signIn', email);
        const u = M().users[email];
        if (!u || u.password !== password) return { error: { status: 400, message: 'Invalid login credentials' } };
        if (u.confirmed === false) return { error: { status: 400, code: 'email_not_confirmed', message: 'Email not confirmed' } };
        current = email; aal = 'aal1'; return { data: {} };
      },
      async signOut() { current = null; aal = 'aal1'; if (cb) cb('SIGNED_OUT'); return {}; },
      async resetPasswordForEmail(email) { rec('reset', email); return { data: {} }; },
      async updateUser({ password }) { rec('updateUser', password); if (M().updateError) return { error: { message: M().updateError } }; userRow().password = password; return { data: {} }; },
      onAuthStateChange(fn) { cb = fn; return { data: { subscription: { unsubscribe() {} } } }; },
      mfa: {
        async getAuthenticatorAssuranceLevel() { return { data: { currentLevel: aal, nextLevel: verifiedFactors().length ? 'aal2' : 'aal1' } }; },
        async listFactors() { const v = verifiedFactors(); return { data: { totp: v, all: v.concat(unverified ? [unverified] : []) } }; },
        async unenroll({ factorId }) { rec('unenroll', factorId); unverified = null; return { data: {} }; },
        async enroll() {
          if (M().enrollError) return { error: { message: M().enrollError } };
          const id = 'new-' + nextId++; unverified = { id, factor_type: 'totp', status: 'unverified' };
          return { data: { id, totp: { qr_code: 'data:image/svg+xml;utf-8,<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>', secret: 'ABCDEFGHJKLMNPQR' } } };
        },
        async challengeAndVerify({ factorId, code }) {
          rec('verify', factorId + ':' + code);
          if (code !== '123456') return { error: { message: 'Invalid TOTP code entered' } };
          aal = 'aal2';
          if (unverified && unverified.id === factorId) { userRow().factor = true; unverified = null; }
          return { data: {} };
        }
      }
    },
    async rpc(name, args) {
      rec('rpc:' + name, args || null);
      if (name === 'delete_managed_setup' || name === 'delete_managed_building') {   // only before they have signed up
        const T = M().tables, one = name === 'delete_managed_building', pr = one ? (T.properties || []).find((x) => x.id === args.p_property) : null, co = (T.companies || []).find((c) => c.id === (one ? pr && pr.company_id : args.p_company));
        if (!co || co.subscription !== 'trial') return { data: null, error: { message: 'They have already signed up' } };
        const ids = (T.properties || []).filter((x) => (one ? x.id === pr.id : x.company_id === co.id)).map((x) => x.id);
        Object.keys(T).forEach((t) => { if (Array.isArray(T[t])) T[t] = T[t].filter((x) => !(ids.includes(x.property_id) || (t === 'properties' && ids.includes(x.id)) || (!one && (x.company_id === co.id || (t === 'companies' && x.id === co.id))))); });
        return { data: true, error: null };
      }
      if (name === 'site_scores') return { data: viewRows('property_summary', true) };
      if (name === 'clive_contact_key') return { data: cliveContactKey(args.p_email, args.p_name, args.p_town) };
      if (name === 'clive_is_duplicate') {
        const e1 = cliveFirstEmail(args.p_email), domain = e1.split('@')[1] || '', norm = cliveNormalise(args.p_name) + cliveNormalise(args.p_town), exclude = args.p_exclude_lead_id;
        const genericDomain = domain && CLIVE_GENERIC.includes(domain.split('.')[0]);
        const hit = (r) => (e1 && cliveFirstEmail(r.email) === e1) || (domain && !genericDomain && (r.domain || cliveFirstEmail(r.email).split('@')[1] || '') === domain) || (norm && (cliveNormalise(r.name) + cliveNormalise(r.town)) === norm);
        const contacted = (db().clive_contacted || []).filter((r) => !exclude || r.lead_id !== exclude);
        const leads = (db().clive_leads || []).filter((r) => !exclude || r.id !== exclude);
        return { data: (!!e1 || !!norm) && (contacted.some(hit) || leads.some(hit)) };
      }
      if (name === 'clive_team_score') {
        const tally = {};
        (db().clive_activity || []).forEach((a) => { if (a.by && /^(email sent|call made|follow-up sent|not needed|they replied|interested|offer sent|signed up|back from snooze|called back)/i.test(a.text || '')) tally[a.by] = (tally[a.by] || 0) + 1; });
        return { data: Object.entries(tally).map(([by, points]) => ({ by, points })).sort((a, b) => b.points - a.points) };
      }
      if (name === 'my_add_site_eligibility') {
        const c = (db().companies || [])[0] || {};
        const reason = (c.level || 1) !== 1 ? 'managed' : c.has_passport === false ? 'addons_only' : ['apple', 'google'].includes(c.billed_by) ? 'store' : c.free_access ? 'free_access' : !c.stripe_subscription_id ? 'no_subscription' : null;
        if (reason) return { data: { eligible: false, reason } };
        const yr = c.billing_interval === 'annual';
        return { data: { eligible: true, sites: (db().properties || []).length, interval: yr ? 'year' : 'month', per_site_pence: yr ? 8150 : 799, subscription_id: c.stripe_subscription_id } };
      }
      if (name === 'my_extras') return { data: M().extras || [
        { code: 'toolbox_talks', name: 'Toolbox Talks', description: 'Talks.', price_pence: 299, charged_per: 'company', owned: false },
        { code: 'staff_signin', name: 'Staff Clock In / Out', description: 'QR.', price_pence: 599, charged_per: 'site', owned: false }] };
      if (name === 'my_both_offer') {
        if (M().noBoth) return { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
        const own = (M().extras || []).filter((e) => e.owned && e.code !== 'posters').map((e) => e.code); if (own.length > 1) return { data: null, error: null };
        return { data: own.length ? { price_pence: 799, have: own[0] } : { price_pence: 799, save_pence: 99, yearly_pence: 8150, talks: 299, clock: 500, have: null }, error: null };
      }
      if (name === 'set_both_price') { M().bothPence = args.p_pence; return { data: args.p_pence, error: null }; }
      if (name === 'record_talk') {
        if (M().recordError) return { data: null, error: { message: 'x' } };
        const talk = (db().toolbox_talks || []).find((x) => x.id === args.p_talk);
        const sid = 'sess-' + ((db().talk_sessions || []).length + 1);
        (db().talk_sessions = db().talk_sessions || []).push({ id: sid, property_id: args.p_property, talk_id: args.p_talk, talk_title: talk.title, talk_category: talk.category, talk_points: talk.points, delivered_on: args.p_date, presenter: args.p_presenter, notes: args.p_notes });
        (db().talk_attendees = db().talk_attendees || []).push(...args.p_attendees.map((a, i) => ({ id: sid + '-a' + i, session_id: sid, full_name: a.name, signature: a.signature, signed_at: new Date().toISOString() })));
        return { data: sid };
      }
      if (name === 'complete_task') {
        const t = (db().tasks || []).find((x) => x.id === args.p_id); if (!t || t.status !== 'pending') return { data: null, error: { message: 'task_not_found' } };
        t.status = 'done'; t.completed_at = new Date().toISOString();
        if (t.repeat_months || (t.repeat_freq && t.repeat_freq !== 'none')) { db().tasks.push(Object.assign({}, t, { id: 'n-' + t.id, status: 'pending', completed_at: null, due_date: '2027-03-01' })); return { data: 'n-' + t.id }; }
        return { data: null };
      }
      if (name === 'public_prices') { const pp = M().prices || { monthly: [1499, 799], annual: [15290, 8150] }; return { data: Object.assign({ both_pence: M().bothPence || 799, extras: (M().extrasList || [{ code: 'toolbox_talks', name: 'Toolbox Talks', price_pence: 399, charged_per: 'company' }, { code: 'staff_signin', name: 'Staff Sign In/Out', price_pence: 699, charged_per: 'site' }]) }, pp), error: null }; }
      if (name === 'client_price_settings') return { data: M().clientPrices || { own: { mf: null, me: null, af: null, ae: null }, extras: {} }, error: null };
      if (name === 'my_prices') return { data: M().myPrices || null, error: null };
      if (name === 'set_prices') { M().prices = { monthly: [args.p_monthly_first, args.p_monthly_extra], annual: [args.p_annual_first, args.p_annual_extra] }; return { data: M().prices, error: null }; }
      if (name === 'set_extra_price') { const l = M().extrasList = M().extrasList || [{ code: 'toolbox_talks', name: 'Toolbox Talks', price_pence: 399, charged_per: 'company' }, { code: 'staff_signin', name: 'Staff Sign In/Out', price_pence: 699, charged_per: 'site' }]; const x = l.find((e) => e.code === args.p_code); if (x) x.price_pence = args.p_pence; return { data: args.p_pence, error: null }; }
      if (name === 'create_landlord') { (db().landlords = db().landlords || []).push({ id: 'ld' + (db().landlords.length + 1), name: args.p_name, contact_name: args.p_contact_name, contact_email: args.p_email, price_per_site_pence: args.p_price_pence, active: true, created_at: new Date().toISOString() }); return { data: 'ld' + db().landlords.length, error: null }; }
      if (name === 'landlord_overview') return { data: (M().llSites || []).filter((r) => r.landlord_id === args.p_landlord), error: null };
      if (name === 'my_landlord') return { data: M().landlord || null, error: null };
      if (name === 'my_landlord_link') return { data: M().landlordLink || [], error: null };
      if (name === 'landlord_site_checks') return { data: M().llChecks || [], error: null };
      if (name === 'set_landlord_price') { const l = db().landlords.find((x) => x.id === args.p_landlord); l.price_per_site_pence = args.p_price_pence; return { data: null, error: null }; }
      if (name === 'add_landlord_login') return { data: args.p_email === 'known@land.example', error: null };
      if (name === 'create_managed_code') { const r = { id: 'mc1', code: 'TC-MANAGE', kind: 'free', managed: true, managed_price_pence: args.p_price_pence, prospect_email: args.p_email, prospect_name: args.p_name, status: 'active', expires_at: new Date(Date.now() + 30 * 864e5).toISOString(), created_at: new Date().toISOString() }; (db().offer_codes = db().offer_codes || []).push(r); return { data: r }; }
      if (name === 'skip_task') {
        const t = (db().tasks || []).find((x) => x.id === args.p_id); if (!t || t.status !== 'pending' || !t.repeat_freq || t.repeat_freq === 'none') return { data: null, error: { message: 'task_not_found' } };
        t.due_date = '2027-03-08'; return { data: '2027-03-08' };
      }
      if (name === 'update_business') { const c = (db().companies || [])[0]; if (c) Object.assign(c, { contact_phone: args.p_phone, address: args.p_address }); return { data: null }; }
      if (name === 'update_site') { const p = (db().properties || []).find((x) => x.id === args.p_id); if (p) Object.assign(p, { name: args.p_name, address: args.p_address }); return { data: null }; }
      if (name === 'regen_clock_token') { if (M().regenError) return { data: null, error: { message: 'not_allowed' } }; const p = (db().properties || []).find((x) => x.id === args.p_property); if (p) p.clock_token = 'b'.repeat(32); return { data: p && p.clock_token }; }
      if (name === 'cancel_offer_code') { const r = (db().offer_codes || []).find((x) => x.id === args.p_id); if (r) r.status = 'cancelled'; return { data: 'cancelled' }; }
      if (name === 'attach_my_offer') { if (M().attachFail) return { data: null, error: { message: 'offer_invalid' } }; return { data: [{ discount_pence: 700, months: 12 }] }; }
      if (name === 'mfa_enforced') return { data: M().mfaEnforced === false ? false : true };
      if (name === 'passport_rights') return { data: [M().rights || { can_edit: true, can_manage: true }] };
      if (name === 'my_access' && M().accessError) return { data: null, error: { message: M().accessError } };
      if (name === 'my_access') return { data: [M().access || { state: 'ok', is_head: true }] };
      if (name === 'request_cancellation') { rec('cancel', 'x'); if (M().cancelError) return { data: null, error: { message: 'x' } }; M().access = { state: 'cancelling', is_head: true, ends_at: '2026-12-08T00:00:00Z', days_left: 30 }; return { data: '2026-12-08T00:00:00Z' }; }
      if (name === 'withdraw_cancellation') { M().access = { state: 'ok', is_head: true }; return { data: null }; }
      if (name === 'finish_setup') {
        if (M().setupError) return { data: null, error: { message: 'x' } };
        const c = (db().companies || [])[0]; if (c) c.setup_completed_at = new Date().toISOString();
        db().compliance_items = (db().compliance_items || []).concat((args.p_codes || []).map((code) => ({ id: 'i-' + code, title: (db().core_checks.find((x) => x.code === code) || {}).label, due_date: null })));
        return { data: (args.p_codes || []).length };
      }
      if (name === 'team_members') return { data: M().team.members };
      if (name === 'team_pending') return { data: M().team.pending };
      if (name === 'team_summary') return { data: [M().team.summary] };
      if (name === 'team_invite') {
        if (M().team.inviteError) return { data: null, error: { message: M().team.inviteError } };
        M().team.pending.push({ id: 'inv-' + (M().team.pending.length + 1), full_name: args.p_full_name, email: args.p_email, perm: args.p_perm, property_ids: args.p_property_ids });
        M().team.summary.used += 1; return { data: 'inv' };
      }
      if (name === 'team_cancel_invite') { M().team.pending = M().team.pending.filter((i) => i.id !== args.p_id); M().team.summary.used -= 1; return { data: null }; }
      if (name === 'team_set_access') { const u = M().team.members.find((x) => x.user_id === args.p_user); Object.assign(u, { perm: args.p_perm, property_ids: args.p_property_ids, active: args.p_active }); return { data: null }; }
      if (name === 'team_set_require_mfa') { M().team.summary.require_mfa = args.p_on; return { data: null }; }
      if (name === 'accept_invitation') {
        if (!userRow() || !userRow().invitedProfile) return { data: false };
        userRow().profile = userRow().invitedProfile; return { data: true };
      }
      if (name === 'signup_open') return { data: M().signupOpen === true };
      if (name === 'signup_company') {
        if (M().signupRpcError) return { data: null, error: { message: M().signupRpcError } };
        if (!userRow()) return { data: null, error: { message: 'not_signed_in' } };
        userRow().profile = { role_name: 'client_super', full_name: args.p_full_name, company_id: 'c-new', level: 1, mfa_required: true };
        return { data: 'c-new', error: null };
      }
      if (name !== 'auth_requirements' || !userRow() || !userRow().profile) return { data: [] };
      return { data: [M().mfaEnforced === false && userRow().profile.role_name !== 'client_site' ? Object.assign({}, userRow().profile, { mfa_required: false }) : userRow().profile] };
    }
  }; } };
})();
