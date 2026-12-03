-- 0049: buying inside the phone app through Apple and Google (RevenueCat in between), 3 Dec 2026. See docs/IN-APP-PURCHASES.md.
-- The server receives RevenueCat's webhook, checks it, and calls store_apply with the service key. Nothing else can open or close
-- a store-bought subscription or add-on. The stores cannot charge per site, so a store passport comes in SITE BANDS (1, 3, 6, 10)
-- and the band becomes a cap on the number of sites. Add-ons bought in a store are one flat price per business.

-- ───────────── where a subscription / add-on was bought ─────────────
alter table companies add column billed_by text not null default 'stripe' check (billed_by in ('stripe', 'apple', 'google', 'none'));   -- (companies.source already means where the sign-up came from)
alter table companies add column site_cap int check (site_cap is null or site_cap between 1 and 100);
alter table companies add column store_product text;
alter table companies add column store_expires_at timestamptz;
update companies set billed_by = 'none' where free_access or (stripe_subscription_id is null and subscription = 'active');
alter table company_extras add column source text not null default 'stripe' check (source in ('stripe', 'apple', 'google', 'package', 'tremcore'));
alter table company_extras add column store_expires_at timestamptz;
update company_extras set source = 'tremcore' where price_pence = 0 and stripe_item_id is null;

-- Every store event once (RevenueCat retries; the id stays the same).
create table store_events (
  id text primary key,
  event_type text not null,
  received_at timestamptz not null default now()
);
alter table store_events enable row level security;
revoke all on store_events from public, anon, authenticated;
grant all on store_events to service_role;

-- A store band caps the sites. Adding one more is refused for everyone (Tremcore can raise the cap by hand if ever needed).
create or replace function properties_site_cap() returns trigger language plpgsql security definer set search_path = public as $$
declare cap int; n int;
begin
  select site_cap into cap from companies where id = new.company_id;
  if cap is not null then
    select count(*) into n from properties where company_id = new.company_id;
    if n >= cap then raise exception 'site_cap_reached' using errcode = '23514'; end if;
  end if;
  return new;
end $$;
create trigger properties_a_site_cap before insert on properties for each row execute function properties_site_cap();

-- The monthly value of a store passport band: the hub's standard prices at the top of the band (for the revenue figures only; the store charges what the store lists).
create or replace function band_monthly_value(p_band int, p_interval text) returns int language sql stable security definer set search_path = public as $$
  select case when p_interval = 'annual'
    then round((yearly_of((p -> 'monthly' ->> 0)::int) + yearly_of((p -> 'monthly' ->> 1)::int) * greatest(p_band - 1, 0)) / 12.0)::int
    else (p -> 'monthly' ->> 0)::int + (p -> 'monthly' ->> 1)::int * greatest(p_band - 1, 0) end
  from (select coalesce((select value from app_settings where key = 'prices'), '{"monthly":[1499,799],"annual":[15290,8150]}'::jsonb) as p) s
$$;
revoke all on function band_monthly_value(int, text) from public, anon, authenticated;
grant execute on function band_monthly_value(int, text) to service_role;

-- base_monthly_value: a store band is worth the band price; everything else as before (0048).
create or replace function base_monthly_value(p_company uuid, n int) returns int
language sql stable security definer set search_path = public as $$
  select case
    when c.billed_by in ('apple', 'google') and c.site_cap is not null then band_monthly_value(c.site_cap, c.billing_interval)
    when not c.has_passport and c.package_code is null then 0
    when c.package_code is not null then
      case when c.billing_interval = 'annual' then round((yearly_of(pk.monthly_first_pence) + yearly_of(pk.monthly_extra_pence) * greatest(n - 1, 0)) / 12.0)::int
           else pk.monthly_first_pence + pk.monthly_extra_pence * greatest(n - 1, 0) end
    when c.billing_interval = 'annual' then round(((p -> 'annual' ->> 0)::int + (p -> 'annual' ->> 1)::int * greatest(n - 1, 0)) / 12.0)::int
    else (p -> 'monthly' ->> 0)::int + (p -> 'monthly' ->> 1)::int * greatest(n - 1, 0) end
  from companies c left join packages pk on pk.code = c.package_code, client_prices(p_company) p where c.id = p_company
