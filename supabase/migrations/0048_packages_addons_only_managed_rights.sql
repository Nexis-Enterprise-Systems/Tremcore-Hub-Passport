-- 0048: three changes to what a client can have and do (1 Dec 2026).
--
-- (1) Managed clients (Levels 2 and 3): the COMPLIANCE RECORDS are view-only (Tremcore maintains them: the checks, their dates,
--     certificates and renewals), but everything else now follows the same rules as a Self-Managed client: My Tasks, Emergency
--     Information, Staff Clock In / Out, shifts, Toolbox Talks, posters. Before this, a managed client could change nothing at all.
--     Certificates can still be opened and downloaded.
-- (2) Packages: Tremcore builds named bundles in the hub (for example "Self-Managed + Clock In / Out", £17 a month for the first site)
--     with their own price. A package may or may not include the Compliance Passport; the add-ons it includes open at no extra charge.
-- (3) Add-ons only: a business can sign up for add-ons without the Compliance Passport (has_passport = false). Their app shows only what
--     they bought: no compliance records, tasks or emergency information, which the database hides from them as well.

-- ───────────── companies ─────────────
alter table companies add column has_passport boolean not null default true;
alter table companies add column package_code text;
alter table companies add column signup_extras text[];   -- add-ons chosen at an add-ons-only sign-up; opened when the first payment clears

-- ───────────── packages ─────────────
create table packages (
  code text primary key check (code ~ '^[a-z0-9][a-z0-9-]{1,39}$'),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 400),
  includes_passport boolean not null default true,
  extras text[] not null default '{}',
  monthly_first_pence int not null check (monthly_first_pence between 100 and 100000),   -- first site, a month, before VAT
  monthly_extra_pence int not null default 0 check (monthly_extra_pence between 0 and 100000),   -- each extra site, a month
  active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table companies add constraint companies_package_fk foreign key (package_code) references packages(code) on delete set null;
alter table packages enable row level security;
create policy packages_read on packages for select using (auth.uid() is not null and (active or is_tremcore()));
grant select on packages to authenticated;

-- Yearly = 12 months less 15%, to the nearest 10p (the same rule as add-ons and the standard prices).
create or replace function yearly_of(p_monthly int) returns int language sql immutable as $$
  select (round(p_monthly * 12 * 0.85 / 10.0)::int) * 10
$$;

-- Administrators (with 2FA) make or change a package. Extras must be real, active add-ons.
create or replace function set_package(p_code text, p_name text, p_description text, p_includes_passport boolean, p_extras text[], p_monthly_first int, p_monthly_extra int, p_active boolean default true, p_sort int default 0)
returns packages language plpgsql security definer set search_path = public as $$
declare r packages; cd text := lower(btrim(coalesce(p_code, ''))); xs text[] := coalesce(p_extras, '{}'::text[]); x text;
begin
  if not (mfa_ok() and is_tremcore_admin()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if cd !~ '^[a-z0-9][a-z0-9-]{1,39}$' or char_length(btrim(coalesce(p_name, ''))) not between 1 and 80 or char_length(coalesce(p_description, '')) > 400
     or coalesce(p_monthly_first, 0) not between 100 and 100000 or coalesce(p_monthly_extra, -1) not between 0 and 100000 then
    raise exception 'invalid_details' using errcode = '22023';
  end if;
  foreach x in array xs loop
    if not exists (select 1 from extras e where e.code = x and e.active) then raise exception 'unknown_extra' using errcode = '22023'; end if;
  end loop;
  if not coalesce(p_includes_passport, true) and cardinality(xs) = 0 then raise exception 'empty_package' using errcode = '22023'; end if;
  insert into packages(code, name, description, includes_passport, extras, monthly_first_pence, monthly_extra_pence, active, sort)
  values (cd, btrim(p_name), coalesce(p_description, ''), coalesce(p_includes_passport, true), (select array_agg(distinct e order by e) from unnest(xs) e), p_monthly_first, p_monthly_extra, coalesce(p_active, true), coalesce(p_sort, 0))
  on conflict (code) do update set name = excluded.name, description = excluded.description, includes_passport = excluded.includes_passport, extras = excluded.extras,
    monthly_first_pence = excluded.monthly_first_pence, monthly_extra_pence = excluded.monthly_extra_pence, active = excluded.active, sort = excluded.sort, updated_at = now()
  returning * into r;
  return r;
end $$;
revoke all on function set_package(text, text, text, boolean, text[], int, int, boolean, int) from public, anon;
grant execute on function set_package(text, text, text, boolean, text[], int, int, boolean, int) to authenticated;

-- A package that a client is on cannot be deleted (switch it off instead); one nobody uses can go.
create or replace function delete_package(p_code text) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not (mfa_ok() and is_tremcore_admin()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if exists (select 1 from companies where package_code = p_code) then raise exception 'in_use' using errcode = '23503'; end if;
  delete from packages where code = p_code;
  return found;
end $$;
revoke all on function delete_package(text) from public, anon;
grant execute on function delete_package(text) to authenticated;

-- The active packages, for the website, the sign-up form and the payment server (prices before VAT; yearly worked out).
create or replace function packages_public() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'description', p.description, 'includes_passport', p.includes_passport,
           'extras', to_jsonb(p.extras), 'extra_names', coalesce((select jsonb_agg(e.name order by e.name) from extras e where e.code = any(p.extras)), '[]'::jsonb),
           'monthly', jsonb_build_array(p.monthly_first_pence, p.monthly_extra_pence), 'annual', jsonb_build_array(yearly_of(p.monthly_first_pence), yearly_of(p.monthly_extra_pence)))
         order by p.sort, p.name), '[]'::jsonb)
  from packages p where p.active
