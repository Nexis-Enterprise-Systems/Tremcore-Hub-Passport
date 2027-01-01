-- 0056 Landlord sub-hubs, phases 2 and 3: the landlord signs in, sees every site's doughnut, invites tenants, and tenants sign up from the invitation.
-- Run 0053, 0054 and 0055 first. Nothing here changes an existing customer.
--
-- Three ways a landlord can add a site:
--   tenant pays  + tenant runs it   : the tenant gets their own account at the landlord's fixed price
--   landlord pays + tenant runs it  : the tenant gets their own account; it stays open while the landlord's payments do
--   landlord pays + landlord runs it: the site sits in the landlord's own account, and they give each site its own login from there
-- What a landlord can see of a tenant: whether each check THE LANDLORD CHOSE is in date, and its due date. Never certificates, notes, tasks or anything else.

-- 1. New columns.
alter table landlords add column company_id uuid unique references companies(id) on delete set null,   -- the landlord's own account (their login, their payments, the sites they run)
  add column invited_at timestamptz, add column joined_at timestamptz, add column payment_pending_at timestamptz;
alter table landlord_sites add column company_id uuid references companies(id) on delete set null,       -- the tenant's own account
  add column address text check (address is null or char_length(address) <= 300), add column postcode text check (postcode is null or char_length(postcode) <= 12),
  add column tenant_name text not null default '' check (char_length(tenant_name) <= 120), add column tenant_business text not null default '' check (char_length(tenant_business) <= 160),
  add column price_pence int check (price_pence is null or price_pence between 1 and 100000), add column invited_at timestamptz, add column joined_at timestamptz;
alter table landlord_sites drop constraint if exists landlord_sites_status_check;
alter table landlord_sites add constraint landlord_sites_status_check check (status in ('draft', 'invited', 'active', 'cancelled'));   -- draft = waiting for the landlord's payment
alter table landlord_sites add constraint landlord_sites_who check (managed_by = 'tenant' or paid_by = 'landlord') not valid;
alter table companies drop constraint if exists companies_source_check;
alter table companies add constraint companies_source_check check (source in ('staff', 'self_signup', 'managed_setup', 'landlord', 'landlord_invite'));
alter table companies drop constraint if exists companies_billed_by_check;
alter table companies add constraint companies_billed_by_check check (billed_by in ('stripe', 'apple', 'google', 'none', 'landlord'));

-- The private links in the emails. Only our server can read these.
create table landlord_links (
  token text primary key default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  landlord_id uuid not null references landlords(id) on delete cascade,
  site_id uuid unique references landlord_sites(id) on delete cascade,      -- empty = the landlord's own invitation
  email text not null check (char_length(email) <= 200), sent_at timestamptz not null default now()
);
create unique index landlord_links_own on landlord_links(landlord_id) where site_id is null;
alter table landlord_links enable row level security;
revoke all on landlord_links from public, anon, authenticated;
grant all on landlord_links to service_role;
grant select, insert, update, delete on landlords, landlord_core, landlord_users, landlord_sites to service_role;
grant delete on landlords to authenticated;   -- staff only: the staff policy decides

-- 2. Who is a landlord. 2FA is required while it is being enforced, as it is for every head-office user.
create or replace function my_landlords() returns setof uuid language sql stable security definer set search_path = public as $$
  select lu.landlord_id from landlord_users lu join landlords l on l.id = lu.landlord_id where lu.user_id = auth.uid() and l.active and (landlord_aal2() or not mfa_enforced())
$$;
create or replace function my_landlord() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', l.id, 'name', l.name, 'contact', l.contact_name, 'email', l.contact_email, 'price_pence', l.price_per_site_pence, 'company_id', l.company_id,
      'paying', c.stripe_subscription_id is not null and c.subscription in ('active', 'past_due'), 'late', c.subscription = 'past_due',
      'pending', l.payment_pending_at is not null and l.payment_pending_at > now() - interval '14 days',
      'ending', c.access_ends_at)
  from landlords l left join companies c on c.id = l.company_id where l.id in (select my_landlords()) order by l.created_at limit 1
$$;