$$;

-- ───────────── the one door for store events (service key only) ─────────────
-- p_action: start (first purchase or renewal), cancel (auto-renew switched off; paid until p_expires), uncancel, expire (access ends now), issue (payment failed; nothing changes yet).
-- p_product: tremcore_passport_<1|3|6|10> or tremcore_<add-on code>, followed by _month/_year (Apple) or :month/:year (Google).
create or replace function store_apply(p_event_id text, p_event_type text, p_user uuid, p_product text, p_action text, p_source text, p_expires timestamptz)
returns text language plpgsql security definer set search_path = public as $$
declare c companies; pf profiles; m text[]; xcode text; band int; per text; n int; xsum int; e extras; fresh int;
begin
  if p_action not in ('start', 'cancel', 'uncancel', 'expire', 'issue') or p_source not in ('apple', 'google') then raise exception 'invalid_details' using errcode = '22023'; end if;
  insert into store_events(id, event_type) values (p_event_id, p_event_type) on conflict do nothing;
  get diagnostics fresh = row_count;
  if fresh = 0 then return 'duplicate'; end if;
  m := regexp_match(coalesce(p_product, ''), '^tremcore_(passport_(1|3|6|10)|toolbox_talks|staff_signin|posters)[_:](month|year)$');
  if m is null then return 'unknown_product'; end if;
  xcode := m[1]; band := m[2]::int; per := m[3];
  select * into pf from profiles where id = p_user and active and role = 'client_super';
  if not found then return 'unknown_company'; end if;
  select * into c from companies where id = pf.company_id;
  if c.id is null then return 'unknown_company'; end if;
  if p_action = 'issue' then return 'noted'; end if;

  if band is not null then   -- ── the passport itself ──
    if c.level <> 1 then return 'not_self_managed'; end if;
    if p_action = 'start' then
      if c.billed_by not in ('apple', 'google') and c.subscription = 'active' then return 'already_subscribed'; end if;   -- a Stripe account is not re-billed by a store
      update companies set subscription = 'active', has_passport = true, free_access = false, billed_by = p_source, site_cap = band, store_product = p_product, store_expires_at = p_expires,
        billing_interval = case when per = 'year' then 'annual' else 'monthly' end, access_ends_at = null, cancel_requested_at = null, payment_failed_at = null, trial_ends_at = null
        where id = c.id;
    elsif c.billed_by <> p_source then return 'other_source';
    elsif p_action = 'cancel' then update companies set access_ends_at = coalesce(p_expires, now()), cancel_requested_at = now(), store_expires_at = p_expires where id = c.id;
    elsif p_action = 'uncancel' then update companies set access_ends_at = null, cancel_requested_at = null, store_expires_at = p_expires where id = c.id;
    else update companies set subscription = 'cancelled', access_ends_at = coalesce(access_ends_at, now()), store_expires_at = p_expires where id = c.id;
    end if;
  else   -- ── an add-on ──
    select * into e from extras where extras.code = xcode and active;
    if not found then return 'unknown_product'; end if;
    if p_action = 'start' then
      insert into company_extras(company_id, extra_code, status, price_pence, quantity, started_at, access_ends_at, cancel_requested_at, stripe_item_id, billing_interval, source, store_expires_at)
        values (c.id, e.code, 'active', e.price_pence, 1, now(), null, null, null, per, p_source, p_expires)
        on conflict (company_id, extra_code) do update set status = 'active', price_pence = excluded.price_pence, quantity = 1, started_at = now(), access_ends_at = null, cancel_requested_at = null,
          stripe_item_id = null, billing_interval = excluded.billing_interval, source = excluded.source, store_expires_at = excluded.store_expires_at;
    elsif not exists (select 1 from company_extras x where x.company_id = c.id and x.extra_code = e.code and x.source = p_source) then return 'other_source';
    elsif p_action = 'cancel' then update company_extras set status = 'cancelling', cancel_requested_at = now(), access_ends_at = coalesce(p_expires, now()), store_expires_at = p_expires where company_id = c.id and extra_code = e.code;
    elsif p_action = 'uncancel' then update company_extras set status = 'active', cancel_requested_at = null, access_ends_at = null, store_expires_at = p_expires where company_id = c.id and extra_code = e.code;
    else update company_extras set status = 'cancelled', access_ends_at = coalesce(access_ends_at, now()), store_expires_at = p_expires where company_id = c.id and extra_code = e.code;
    end if;
  end if;
  select count(*)::int into n from properties where company_id = c.id;
  select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = c.id and status = 'active';
  update companies set monthly_value_pence = base_monthly_value(c.id, n) + xsum where id = c.id;
  return 'applied';
