-- 0055 Tremcore Managed: setting a client up in the hub, inviting them, and what each building costs a month.
-- Run 0053 and 0054 first. Nothing here changes a Self-Managed customer.

-- 1. Each building: looked after by Tremcore or not, and its two monthly prices (pence). Empty prices = a client from before this update.
alter table properties add column if not exists managed boolean not null default true;
alter table properties add column if not exists managed_pence int check (managed_pence is null or managed_pence between 0 and 1000000);
alter table properties add column if not exists passport_pence int check (passport_pence is null or passport_pence between 0 and 1000000);
alter table companies drop constraint if exists companies_source_check;
alter table companies add constraint companies_source_check check (source in ('staff', 'self_signup', 'managed_setup'));

-- 2. One row per client being set up: which boxes are done, and their private invitation.
create table if not exists managed_setups (
  company_id uuid primary key references companies(id) on delete cascade,
  done text[] not null default '{}' check (done <@ array['customer', 'pricing', 'floor', 'core', 'app', 'invite']),
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  invited_at timestamptz, invited_to text check (invited_to is null or char_length(invited_to) <= 200),
  accepted_at timestamptz, payment_pending_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table managed_setups enable row level security;
drop policy if exists managed_setups_staff on managed_setups;
create policy managed_setups_staff on managed_setups for all
  using (mfa_ok() and is_tremcore()) with check (mfa_ok() and is_tremcore() and exists (select 1 from companies c where c.id = company_id and c.level >= 2));
revoke all on managed_setups from anon, authenticated;
grant select, delete on managed_setups to authenticated;
grant insert (company_id, done, created_at, updated_at, invited_at, invited_to) on managed_setups to authenticated;
grant update (done, updated_at, invited_at, invited_to) on managed_setups to authenticated;   -- never the private link, or when they joined
grant all on managed_setups to service_role;

-- 3. What a managed client pays a month: every building added up.
create or replace function managed_total(cid uuid) returns int language sql stable security definer set search_path = public as $$
  select coalesce(sum(case when p.managed then coalesce(p.managed_pence, 0) else 0 end + coalesce(p.passport_pence, 0)), 0)::int from properties p where p.company_id = cid
$$;
revoke all on function managed_total(uuid) from public, anon, authenticated;
grant execute on function managed_total(uuid) to service_role;

create or replace function base_monthly_value(p_company uuid, n int) returns int
language sql stable security definer set search_path = public as $$
  select case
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

-- 4. A building a managed client looks after themselves: they keep its records, exactly as a Self-Managed customer would. Tremcore's buildings stay view-only.
create or replace function can_edit_compliance(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select can_access_property(pid) and exists (
    select 1 from profiles p join properties pr on pr.id = pid join companies c on c.id = pr.company_id
    where p.id = auth.uid() and p.active
      and (p.role in ('tremcore_admin','tremcore_staff')
        or ((c.level = 1 or not pr.managed) and c.has_passport and (p.role = 'client_super' or p.perm in ('update','full')))))
$$;
create or replace function can_manage_compliance(pid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select can_access_property(pid) and exists (
    select 1 from profiles p join properties pr on pr.id = pid join companies c on c.id = pr.company_id
    where p.id = auth.uid() and p.active
      and (p.role in ('tremcore_admin','tremcore_staff')
        or ((c.level = 1 or not pr.managed) and c.has_passport and (p.role = 'client_super' or p.perm = 'full'))))
$$;

-- 5. Once a client has signed up, a building's price (and being managed, which sets the price) only changes through set_managed_prices,
-- so our records and the payment provider can never disagree.
create or replace function guard_managed_prices() returns trigger language plpgsql security definer set search_path = public as $$
declare c companies;
begin
  if auth.uid() is null or current_setting('tc.mprice', true) = 'on' then return new; end if;
  select * into c from companies where id = new.company_id;
  if c.id is null or c.level < 2 or c.subscription = 'trial' then return new; end if;
  if tg_op = 'INSERT' then
    if coalesce(new.managed_pence, 0) > 0 or coalesce(new.passport_pence, 0) > 0 then raise exception 'managed_price_locked' using errcode = '42501'; end if;
  elsif (new.managed, new.managed_pence, new.passport_pence) is distinct from (old.managed, old.managed_pence, old.passport_pence) then raise exception 'managed_price_locked' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists properties_managed_price on properties;
create trigger properties_managed_price before insert or update on properties for each row execute function guard_managed_prices();

-- p_sites: [{id, managed, managed_pence, passport_pence}] for buildings they have, or {name, address, postcode, managed, ...} for a new one.
-- Administrators only. Returns what it was before, so the server can put it back if the payment provider says no.
create or replace function set_managed_prices(p_company uuid, p_sites jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c companies; s jsonb; pr properties; prev jsonb := '[]'::jsonb; added uuid[] := '{}'; nid uuid; was int; t int; m boolean; mp int; pp int;
begin
  if not (mfa_ok() and is_tremcore_admin()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into c from companies where id = p_company and level >= 2 for update;
  if c.id is null then raise exception 'unknown_company' using errcode = 'P0002'; end if;
  if c.subscription not in ('active', 'past_due') then raise exception 'not_signed_up' using errcode = '22023'; end if;
  if jsonb_typeof(p_sites) is distinct from 'array' or jsonb_array_length(p_sites) not between 1 and 100 then raise exception 'invalid_details' using errcode = '22023'; end if;
  was := coalesce(c.monthly_value_pence, 0);
  perform set_config('tc.mprice', 'on', true);
  for s in select * from jsonb_array_elements(p_sites) loop
    m := coalesce((s ->> 'managed')::boolean, true); mp := case when m then (s ->> 'managed_pence')::int else 0 end; pp := (s ->> 'passport_pence')::int;
    if mp is null or pp is null or mp not between 0 and 1000000 or pp not between 0 and 1000000 then raise exception 'invalid_price' using errcode = '22023'; end if;
    if s ->> 'id' is not null then
      select * into pr from properties where id = (s ->> 'id')::uuid and company_id = c.id;
      if pr.id is null then raise exception 'unknown_building' using errcode = 'P0002'; end if;
      prev := prev || jsonb_build_object('id', pr.id, 'managed', pr.managed, 'managed_pence', pr.managed_pence, 'passport_pence', pr.passport_pence);
      update properties set managed = m, managed_pence = mp, passport_pence = pp where id = pr.id;
    else
      if btrim(coalesce(s ->> 'name', '')) = '' then raise exception 'invalid_details' using errcode = '22023'; end if;
      insert into properties(company_id, name, address, postcode, managed, managed_pence, passport_pence)
        values (c.id, left(btrim(s ->> 'name'), 120), left(s ->> 'address', 300), left(s ->> 'postcode', 12), m, mp, pp) returning id into nid;
      added := added || nid;
    end if;
  end loop;
  perform set_config('tc.mprice', 'off', true);
  if exists (select 1 from properties where company_id = c.id and (passport_pence is null or (managed and managed_pence is null))) then raise exception 'price_missing' using errcode = '22023'; end if;
  t := managed_total(c.id);
  if t between 1 and 99 then raise exception 'total_too_small' using errcode = '22023'; end if;
  if t > 0 and c.stripe_subscription_id is null then raise exception 'no_payment_method' using errcode = '22023'; end if;
  update companies set monthly_value_pence = t where id = c.id;
  return jsonb_build_object('total', t, 'was', was, 'subscription', c.stripe_subscription_id, 'previous', prev, 'added', to_jsonb(added));
end $$;

-- Puts it back when the payment provider refused. Only ever called by our server.
create or replace function undo_managed_prices(p_company uuid, p_was int, p_previous jsonb, p_added uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare s jsonb;
begin
  perform set_config('tc.mprice', 'on', true);
  delete from properties where company_id = p_company and id = any(coalesce(p_added, '{}'));
  for s in select * from jsonb_array_elements(coalesce(p_previous, '[]'::jsonb)) loop
    update properties set managed = (s ->> 'managed')::boolean, managed_pence = (s ->> 'managed_pence')::int, passport_pence = (s ->> 'passport_pence')::int where company_id = p_company and id = (s ->> 'id')::uuid;
  end loop;
  perform set_config('tc.mprice', 'off', true);
  update companies set monthly_value_pence = p_was where id = p_company;
end $$;

-- 6. Deleting a client started by mistake, or who changed their mind: only until they have signed up, and never while their first Direct Debit is on its way.
create or replace function managed_unsold(cid uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from companies c left join managed_setups s on s.company_id = c.id
    where c.id = cid and c.source = 'managed_setup' and c.subscription = 'trial' and c.stripe_subscription_id is null
      and (s.payment_pending_at is null or s.payment_pending_at < now() - interval '14 days'))
$$;
create or replace function delete_managed_setup(p_company uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if not (mfa_ok() and is_tremcore()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform 1 from companies where id = p_company for update;
  if not managed_unsold(p_company) then raise exception 'they have already signed up, or their first payment is on its way' using errcode = '22023'; end if;
  delete from companies where id = p_company; return true;
end $$;
create or replace function delete_managed_building(p_property uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not (mfa_ok() and is_tremcore()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select company_id into cid from properties where id = p_property;
  perform 1 from companies where id = cid for update;
  if cid is null or not managed_unsold(cid) then raise exception 'they have already signed up, or their first payment is on its way' using errcode = '22023'; end if;
  if (select count(*) from properties where company_id = cid) < 2 then raise exception 'a client needs at least one building' using errcode = '22023'; end if;
  delete from properties where id = p_property; return true;
end $$;

-- 7. The invitation. Only our server can ask, with the long private code from the emailed button. It works until they sign up, or 60 days after it was last sent.
create or replace function managed_invite_info(p_token text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('company_id', c.id, 'company', c.name, 'contact', c.contact_name, 'email', lower(coalesce(s.invited_to, c.contact_email)), 'sent', s.invited_at is not null,
      'pending', s.payment_pending_at is not null and s.payment_pending_at > now() - interval '14 days', 'total_pence', managed_total(c.id),
      'sites', (select jsonb_agg(jsonb_build_object('name', p.name, 'pence', case when p.managed then coalesce(p.managed_pence, 0) else 0 end + coalesce(p.passport_pence, 0)) order by p.created_at, p.id) from properties p where p.company_id = c.id))
  from managed_setups s join companies c on c.id = s.company_id
  where s.token = p_token and char_length(p_token) = 64 and c.subscription = 'trial' and c.source = 'managed_setup' and (s.invited_at is null or s.invited_at > now() - interval '60 days')
$$;

-- Joins a login to the client it was invited for. From here their account waits for the first payment.
create or replace function managed_join(p_company uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare c companies; pf profiles;
begin
  select * into c from companies where id = p_company for update;
  select * into pf from profiles where id = p_user;
  if pf.id is not null then
    if pf.company_id is distinct from p_company or pf.role <> 'client_super' then raise exception 'email_in_use' using errcode = '23505'; end if;
  else
    insert into profiles(id, full_name, role, company_id, perm) values (p_user, coalesce(c.contact_name, ''), 'client_super', p_company, 'full');
  end if;
  update companies set trial_ends_at = coalesce(trial_ends_at, now()) where id = p_company and subscription = 'trial';
end $$;
create or replace function managed_accept(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb; u auth.users%rowtype;
begin
  d := managed_invite_info(p_token);
  if d is null or not (d ->> 'sent')::boolean then raise exception 'invite_ended' using errcode = '22023'; end if;
  if (d ->> 'pending')::boolean then raise exception 'payment_pending' using errcode = '22023'; end if;
  select * into u from auth.users a where lower(a.email) = d ->> 'email' order by a.created_at desc limit 1;
  if u.id is null then raise exception 'no_login' using errcode = '22023'; end if;
  perform managed_join((d ->> 'company_id')::uuid, u.id);
  return d;
end $$;
-- They already had a login, or the page closed half way: signing in with the invited email (confirmed) picks the invitation up again.
create or replace function join_managed_invite() returns boolean language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); mail text; cid uuid;
begin
  if uid is null or exists (select 1 from profiles where id = uid) then return false; end if;
  select lower(a.email) into mail from auth.users a where a.id = uid and a.email_confirmed_at is not null;
  if mail is null then return false; end if;
  select c.id into cid from managed_setups s join companies c on c.id = s.company_id
    where lower(coalesce(s.invited_to, c.contact_email)) = mail and s.invited_at > now() - interval '60 days' and c.subscription = 'trial' and c.source = 'managed_setup' order by s.invited_at desc limit 1;
  if cid is null then return false; end if;
  perform managed_join(cid, uid); return true;
end $$;
-- Nothing to pay: opens straight away. A Direct Debit takes a few days to clear, so it is noted as on its way.
create or replace function managed_open_free(p_company uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if managed_total(p_company) <> 0 then raise exception 'not_free' using errcode = '22023'; end if;
  update companies set subscription = 'active', free_access = true, monthly_value_pence = 0 where id = p_company and source = 'managed_setup' and subscription = 'trial' and exists (select 1 from profiles where company_id = p_company);
  return found;
end $$;
create or replace function managed_pending(p_company uuid, p_on boolean) returns void language sql security definer set search_path = public as $$
  update managed_setups set payment_pending_at = case when p_on then now() end where company_id = p_company
$$;
create or replace function managed_accepted() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.subscription = 'active' and old.subscription = 'trial' then update managed_setups set accepted_at = coalesce(accepted_at, now()), payment_pending_at = null where company_id = new.id; end if;
  return new;
end $$;
drop trigger if exists companies_managed_accepted on companies;
create trigger companies_managed_accepted after update of subscription on companies for each row execute function managed_accepted();

-- "Pay now" for someone who signed in before paying: the server asks what they chose.
create or replace function billing_plan() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('package_code', c.package_code, 'has_passport', c.has_passport, 'signup_extras', to_jsonb(c.signup_extras))
    || case when c.source = 'managed_setup' then jsonb_build_object('managed', true, 'managed_total', managed_total(c.id), 'pending', exists (select 1 from managed_setups s where s.company_id = c.id and s.payment_pending_at > now() - interval '14 days')) else '{}'::jsonb end
  from profiles p join companies c on c.id = p.company_id where p.id = auth.uid() and p.active and p.role = 'client_super'
$$;

-- 8. Who may call what.
do $$ declare f text; begin
  foreach f in array array['guard_managed_prices()', 'undo_managed_prices(uuid, int, jsonb, uuid[])', 'managed_unsold(uuid)', 'managed_invite_info(text)', 'managed_join(uuid, uuid)', 'managed_accept(text)', 'managed_open_free(uuid)', 'managed_pending(uuid, boolean)', 'managed_accepted()'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated'; execute 'grant execute on function ' || f || ' to service_role';
  end loop;
  foreach f in array array['set_managed_prices(uuid, jsonb)', 'delete_managed_setup(uuid)', 'delete_managed_building(uuid)', 'join_managed_invite()', 'billing_plan()'] loop
    execute 'revoke all on function ' || f || ' from public, anon'; execute 'grant execute on function ' || f || ' to authenticated';
  end loop;
end $$;

-- 9. Reminder emails: a building the client looks after themselves gets the normal reminders, not "Tremcore is on it".
do $$ declare d text; n text; begin
  d := pg_get_functiondef('reminders_pending()'::regprocedure);
  if position('not pr.managed' in d) = 0 then
    n := replace(d, 'pr.company_id, c.name as company, c.level,', 'pr.company_id, c.name as company, (case when c.level >= 2 and not pr.managed then 1 else c.level end)::smallint as level,');
    if n = d then raise exception 'reminders_pending is not the version expected'; end if;
    execute n;
  end if;
end $$;
notify pgrst, 'reload schema';