-- 3. The landlord's chosen checks go into every site, now and whenever they choose another one. Dates start empty, so they show as missing, never green.
create or replace function landlord_fill_core(p_landlord uuid, p_property uuid) returns void language sql security definer set search_path = public as $$
  insert into compliance_items(property_id, grp, title, basis, frequency_months)
  select p_property, cc.grp, cc.label, cc.basis, cc.frequency_months from landlord_core lc join core_checks cc on cc.code = lc.code
  where lc.landlord_id = p_landlord and not exists (select 1 from compliance_items ci where ci.property_id = p_property and ci.title = cc.label)
$$;
create or replace function landlord_core_added() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform landlord_fill_core(new.landlord_id, ls.property_id) from landlord_sites ls where ls.landlord_id = new.landlord_id and ls.property_id is not null and ls.status <> 'cancelled';
  return new;
end $$;
create trigger landlord_core_added after insert on landlord_core for each row execute function landlord_core_added();

-- 4. Money. A landlord pays their fixed price for every site they have agreed to pay for.
create or replace function landlord_paid_sites(p_landlord uuid, p_drafts boolean default false) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from landlord_sites where landlord_id = p_landlord and paid_by = 'landlord' and (status in ('invited', 'active') or (p_drafts and status = 'draft'))
$$;
create or replace function base_monthly_value(p_company uuid, n int) returns int
language sql stable security definer set search_path = public as $$
  select case
    when c.source = 'landlord' then coalesce((select l.price_per_site_pence * landlord_paid_sites(l.id) from landlords l where l.company_id = c.id), 0)
    when c.billed_by = 'landlord' then 0
    when c.level >= 2 and exists (select 1 from properties x where x.company_id = c.id and (x.managed_pence is not null or x.passport_pence is not null)) then managed_total(c.id)
    when c.level >= 2 and oc.managed then coalesce(oc.managed_price_pence, 0) * greatest(n, 1)
    when c.billed_by in ('apple', 'google') and c.site_cap is not null then band_monthly_value(c.site_cap, c.billing_interval)
    when not c.has_passport and c.package_code is null then 0
    when c.package_code is not null then
      case when c.billing_interval = 'annual' then round((yearly_of(pk.monthly_first_pence) + yearly_of(pk.monthly_extra_pence) * greatest(n - 1, 0)) / 12.0)::int
           else pk.monthly_first_pence + pk.monthly_extra_pence * greatest(n - 1, 0) end
    when c.billing_interval = 'annual' then round(((p -> 'annual' ->> 0)::int + (p -> 'annual' ->> 1)::int * greatest(n - 1, 0)) / 12.0)::int
    else (p -> 'monthly' ->> 0)::int + (p -> 'monthly' ->> 1)::int * greatest(n - 1, 0) end
  from companies c left join packages pk on pk.code = c.package_code left join offer_codes oc on oc.code = c.offer_code, client_prices(p_company) p where c.id = p_company
$$;
create or replace function landlord_revalue(p_landlord uuid) returns void language plpgsql security definer set search_path = public as $$
declare cid uuid; n int; xsum int; paid int;
begin
  select company_id into cid from landlords where id = p_landlord; if cid is null then return; end if;
  select count(*)::int into n from properties where company_id = cid; paid := landlord_paid_sites(p_landlord);
  select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = cid and status = 'active';
  update companies set monthly_value_pence = base_monthly_value(cid, n) + xsum, free_access = (paid = 0 and xsum = 0) where id = cid;
end $$;