end $$;
revoke all on function store_apply(text, text, uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function store_apply(text, text, uuid, text, text, text, timestamptz) to service_role;

-- What the app needs to know: where each add-on was bought (a store add-on is cancelled in the phone's subscription settings, not through us).
drop function if exists my_extras();
create or replace function my_extras()
returns table (code text, name text, description text, price_pence int, charged_per text, owned boolean, yearly_pence int, billing_interval text, source text)
language sql stable security definer set search_path = public as $$
  select e.code, e.name, e.description, coalesce(o.price_pence, e.price_pence), e.charged_per, coalesce(my_company() is not null and has_extra(my_company(), e.code), false),
         case when o.price_pence is not null then (round(o.price_pence * 12 * 0.85 / 10.0)::int) * 10 else e.yearly_pence end,
         (select ce.billing_interval from company_extras ce where ce.company_id = my_company() and ce.extra_code = e.code and ce.status in ('active', 'cancelling')),
         (select ce.source from company_extras ce where ce.company_id = my_company() and ce.extra_code = e.code and ce.status in ('active', 'cancelling'))
  from extras e left join company_extra_prices o on o.company_id = my_company() and o.extra_code = e.code where e.active order by e.code
$$;
revoke all on function my_extras() from public, anon;
grant execute on function my_extras() to authenticated;

-- The hub's overview names the store.
create or replace view account_overview as
select
  u.email,
  coalesce(nullif(p.full_name, ''), '(no name)') as name,
  case
    when p.id is null then 'NO ACCESS: login has no profile'
    when p.role = 'tremcore_admin' then 'HUB: administrator'
    when p.role = 'tremcore_staff' then 'HUB: staff'
    when p.role = 'client_super' then 'CUSTOMER: head office'
    when p.role = 'client_site' then 'CUSTOMER: site user (' || p.perm || ')'
  end as account_type,
  c.name as company,
  (case when c.id is null then null when not c.has_passport then 'Add-ons only' when c.package_code is not null then 'Package: ' || coalesce((select name from packages k where k.code = c.package_code), c.package_code)
       when c.level = 1 then 'Self-Managed' when c.level = 2 then 'Managed Compliance' when c.level = 3 then 'Property & Compliance Managed' end)
    || case when c.billed_by = 'apple' then ' (Apple, up to ' || c.site_cap || ' sites)' when c.billed_by = 'google' then ' (Google, up to ' || c.site_cap || ' sites)' else '' end as plan,
  c.subscription::text as subscription,
  case when p.id is null then null when p.active then 'active' else 'switched off' end as access,
  case when u.email_confirmed_at is null then 'not confirmed' else 'confirmed' end as email_status,
  u.last_sign_in_at as last_signed_in,
  u.created_at as created,
  u.id as user_id
from auth.users u
left join profiles p on p.id = u.id
left join companies c on c.id = p.company_id
order by (case when p.role in ('tremcore_admin', 'tremcore_staff') then 0 when p.id is null then 2 else 1 end), c.name nulls first, u.email;
revoke all on account_overview from anon, authenticated;