$$;
revoke all on function packages_public() from public;
grant execute on function packages_public() to anon, authenticated, service_role;

create or replace function public_prices() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'monthly', coalesce((select value -> 'monthly' from app_settings where key = 'prices'), '[1499,799]'::jsonb),
    'annual',  coalesce((select value -> 'annual'  from app_settings where key = 'prices'), '[15290,8150]'::jsonb),
    'extras',  coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'price_pence', price_pence, 'charged_per', charged_per, 'yearly_pence', yearly_pence) order by code) from extras where active), '[]'::jsonb),
    'packages', packages_public())
$$;

-- ───────────── who may do what ─────────────
-- Does this company have the Compliance Passport (compliance records, tasks, emergency information)? Add-ons-only accounts do not.
create or replace function company_has_passport(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select has_passport from companies where id = cid), false)
$$;
create or replace function passport_on(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select c.has_passport from properties pr join companies c on c.id = pr.company_id where pr.id = pid), false)
$$;
revoke all on function company_has_passport(uuid) from public, anon;
revoke all on function passport_on(uuid) from public, anon;
grant execute on function company_has_passport(uuid) to authenticated;
grant execute on function passport_on(uuid) to authenticated;

-- Compliance records (checks, dates, certificates): Self-Managed clients by role, Tremcore always, managed clients never.
create or replace function can_edit_compliance(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select can_access_property(pid) and exists (
    select 1 from profiles p join properties pr on pr.id = pid join companies c on c.id = pr.company_id
    where p.id = auth.uid() and p.active
      and (p.role in ('tremcore_admin','tremcore_staff')
        or (c.level = 1 and c.has_passport and (p.role = 'client_super' or p.perm in ('update','full')))))
$$;
create or replace function can_manage_compliance(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select can_access_property(pid) and exists (
    select 1 from profiles p join properties pr on pr.id = pid join companies c on c.id = pr.company_id
    where p.id = auth.uid() and p.active
      and (p.role in ('tremcore_admin','tremcore_staff')
        or (c.level = 1 and c.has_passport and (p.role = 'client_super' or p.perm = 'full'))))
$$;
revoke all on function can_edit_compliance(uuid) from public, anon;
revoke all on function can_manage_compliance(uuid) from public, anon;
grant execute on function can_edit_compliance(uuid) to authenticated;
grant execute on function can_manage_compliance(uuid) to authenticated;

-- Everything else (tasks, emergency information, staff, shifts, talks): any level, by role and permission. Used by those tables' policies already.
create or replace function can_edit_property(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select can_access_property(pid) and exists (
    select 1 from profiles p join properties pr on pr.id = pid
    where p.id = auth.uid() and p.active
      and (p.role in ('tremcore_admin','tremcore_staff') or p.role = 'client_super' or p.perm in ('update','full')))
$$;
create or replace function can_manage_property(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select can_access_property(pid) and exists (
    select 1 from profiles p join properties pr on pr.id = pid
    where p.id = auth.uid() and p.active
      and (p.role in ('tremcore_admin','tremcore_staff') or p.role = 'client_super' or p.perm = 'full'))
$$;

-- The compliance tables move to the compliance rules; reading needs the passport.
drop policy if exists items_read on compliance_items;
drop policy if exists items_insert on compliance_items;
drop policy if exists items_update on compliance_items;
drop policy if exists items_delete on compliance_items;
create policy items_read   on compliance_items for select using (can_access_property(property_id) and passport_on(property_id));
create policy items_insert on compliance_items for insert with check (can_manage_compliance(property_id));
create policy items_update on compliance_items for update using (can_edit_compliance(property_id)) with check (can_edit_compliance(property_id));
create policy items_delete on compliance_items for delete using (can_manage_compliance(property_id));
drop policy if exists docs_read on documents;
drop policy if exists docs_insert on documents;
drop policy if exists docs_delete on documents;
create policy docs_read   on documents for select using (can_access_property(property_id) and passport_on(property_id));
create policy docs_insert on documents for insert with check (can_edit_compliance(property_id));
create policy docs_delete on documents for delete using (can_manage_compliance(property_id));
drop policy if exists renewals_read on renewal_tasks;
create policy renewals_read on renewal_tasks for select using (can_access_property(property_id) and passport_on(property_id));
drop policy if exists documents_read on storage.objects;
drop policy if exists documents_insert on storage.objects;
drop policy if exists documents_update on storage.objects;
drop policy if exists documents_delete on storage.objects;
create policy documents_read on storage.objects for select
  using (bucket_id = 'documents' and can_access_property(((storage.foldername(name))[1])::uuid) and passport_on(((storage.foldername(name))[1])::uuid));
create policy documents_insert on storage.objects for insert
  with check (bucket_id = 'documents' and can_edit_compliance(((storage.foldername(name))[1])::uuid));
create policy documents_update on storage.objects for update
  using (bucket_id = 'documents' and can_edit_compliance(((storage.foldername(name))[1])::uuid));
create policy documents_delete on storage.objects for delete
  using (bucket_id = 'documents' and can_manage_compliance(((storage.foldername(name))[1])::uuid));
-- Tasks and emergency information are part of the passport too.
drop policy if exists tasks_read on tasks; drop policy if exists tasks_insert on tasks; drop policy if exists tasks_update on tasks; drop policy if exists tasks_delete on tasks;
create policy tasks_read   on tasks for select using (can_access_property(property_id) and passport_on(property_id));
create policy tasks_insert on tasks for insert with check (can_edit_property(property_id) and passport_on(property_id));
create policy tasks_update on tasks for update using (can_edit_property(property_id) and passport_on(property_id)) with check (can_edit_property(property_id) and passport_on(property_id));
create policy tasks_delete on tasks for delete using (can_edit_property(property_id) and passport_on(property_id));
drop policy if exists emerg_read on site_emergency; drop policy if exists emerg_insert on site_emergency; drop policy if exists emerg_update on site_emergency;
create policy emerg_read   on site_emergency for select using (can_access_property(property_id) and passport_on(property_id));
create policy emerg_insert on site_emergency for insert with check (can_edit_property(property_id) and passport_on(property_id));
create policy emerg_update on site_emergency for update using (can_edit_property(property_id) and passport_on(property_id)) with check (can_edit_property(property_id) and passport_on(property_id));
drop policy if exists econ_read on emergency_contacts; drop policy if exists econ_insert on emergency_contacts; drop policy if exists econ_update on emergency_contacts; drop policy if exists econ_delete on emergency_contacts;
create policy econ_read   on emergency_contacts for select using (can_access_property(property_id) and passport_on(property_id));
create policy econ_insert on emergency_contacts for insert with check (can_edit_property(property_id) and passport_on(property_id));
create policy econ_update on emergency_contacts for update using (can_edit_property(property_id) and passport_on(property_id)) with check (can_edit_property(property_id) and passport_on(property_id));
create policy econ_delete on emergency_contacts for delete using (can_edit_property(property_id) and passport_on(property_id));

-- What the screens should show. can_edit / can_manage = tasks, emergency and add-on tools; the compliance pair = the records themselves.
drop function if exists passport_rights();
create or replace function passport_rights()
returns table (can_edit boolean, can_manage boolean, can_edit_compliance boolean, can_manage_compliance boolean, has_passport boolean, level int)
language sql stable security definer set search_path = public as $$
  select
    (p.role in ('tremcore_admin','tremcore_staff')) or (p.role = 'client_super' or p.perm in ('update','full')),
    (p.role in ('tremcore_admin','tremcore_staff')) or (p.role = 'client_super' or p.perm = 'full'),
    (p.role in ('tremcore_admin','tremcore_staff')) or (c.level = 1 and c.has_passport and (p.role = 'client_super' or p.perm in ('update','full'))),
    (p.role in ('tremcore_admin','tremcore_staff')) or (c.level = 1 and c.has_passport and (p.role = 'client_super' or p.perm = 'full')),
    coalesce(c.has_passport, p.role in ('tremcore_admin','tremcore_staff')),
    coalesce(c.level, 1)::int
  from profiles p left join companies c on c.id = p.company_id
  where p.id = auth.uid() and p.active
$$;
revoke all on function passport_rights() from public, anon;
grant execute on function passport_rights() to authenticated;

-- A managed client always has the passport (that is what is being managed).
create or replace function companies_level_passport() returns trigger language plpgsql as $$
begin
  if new.level > 1 then new.has_passport := true; end if;
  return new;
end $$;
create trigger companies_a_level_passport before insert or update of level on companies for each row execute function companies_level_passport();

-- ───────────── sign-up with a package, or add-ons only ─────────────
drop function if exists signup_prepare(text, text, text, int, text);
create or replace function signup_prepare(p_email text, p_company text, p_full_name text, p_sites int, p_billing text, p_package text default null, p_extras text[] default null)
returns table (company_id uuid, sites int, billing_interval text, email text, package_code text, has_passport boolean, extras text[])
language plpgsql security definer set search_path = public as $$
declare
  u auth.users%rowtype;
  nm text := cap_words(btrim(coalesce(p_company, '')));
  fn text := cap_words(btrim(coalesce(p_full_name, '')));
  bi text := coalesce(nullif(btrim(coalesce(p_billing, '')), ''), 'monthly');
  n int := coalesce(p_sites, 0);
  pf profiles%rowtype;
  pk packages%rowtype;
  cid uuid; hp boolean := true; xs text[] := null; x text; pc text := nullif(lower(btrim(coalesce(p_package, ''))), '');
begin
  if not signup_open() then raise exception 'signup_closed' using errcode = '42501'; end if;
  select * into u from auth.users a where lower(a.email) = lower(btrim(coalesce(p_email, ''))) order by a.created_at desc limit 1;
  if not found or u.email_confirmed_at is not null or u.created_at < now() - interval '2 hours' then raise exception 'not_allowed' using errcode = '42501'; end if;
  if char_length(nm) not between 1 and 160 or char_length(fn) not between 1 and 120 or n not between 1 and 100 or bi not in ('monthly', 'annual') then
    raise exception 'invalid_details' using errcode = '22023';
  end if;
  if pc is not null then
    select * into pk from packages where code = pc and active;
    if not found then raise exception 'unknown_package' using errcode = '22023'; end if;
    hp := pk.includes_passport;
  elsif p_extras is not null and cardinality(p_extras) > 0 then   -- add-ons only, no passport
    xs := (select array_agg(distinct e order by e) from unnest(p_extras) e);
    foreach x in array xs loop
      if not exists (select 1 from extras e where e.code = x and e.active) then raise exception 'unknown_extra' using errcode = '22023'; end if;
    end loop;
    hp := false;
  end if;
  select * into pf from profiles p where p.id = u.id;
  if found then
    if pf.role <> 'client_super' or not exists (select 1 from companies c where c.id = pf.company_id and c.subscription = 'trial' and c.source = 'self_signup') then
      raise exception 'already_paid' using errcode = '23505';
    end if;
    cid := pf.company_id;
    update companies c set name = nm, contact_name = fn, billing_interval = bi, trial_ends_at = now(), package_code = pc, has_passport = hp, signup_extras = xs where c.id = cid;
    update profiles p set full_name = fn where p.id = u.id;
    delete from properties pr where pr.company_id = cid;
  else
    insert into companies(name, level, subscription, monthly_value_pence, require_mfa, contact_name, contact_email, source, billing_interval, trial_ends_at, package_code, has_passport, signup_extras)
    values (nm, 1, 'trial', 0, false, fn, u.email, 'self_signup', bi, now(), pc, hp, xs) returning id into cid;
    insert into profiles(id, full_name, role, company_id, perm) values (u.id, fn, 'client_super', cid, 'full');
  end if;
  insert into properties(company_id, name) select cid, 'Site ' || g from generate_series(1, n) g;
  return query select cid, n, bi, u.email::text, pc, hp, xs;
end $$;
revoke all on function signup_prepare(text, text, text, int, text, text, text[]) from public, anon, authenticated;
grant execute on function signup_prepare(text, text, text, int, text, text, text[]) to service_role;

-- What the main subscription is worth a month: a package's own price, nothing for add-ons-only, otherwise the Level 1 prices (standard or the client's own).
create or replace function base_monthly_value(p_company uuid, n int) returns int
language sql stable security definer set search_path = public as $$
  select case
    when not c.has_passport and c.package_code is null then 0
    when c.package_code is not null then
      case when c.billing_interval = 'annual' then round((yearly_of(pk.monthly_first_pence) + yearly_of(pk.monthly_extra_pence) * greatest(n - 1, 0)) / 12.0)::int
           else pk.monthly_first_pence + pk.monthly_extra_pence * greatest(n - 1, 0) end
    when c.billing_interval = 'annual' then round(((p -> 'annual' ->> 0)::int + (p -> 'annual' ->> 1)::int * greatest(n - 1, 0)) / 12.0)::int
    else (p -> 'monthly' ->> 0)::int + (p -> 'monthly' ->> 1)::int * greatest(n - 1, 0) end
  from companies c left join packages pk on pk.code = c.package_code, client_prices(p_company) p where c.id = p_company
$$;

-- When the first payment clears: a package opens its add-ons at no extra charge; an add-ons-only sign-up opens the add-ons it paid for.
create or replace function companies_package_start() returns trigger language plpgsql security definer set search_path = public as $$
declare pk packages%rowtype; n int; xsum int; x text; px int;
begin
  if new.subscription = 'active' and old.subscription is distinct from 'active' and (new.package_code is not null or new.signup_extras is not null) then
    select greatest(count(*), 1)::int into n from properties where company_id = new.id;
    if new.package_code is not null then
      select * into pk from packages where code = new.package_code;
      if found and cardinality(pk.extras) > 0 then
        insert into company_extras(company_id, extra_code, status, price_pence, quantity, started_at, billing_interval)
          select new.id, e.code, 'active', 0, case when e.charged_per = 'site' then n else 1 end, now(), 'month' from extras e where e.code = any(pk.extras) and e.active
          on conflict (company_id, extra_code) do update set status = 'active', price_pence = 0, cancel_requested_at = null, access_ends_at = null;
      end if;
    end if;
    if new.signup_extras is not null then
      foreach x in array new.signup_extras loop
        select coalesce((select o.price_pence from company_extra_prices o where o.company_id = new.id and o.extra_code = x), e.price_pence) into px from extras e where e.code = x;
        if px is not null then
          insert into company_extras(company_id, extra_code, status, price_pence, quantity, started_at, billing_interval)
            select new.id, e.code, 'active', px, case when e.charged_per = 'site' then n else 1 end, now(), case when new.billing_interval = 'annual' then 'year' else 'month' end from extras e where e.code = x
            on conflict (company_id, extra_code) do update set status = 'active', price_pence = excluded.price_pence, quantity = excluded.quantity, billing_interval = excluded.billing_interval, cancel_requested_at = null, access_ends_at = null;
        end if;
      end loop;
      new.signup_extras := null;
    end if;
    select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = new.id and status = 'active';
    new.monthly_value_pence := base_monthly_value(new.id, n) + xsum;
  end if;
  return new;
end $$;
create trigger companies_b_package_start before update of subscription on companies for each row execute function companies_package_start();

-- The hub's account overview names the plan properly.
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
  case when c.id is null then null when not c.has_passport then 'Add-ons only' when c.package_code is not null then 'Package: ' || coalesce((select name from packages k where k.code = c.package_code), c.package_code)
       when c.level = 1 then 'Self-Managed' when c.level = 2 then 'Managed Compliance' when c.level = 3 then 'Property & Compliance Managed' end as plan,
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

-- The signed-in head-office user's own plan, for the server when they come back to pay later.
create or replace function billing_plan() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('package_code', c.package_code, 'has_passport', c.has_passport, 'signup_extras', to_jsonb(c.signup_extras))
  from profiles p join companies c on c.id = p.company_id where p.id = auth.uid() and p.active and p.role = 'client_super'
$$;
revoke all on function billing_plan() from public, anon;
grant execute on function billing_plan() to authenticated;

-- Sign-up where the email is confirmed first (no payment yet): the package or add-ons chosen are kept the same way.
drop function if exists signup_company(text, text, int, text);
create or replace function signup_company(p_company text, p_full_name text, p_sites int default 1, p_billing text default 'monthly', p_package text default null, p_extras text[] default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  cid uuid;
  nm text := cap_words(btrim(coalesce(p_company, '')));
  fn text := cap_words(btrim(coalesce(p_full_name, '')));
  bi text := coalesce(nullif(btrim(coalesce(p_billing, '')), ''), 'monthly');
  n int := coalesce(p_sites, 0);
  pk packages%rowtype;
  hp boolean := true; xs text[] := null; x text; pc text := nullif(lower(btrim(coalesce(p_package, ''))), '');
  mail text;
  confirmed timestamptz;
begin
  if uid is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if not signup_open() then raise exception 'signup_closed' using errcode = '42501'; end if;
  select u.email, u.email_confirmed_at into mail, confirmed from auth.users u where u.id = uid;
  if confirmed is null then raise exception 'email_not_confirmed' using errcode = '42501'; end if;
  if exists (select 1 from profiles where id = uid) then raise exception 'already_set_up' using errcode = '23505'; end if;
  if char_length(nm) not between 1 and 160 or char_length(fn) not between 1 and 120
     or n not between 1 and 100 or bi not in ('monthly', 'annual') then
    raise exception 'invalid_details' using errcode = '22023';
  end if;
  if pc is not null then
    select * into pk from packages where code = pc and active;
    if not found then raise exception 'unknown_package' using errcode = '22023'; end if;
    hp := pk.includes_passport;
  elsif p_extras is not null and cardinality(p_extras) > 0 then
    xs := (select array_agg(distinct e order by e) from unnest(p_extras) e);
    foreach x in array xs loop
      if not exists (select 1 from extras e where e.code = x and e.active) then raise exception 'unknown_extra' using errcode = '22023'; end if;
    end loop;
    hp := false;
  end if;
  insert into companies(name, level, subscription, monthly_value_pence, require_mfa, contact_name, contact_email, source, billing_interval, trial_ends_at, package_code, has_passport, signup_extras)
  values (nm, 1, 'trial', 0, false, fn, mail, 'self_signup', bi, now(), pc, hp, xs) returning id into cid;
  insert into profiles(id, full_name, role, company_id, perm) values (uid, fn, 'client_super', cid, 'full');
  insert into properties(company_id, name) select cid, 'Site ' || g from generate_series(1, n) g;
  return cid;
end $$;
revoke all on function signup_company(text, text, int, text, text, text[]) from public, anon;
grant execute on function signup_company(text, text, int, text, text, text[]) to authenticated;