-- 5. Adding a site. Nothing a landlord pays for opens until our server confirms the payment (landlord_release).
create or replace function landlord_add_site(p_landlord uuid, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare l landlords; sid uuid; nm text := cap_words(btrim(coalesce(p ->> 'name', ''))); ad text := nullif(btrim(coalesce(p ->> 'address', '')), ''); pc text := nullif(upper(btrim(coalesce(p ->> 'postcode', ''))), '');
  pays text := p ->> 'paid_by'; runs text := p ->> 'managed_by'; tn text := cap_words(btrim(coalesce(p ->> 'tenant_name', ''))); tb text := cap_words(btrim(coalesce(p ->> 'tenant_business', ''))); em text := nullif(lower(btrim(coalesce(p ->> 'email', ''))), '');
begin
  if p_landlord not in (select my_landlords()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into l from landlords where id = p_landlord for update;
  if l.company_id is null or not company_access_ok(l.company_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if char_length(nm) not between 1 and 120 or ad is null or char_length(ad) > 300 or pc is null or char_length(pc) > 12 or pays not in ('landlord', 'tenant') or runs not in ('landlord', 'tenant') or pays is null or runs is null
     or (runs = 'landlord' and pays = 'tenant') or char_length(tn) > 120 or char_length(tb) > 160 then raise exception 'invalid_details' using errcode = '22023'; end if;
  if runs = 'tenant' and (em is null or em !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or char_length(em) > 200 or tn = '') then raise exception 'invalid_details' using errcode = '22023'; end if;
  if not exists (select 1 from landlord_core where landlord_id = l.id) then raise exception 'choose_checks' using errcode = '22023'; end if;
  if (select count(*) from landlord_sites where landlord_id = l.id and status <> 'cancelled') >= 500 then raise exception 'too_many' using errcode = '22023'; end if;
  if runs = 'tenant' and exists (select 1 from landlord_sites where landlord_id = l.id and status <> 'cancelled' and tenant_email = em and lower(site_name) = lower(nm)) then raise exception 'already_added' using errcode = '23505'; end if;
  insert into landlord_sites(landlord_id, site_name, address, postcode, tenant_name, tenant_business, tenant_email, paid_by, managed_by, status, price_pence)
    values (l.id, nm, ad, pc, tn, tb, case when runs = 'tenant' then em end, pays, runs, case when pays = 'landlord' then 'draft' else 'invited' end, l.price_per_site_pence) returning id into sid;
  return jsonb_build_object('id', sid, 'status', case when pays = 'landlord' then 'draft' else 'invited' end);
end $$;

-- What the landlord's payment page or subscription should say. Our server only.
create or replace function landlord_billing(p_landlord uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('landlord', l.id, 'name', l.name, 'company_id', l.company_id, 'price', l.price_per_site_pence, 'paid', landlord_paid_sites(l.id), 'with_drafts', landlord_paid_sites(l.id, true),
    'subscription', c.stripe_subscription_id, 'customer', c.stripe_customer_id, 'state', c.subscription, 'email', l.contact_email, 'pending', l.payment_pending_at is not null and l.payment_pending_at > now() - interval '14 days')
  from landlords l join companies c on c.id = l.company_id where l.id = p_landlord
$$;
-- The payment is in place: open every site that was waiting for it. Returns the tenants to email.
create or replace function landlord_release(p_landlord uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare l landlords; s landlord_sites; pid uuid; out_ jsonb := '[]'::jsonb;
begin
  select * into l from landlords where id = p_landlord for update;
  if l.company_id is null then return out_; end if;
  perform set_config('tc.landlord', 'on', true);
  for s in select * from landlord_sites where landlord_id = l.id and status = 'draft' order by created_at, id loop
    if s.managed_by = 'landlord' then
      insert into properties(company_id, name, address, postcode) values (l.company_id, s.site_name, s.address, s.postcode) returning id into pid;
      perform landlord_fill_core(l.id, pid);
      update landlord_sites set status = 'active', property_id = pid, joined_at = now() where id = s.id;
    else
      update landlord_sites set status = 'invited' where id = s.id;
      out_ := out_ || jsonb_build_object('id', s.id);
    end if;
  end loop;
  perform set_config('tc.landlord', 'off', true);
  update landlords set payment_pending_at = null where id = l.id;
  perform landlord_revalue(l.id);
  return out_;
end $$;
create or replace function landlord_pending(p_company uuid, p_on boolean) returns void language sql security definer set search_path = public as $$
  update landlords set payment_pending_at = case when p_on then now() end where company_id = p_company
$$;
-- Something they added but have not paid for.
create or replace function landlord_drop_draft(p_site uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from landlord_sites s using landlords l where s.id = p_site and s.status = 'draft' and l.id = s.landlord_id and l.id in (select my_landlords()) and (l.payment_pending_at is null or l.payment_pending_at < now() - interval '14 days');
  return found;
end $$;

-- 6. A site leaves. The tenant keeps their own account: if the landlord was paying, they have 30 days before they are asked to pay (at the same price) themselves.
create or replace function landlord_let_go(p_company uuid, p_price int) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into company_prices(company_id, monthly_first, annual_first) values (p_company, greatest(p_price, 100), greatest(yearly_of(p_price), 100)) on conflict (company_id) do nothing;
  update companies set billed_by = 'stripe', free_access = false, subscription = 'trial', trial_ends_at = now() + interval '30 days', payment_failed_at = null where id = p_company and billed_by = 'landlord';
end $$;
create or replace function landlord_remove_site(p_site uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare s landlord_sites; l landlords; r jsonb;
begin
  select ls.* into s from landlord_sites ls where ls.id = p_site and ls.landlord_id in (select my_landlords()) for update;
  if s.id is null or s.status = 'cancelled' then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into l from landlords where id = s.landlord_id;
  r := jsonb_build_object('landlord', l.id, 'landlord_name', l.name, 'was', s.status, 'paid_by', s.paid_by, 'managed_by', s.managed_by, 'site', s.site_name, 'name', s.tenant_name, 'email', s.tenant_email, 'joined', s.company_id is not null, 'price', s.price_pence);
  if s.managed_by = 'landlord' and s.property_id is not null then delete from properties where id = s.property_id and company_id = l.company_id;
  elsif s.company_id is not null and s.paid_by = 'landlord' then perform landlord_let_go(s.company_id, coalesce(s.price_pence, l.price_per_site_pence));
  end if;
  delete from landlord_links where site_id = s.id;
  update landlord_sites set status = 'cancelled', property_id = null where id = s.id;
  perform landlord_revalue(l.id);
  return r;
end $$;

-- The landlord's own payments decide whether the accounts they pay for stay open.
create or replace function landlord_follow() returns trigger language plpgsql security definer set search_path = public as $$
declare t record;
begin
  if new.subscription is not distinct from old.subscription then return new; end if;
  if new.source = 'landlord_invite' and new.subscription = 'active' then
    update landlord_sites set status = 'active', joined_at = coalesce(joined_at, now()) where company_id = new.id and status = 'invited';
  elsif new.source = 'landlord' then
    if new.subscription = 'past_due' then update companies set subscription = 'past_due' where billed_by = 'landlord' and id in (select s.company_id from landlord_sites s join landlords l on l.id = s.landlord_id where l.company_id = new.id and s.status = 'active');
    elsif new.subscription = 'active' then update companies set subscription = 'active' where billed_by = 'landlord' and subscription = 'past_due' and id in (select s.company_id from landlord_sites s join landlords l on l.id = s.landlord_id where l.company_id = new.id and s.status = 'active');
    elsif new.subscription = 'cancelled' then
      for t in select s.id, s.company_id, coalesce(s.price_pence, l.price_per_site_pence) as price from landlord_sites s join landlords l on l.id = s.landlord_id where l.company_id = new.id and s.paid_by = 'landlord' and s.managed_by = 'tenant' and s.status = 'active' loop
        perform landlord_let_go(t.company_id, t.price); update landlord_sites set paid_by = 'tenant' where id = t.id;
      end loop;
    end if;
  end if;
  return new;
end $$;
create trigger companies_landlord_follow after update of subscription on companies for each row execute function landlord_follow();
-- A landlord's sites are only ever added through the steps above, so none can be added without being paid for.
create or replace function landlord_sites_only() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('tc.landlord', true), '') <> 'on' and exists (select 1 from companies where id = new.company_id and source = 'landlord') then raise exception 'landlord_sites_only' using errcode = '42501'; end if;
  return new;
end $$;
create trigger properties_landlord before insert on properties for each row execute function landlord_sites_only();

-- 7. What the landlord sees. Counts and statuses of THEIR chosen checks only. A chosen check the tenant has removed counts as missing: nothing is hidden.
drop function if exists landlord_overview(uuid);
create function landlord_overview(p_landlord uuid) returns table (
  landlord_site_id uuid, property_id uuid, site_name text, address text, postcode text, tenant text, tenant_name text, tenant_email text, status text, paid_by text, managed_by text, price_pence int, invited_at timestamptz, joined_at timestamptz, account text,
  green bigint, amber bigint, red bigint, missing bigint, total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not ((is_tremcore() and mfa_ok()) or p_landlord in (select my_landlords())) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query
    select ls.id, ls.property_id, coalesce(pr.name, ls.site_name)::text, coalesce(pr.address, ls.address)::text, coalesce(pr.postcode, ls.postcode)::text, coalesce(nullif(c.name, ''), nullif(ls.tenant_business, ''), ls.tenant_name)::text, ls.tenant_name, ls.tenant_email, ls.status, ls.paid_by, ls.managed_by, ls.price_pence, ls.invited_at, ls.joined_at,
      case when ls.status = 'active' and ls.property_id is null then 'left' when c.id is null then 'none' when c.subscription = 'trial' and c.trial_ends_at > now() then 'notice' when c.subscription = 'trial' then 'unpaid' when c.subscription = 'past_due' then 'late' when c.subscription = 'cancelled' or c.access_ends_at is not null then 'ending' else 'ok' end,
      count(k.code) filter (where k.st = 'green'), count(k.code) filter (where k.st = 'amber'), count(k.code) filter (where k.st = 'red'), count(k.code) filter (where k.st = 'missing'), count(k.code)
    from landlord_sites ls
    left join properties pr on pr.id = ls.property_id
    left join companies c on c.id = ls.company_id
    left join lateral (select cc.code, coalesce((select s.status from compliance_status s where s.property_id = ls.property_id and s.title = cc.label order by s.due_date nulls last limit 1), 'missing') as st
      from landlord_core lc join core_checks cc on cc.code = lc.code where lc.landlord_id = ls.landlord_id and ls.property_id is not null) k on true
    where ls.landlord_id = p_landlord and ls.status <> 'cancelled'
    group by ls.id, pr.id, c.id
    order by 3;
end $$;
-- One site's checks. The landlord only: Tremcore staff see the counts above, never a Self-Managed site's records.
create or replace function landlord_site_checks(p_site uuid) returns table (code text, title text, grp text, status text, due_date date, days_left int) language plpgsql stable security definer set search_path = public as $$
declare s landlord_sites;
begin
  select ls.* into s from landlord_sites ls where ls.id = p_site and ls.landlord_id in (select my_landlords()) and ls.status <> 'cancelled';
  if s.id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select cc.code, cc.label, cc.grp, coalesce(i.status, 'missing')::text, i.due_date, i.days_left::int
    from landlord_core lc join core_checks cc on cc.code = lc.code
    left join lateral (select x.status, x.due_date, x.days_left from compliance_status x where x.property_id = s.property_id and x.title = cc.label order by x.due_date nulls last limit 1) i on true
    where lc.landlord_id = s.landlord_id order by cc.sort;
end $$;
-- The tenant can always see who their landlord is here and exactly which checks are shared.
create or replace function my_landlord_link() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('landlord', l.name, 'site', coalesce(pr.name, ls.site_name), 'paid_by', ls.paid_by, 'codes', (select coalesce(jsonb_agg(cc.code order by cc.sort), '[]') from landlord_core lc join core_checks cc on cc.code = lc.code where lc.landlord_id = l.id),
    'checks', (select coalesce(jsonb_agg(cc.label order by cc.sort), '[]') from landlord_core lc join core_checks cc on cc.code = lc.code where lc.landlord_id = l.id))), '[]'::jsonb)
  from landlord_sites ls join landlords l on l.id = ls.landlord_id left join properties pr on pr.id = ls.property_id where ls.company_id is not null and ls.company_id = my_company() and ls.status <> 'cancelled'
$$;

-- 8. Invitations. Only our server can ask, with the long private code from the emailed button; it works until they join, or 60 days after it was last sent.
create or replace function landlord_link(p_landlord uuid, p_site uuid, p_email text) returns text language plpgsql security definer set search_path = public as $$
declare t text; em text := lower(btrim(p_email));
begin
  if p_site is null then
    if not exists (select 1 from landlords where id = p_landlord and active and joined_at is null) then return null; end if;
    insert into landlord_links(landlord_id, email) values (p_landlord, em) on conflict (landlord_id) where site_id is null do update set email = excluded.email, sent_at = now() returning token into t;
    update landlords set invited_at = now(), contact_email = em where id = p_landlord;
  else
    if not exists (select 1 from landlord_sites where id = p_site and landlord_id = p_landlord and status = 'invited' and managed_by = 'tenant' and company_id is null) then return null; end if;
    insert into landlord_links(landlord_id, site_id, email) values (p_landlord, p_site, em) on conflict (site_id) do update set email = excluded.email, sent_at = now() returning token into t;
    update landlord_sites set invited_at = now(), tenant_email = em where id = p_site;
  end if;
  return t;
end $$;
create or replace function landlord_invite_info(p_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select case when k.site_id is null then jsonb_build_object('kind', 'landlord', 'landlord_id', l.id, 'landlord', l.name, 'contact', l.contact_name, 'email', k.email, 'price_pence', l.price_per_site_pence)
    else jsonb_build_object('kind', 'tenant', 'landlord_id', l.id, 'site_id', s.id, 'landlord', l.name, 'contact', s.tenant_name, 'email', k.email, 'site', s.site_name, 'address', s.address, 'postcode', s.postcode, 'paid_by', s.paid_by, 'price_pence', s.price_pence,
      'company_id', s.company_id, 'checks', (select coalesce(jsonb_agg(cc.label order by cc.sort), '[]') from landlord_core lc join core_checks cc on cc.code = lc.code where lc.landlord_id = l.id)) end
  from landlord_links k join landlords l on l.id = k.landlord_id left join landlord_sites s on s.id = k.site_id
  where k.token = p_token and char_length(p_token) = 64 and l.active and k.sent_at > now() - interval '60 days'
    and case when k.site_id is null then l.joined_at is null else s.status = 'invited' and (s.company_id is null or exists (select 1 from companies c where c.id = s.company_id and c.subscription = 'trial')) end
$$;
-- Joins a login to the invitation it was sent to.
create or replace function landlord_join(p_token text, p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb; l landlords; s landlord_sites; pf profiles; cid uuid; pid uuid; k landlord_links;
begin
  select * into k from landlord_links where token = p_token; if k.token is null then raise exception 'invite_ended' using errcode = '22023'; end if;
  select * into l from landlords where id = k.landlord_id for update;
  if k.site_id is not null then select * into s from landlord_sites where id = k.site_id for update; end if;
  d := landlord_invite_info(p_token); if d is null then raise exception 'invite_ended' using errcode = '22023'; end if;
  select * into pf from profiles where id = p_user;
  if pf.id is not null and (s.company_id is null or pf.company_id is distinct from s.company_id) then raise exception 'email_in_use' using errcode = '23505'; end if;
  if k.site_id is null then
    insert into companies(name, level, subscription, contact_name, contact_email, source, billed_by, free_access, setup_completed_at) values (l.name, 1, 'active', l.contact_name, k.email, 'landlord', 'none', true, now()) returning id into cid;
    insert into profiles(id, full_name, role, company_id, perm) values (p_user, l.contact_name, 'client_super', cid, 'full');
    insert into landlord_users(user_id, landlord_id) values (p_user, l.id) on conflict do nothing;
    update landlords set company_id = cid, joined_at = now() where id = l.id;
    delete from landlord_links where token = p_token;
    return d || jsonb_build_object('company_id', cid, 'pay', false);
  end if;
  if s.company_id is null then
    insert into companies(name, level, subscription, trial_ends_at, contact_name, contact_email, source, billed_by, free_access)
      values (coalesce(nullif(s.tenant_business, ''), s.site_name), 1, (case when s.paid_by = 'landlord' then 'active' else 'trial' end)::sub_status, case when s.paid_by = 'tenant' then now() end, s.tenant_name, k.email, 'landlord_invite', case when s.paid_by = 'landlord' then 'landlord' else 'stripe' end, s.paid_by = 'landlord') returning id into cid;
    insert into properties(company_id, name, address, postcode) values (cid, s.site_name, s.address, s.postcode) returning id into pid;
    if s.paid_by = 'tenant' then insert into company_prices(company_id, monthly_first, annual_first) values (cid, greatest(s.price_pence, 100), greatest(yearly_of(s.price_pence), 100)); end if;
    insert into profiles(id, full_name, role, company_id, perm) values (p_user, s.tenant_name, 'client_super', cid, 'full');
    perform landlord_fill_core(l.id, pid);
    update landlord_sites set company_id = cid, property_id = pid, status = case when s.paid_by = 'landlord' then 'active' else status end, joined_at = case when s.paid_by = 'landlord' then now() end where id = s.id;
    if s.paid_by = 'landlord' then delete from landlord_links where token = p_token; end if;
  else
    cid := s.company_id;
    if pf.id is null then insert into profiles(id, full_name, role, company_id, perm) values (p_user, s.tenant_name, 'client_super', cid, 'full'); end if;
  end if;
  return d || jsonb_build_object('company_id', cid, 'pay', s.paid_by = 'tenant');
end $$;
create or replace function landlord_accept(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb; uid uuid;
begin
  d := landlord_invite_info(p_token); if d is null then raise exception 'invite_ended' using errcode = '22023'; end if;
  select a.id into uid from auth.users a where lower(a.email) = d ->> 'email' order by a.created_at desc limit 1;
  if uid is null then raise exception 'no_login' using errcode = '22023'; end if;
  return landlord_join(p_token, uid);
end $$;
-- They already had a login, or the page closed half way: signing in with the invited email (confirmed) picks the invitation up again.
create or replace function join_landlord_invite() returns boolean language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); mail text; t text;
begin
  if uid is null or exists (select 1 from profiles where id = uid) then return false; end if;
  select lower(a.email) into mail from auth.users a where a.id = uid and a.email_confirmed_at is not null; if mail is null then return false; end if;
  select k.token into t from landlord_links k where k.email = mail and landlord_invite_info(k.token) is not null order by k.sent_at desc limit 1; if t is null then return false; end if;
  perform landlord_join(t, uid); return true;
end $$;

-- 9. Staff: change the fixed price, or delete a landlord, only before anything depends on it.
create or replace function set_landlord_price(p_landlord uuid, p_price_pence int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not (is_tremcore() and mfa_ok()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_price_pence is null or p_price_pence not between 100 and 100000 then raise exception 'invalid_price' using errcode = '22023'; end if;
  perform 1 from landlords where id = p_landlord for update;
  if exists (select 1 from landlord_sites where landlord_id = p_landlord and status <> 'cancelled') then raise exception 'they already have sites at this price' using errcode = '22023'; end if;
  update landlords set price_per_site_pence = p_price_pence where id = p_landlord;
end $$;
create or replace function landlord_keep() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.joined_at is not null then raise exception 'they have already joined' using errcode = '22023'; end if;
  return old;
end $$;
create trigger landlords_keep before delete on landlords for each row execute function landlord_keep();

-- 10. "Pay now" and "Cancel" for these accounts.
create or replace function billing_plan() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('package_code', c.package_code, 'has_passport', c.has_passport, 'signup_extras', to_jsonb(c.signup_extras), 'landlord', case when c.source in ('landlord', 'landlord_invite') then c.source end, 'landlord_pays', c.billed_by = 'landlord', 'prices', case when c.source = 'landlord_invite' then client_prices(c.id) end)
    || case when c.source = 'managed_setup' then jsonb_build_object('managed', true, 'managed_total', managed_total(c.id), 'pending', exists (select 1 from managed_setups s where s.company_id = c.id and s.payment_pending_at > now() - interval '14 days')) else '{}'::jsonb end
  from profiles p join companies c on c.id = p.company_id where p.id = auth.uid() and p.active and p.role = 'client_super'
$$;
do $$ declare d text; n text; begin
  d := pg_get_functiondef('request_cancellation()'::regprocedure);
  n := replace(d, 'select * into c from companies where id = cid;', 'select * into c from companies where id = cid;' || chr(10) || '  if c.billed_by = ''landlord'' then raise exception ''landlord_pays'' using errcode = ''42501''; end if;');
  if n = d then raise exception 'request_cancellation is not the version expected'; end if; execute n;
  d := pg_get_functiondef('my_add_site_eligibility()'::regprocedure);
  n := replace(d, 'if c.level <> 1 then', 'if c.source = ''landlord'' then return jsonb_build_object(''eligible'', false, ''reason'', ''landlord''); end if;' || chr(10) || '  if c.level <> 1 then');
  if n = d then raise exception 'my_add_site_eligibility is not the version expected'; end if; execute n;
end $$;

-- 11. Who may call what.
do $$ declare f text; begin
  foreach f in array array['landlord_fill_core(uuid, uuid)', 'landlord_core_added()', 'landlord_paid_sites(uuid, boolean)', 'landlord_revalue(uuid)', 'landlord_billing(uuid)', 'landlord_release(uuid)', 'landlord_pending(uuid, boolean)', 'landlord_let_go(uuid, int)',
      'landlord_follow()', 'landlord_sites_only()', 'landlord_link(uuid, uuid, text)', 'landlord_invite_info(text)', 'landlord_join(text, uuid)', 'landlord_accept(text)', 'landlord_keep()'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated'; execute 'grant execute on function ' || f || ' to service_role';
  end loop;
  foreach f in array array['my_landlord()', 'my_landlords()', 'landlord_add_site(uuid, jsonb)', 'landlord_drop_draft(uuid)', 'landlord_remove_site(uuid)', 'landlord_overview(uuid)', 'landlord_site_checks(uuid)', 'my_landlord_link()', 'join_landlord_invite()', 'set_landlord_price(uuid, int)', 'billing_plan()'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;
notify pgrst, 'reload schema';
