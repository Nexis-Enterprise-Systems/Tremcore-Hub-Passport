-- Prices for one client: higher or lower than the standard ones (first site, extra site, monthly and yearly, and add-ons). Tremcore administrators only.
-- Prices set for one client (Tremcore only). A blank value means "the standard price from the Prices page".
-- Add-on prices set for one client are kept separately so they also apply when that client buys the add-on later.
create table company_prices (
  company_id uuid primary key references companies(id) on delete cascade,
  monthly_first int check (monthly_first is null or monthly_first between 100 and 100000),
  monthly_extra int check (monthly_extra is null or monthly_extra between 100 and 100000),
  annual_first int check (annual_first is null or annual_first between 100 and 1000000),
  annual_extra int check (annual_extra is null or annual_extra between 100 and 1000000),
  updated_by uuid references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
create table company_extra_prices (
  company_id uuid not null references companies(id) on delete cascade,
  extra_code text not null references extras(code) on delete cascade,
  price_pence int not null check (price_pence between 0 and 100000),
  updated_at timestamptz not null default now(),
  primary key (company_id, extra_code)
);
alter table company_prices enable row level security;
alter table company_extra_prices enable row level security;
create policy company_prices_staff on company_prices for select using (is_tremcore());
create policy company_extra_prices_staff on company_extra_prices for select using (is_tremcore());
-- no insert/update/delete policies: changes only through set_client_prices below

-- The prices that apply to one client: their own where set, otherwise the standard ones. [first site, extra site]
create or replace function client_prices(p_company uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'monthly', jsonb_build_array(coalesce(cp.monthly_first, (sp.value -> 'monthly' ->> 0)::int), coalesce(cp.monthly_extra, (sp.value -> 'monthly' ->> 1)::int)),
    'annual',  jsonb_build_array(coalesce(cp.annual_first,  (sp.value -> 'annual'  ->> 0)::int), coalesce(cp.annual_extra,  (sp.value -> 'annual'  ->> 1)::int)),
    'custom',  cp.company_id is not null and (cp.monthly_first is not null or cp.monthly_extra is not null or cp.annual_first is not null or cp.annual_extra is not null))
  from (select value from app_settings where key = 'prices') sp left join company_prices cp on cp.company_id = p_company
$$;
revoke all on function client_prices(uuid) from public, anon, authenticated;
grant execute on function client_prices(uuid) to service_role;

-- What a company's main subscription is worth per month (before add-ons), using its own prices where set.
create or replace function base_monthly_value(p_company uuid, n int) returns int
language sql stable security definer set search_path = public as $$
  select case when c.billing_interval = 'annual'
              then round(((p -> 'annual' ->> 0)::int + (p -> 'annual' ->> 1)::int * greatest(n - 1, 0)) / 12.0)::int
              else (p -> 'monthly' ->> 0)::int + (p -> 'monthly' ->> 1)::int * greatest(n - 1, 0) end
  from companies c, client_prices(p_company) p where c.id = p_company
$$;
revoke all on function base_monthly_value(uuid, int) from public, anon, authenticated;
grant execute on function base_monthly_value(uuid, int) to service_role;

-- The signed-in client's own prices (so the app shows what they really pay).
create or replace function my_prices() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when my_company() is null then null else client_prices(my_company()) - 'custom' end
$$;
revoke all on function my_prices() from public, anon;
grant execute on function my_prices() to authenticated;

-- Administrator (with 2FA): set or clear one client's prices. Blank (null) = standard. p_extras is {"code": pence, ...}; a code set to null goes back to standard.
-- Returns what the server needs to update Stripe, and what was there before (so a failed Stripe update can be put back).
create or replace function set_client_prices(p_company uuid, p_mf int, p_me int, p_af int, p_ae int, p_extras jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c companies; prev jsonb; k text; v jsonb; n int; xsum int; ex jsonb := '[]'::jsonb; r company_extras; before_x jsonb := '{}'::jsonb; before_p company_prices;
begin
  if not (mfa_ok() and is_tremcore_admin()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into c from companies where id = p_company;
  if c.id is null then raise exception 'unknown_company' using errcode = 'P0002'; end if;
  if (p_mf is not null and p_mf not between 100 and 100000) or (p_me is not null and p_me not between 100 and 100000)
     or (p_af is not null and p_af not between 100 and 1000000) or (p_ae is not null and p_ae not between 100 and 1000000) or jsonb_typeof(coalesce(p_extras, '{}'::jsonb)) <> 'object'
  then raise exception 'invalid_price' using errcode = '22023'; end if;
  select * into before_p from company_prices where company_id = p_company;
  prev := jsonb_build_object('mf', before_p.monthly_first, 'me', before_p.monthly_extra, 'af', before_p.annual_first, 'ae', before_p.annual_extra);
  insert into company_prices(company_id, monthly_first, monthly_extra, annual_first, annual_extra, updated_by, updated_at) values (p_company, p_mf, p_me, p_af, p_ae, auth.uid(), now())
    on conflict (company_id) do update set monthly_first = p_mf, monthly_extra = p_me, annual_first = p_af, annual_extra = p_ae, updated_by = auth.uid(), updated_at = now();
  for k, v in select * from jsonb_each(coalesce(p_extras, '{}'::jsonb)) loop
    if not exists (select 1 from extras where code = k) then raise exception 'unknown_extra' using errcode = '22023'; end if;
    before_x := before_x || jsonb_build_object(k, (select price_pence from company_extra_prices where company_id = p_company and extra_code = k));
    if jsonb_typeof(v) = 'null' then
      delete from company_extra_prices where company_id = p_company and extra_code = k;
      update company_extras set price_pence = (select price_pence from extras where code = k) where company_id = p_company and extra_code = k and status = 'active' and price_pence > 0;
    else
      if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric) or (v #>> '{}')::int not between 0 and 100000 then raise exception 'invalid_price' using errcode = '22023'; end if;
      insert into company_extra_prices(company_id, extra_code, price_pence) values (p_company, k, (v #>> '{}')::int)
        on conflict (company_id, extra_code) do update set price_pence = excluded.price_pence, updated_at = now();
      update company_extras set price_pence = (v #>> '{}')::int where company_id = p_company and extra_code = k and status = 'active' and price_pence > 0;
    end if;
  end loop;
  select count(*)::int into n from properties where company_id = p_company;
  select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = p_company and status = 'active';
  if c.level = 1 then update companies set monthly_value_pence = base_monthly_value(p_company, n) + xsum where id = p_company; end if;
  for r in select * from company_extras where company_id = p_company and status = 'active' and stripe_item_id is not null and price_pence > 0 loop
    ex := ex || jsonb_build_array(jsonb_build_object('code', r.extra_code, 'subscription', r.stripe_item_id, 'interval', r.billing_interval, 'price_pence', r.price_pence));
  end loop;
  return jsonb_build_object('level', c.level, 'interval', c.billing_interval, 'subscription', c.stripe_subscription_id, 'prices', client_prices(p_company), 'extras', ex, 'previous', prev, 'previous_extras', before_x);
end $$;
revoke all on function set_client_prices(uuid, int, int, int, int, jsonb) from public, anon;
grant execute on function set_client_prices(uuid, int, int, int, int, jsonb) to authenticated;

-- Staff: read back one client's current settings for the hub form (standard and own prices, own add-on prices).
create or replace function client_price_settings(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cp company_prices;
begin
  if not is_tremcore() then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into cp from company_prices where company_id = p_company;
  return jsonb_build_object('own', jsonb_build_object('mf', cp.monthly_first, 'me', cp.monthly_extra, 'af', cp.annual_first, 'ae', cp.annual_extra),
    'extras', coalesce((select jsonb_object_agg(extra_code, price_pence) from company_extra_prices where company_id = p_company), '{}'::jsonb));
end $$;
revoke all on function client_price_settings(uuid) from public, anon;
grant execute on function client_price_settings(uuid) to authenticated;

-- Add-ons: show and charge the client's own price where one is set.
drop function if exists my_extras();
create or replace function my_extras()
returns table (code text, name text, description text, price_pence int, charged_per text, owned boolean, yearly_pence int, billing_interval text)
language sql stable security definer set search_path = public as $$
  select e.code, e.name, e.description, coalesce(o.price_pence, e.price_pence), e.charged_per, coalesce(my_company() is not null and has_extra(my_company(), e.code), false),
         case when o.price_pence is not null then (round(o.price_pence * 12 * 0.85 / 10.0)::int) * 10 else e.yearly_pence end,
         (select ce.billing_interval from company_extras ce where ce.company_id = my_company() and ce.extra_code = e.code and ce.status = 'active')
  from extras e left join company_extra_prices o on o.company_id = my_company() and o.extra_code = e.code where e.active order by e.code
$$;
revoke all on function my_extras() from public, anon;
grant execute on function my_extras() to authenticated;

drop function if exists extra_checkout_info(text, text);
create or replace function extra_checkout_info(p_code text, p_interval text default 'month')
returns table (company_id uuid, sites int, email text, stripe_customer_id text, name text, price_pence int, charged_per text, quantity int, unit_pence int, billing_interval text)
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_company(); e extras; n int; own int;
begin
  if cid is null or not is_client_super() or not mfa_ok() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_interval is null or p_interval not in ('month', 'year') then raise exception 'invalid_details' using errcode = '22023'; end if;
  select * into e from extras where code = p_code and active;
  if not found then raise exception 'unknown_extra' using errcode = '22023'; end if;
  if not exists (select 1 from companies c where c.id = cid and c.level = 1 and c.subscription = 'active') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if has_extra(cid, p_code) then raise exception 'already_owned' using errcode = '23505'; end if;
  select o.price_pence into own from company_extra_prices o where o.company_id = cid and o.extra_code = p_code;
  if own is not null then e.price_pence := own; e.yearly_pence := (round(own * 12 * 0.85 / 10.0)::int) * 10; end if;
  select count(*)::int into n from properties where properties.company_id = cid;
  return query select cid, n, (select u.email from auth.users u where u.id = auth.uid()), (select c.stripe_customer_id from companies c where c.id = cid),
                      e.name, e.price_pence, e.charged_per, case when e.charged_per = 'site' then greatest(n, 1) else 1 end,
                      case when p_interval = 'year' then e.yearly_pence else e.price_pence end, p_interval;
end $$;
revoke all on function extra_checkout_info(text, text) from public, anon;
grant execute on function extra_checkout_info(text, text) to authenticated;

-- Stripe events: the monthly value now uses each client's own prices.
drop function if exists apply_stripe_event(text, text, uuid, text, text, text, text, int, text);
create or replace function apply_stripe_event(p_event_id text, p_event_type text, p_company uuid, p_customer text, p_subscription text, p_action text,
                                              p_extra text default null, p_quantity int default 1, p_interval text default 'month')
returns text
language plpgsql security definer set search_path = public as $$
declare c companies; n int; monthly int; fresh boolean; ex extras; xsum int; is_extra_sub boolean; per text := case when p_interval = 'year' then 'year' else 'month' end;
begin
  if p_action not in ('paid', 'failed', 'cancelled', 'extra_paid') then raise exception 'invalid_details' using errcode = '22023'; end if;
  insert into stripe_events(id, event_type) values (p_event_id, p_event_type) on conflict do nothing;
  get diagnostics n = row_count;
  fresh := n = 1;
  if not fresh then return 'duplicate'; end if;
  if p_company is not null then select * into c from companies where id = p_company;
  elsif p_customer is not null then select * into c from companies where stripe_customer_id = p_customer;
  end if;
  if c.id is null then return 'unknown_company'; end if;

  if p_action = 'extra_paid' then
    select * into ex from extras where code = p_extra and active;
    if not found or p_subscription is null then return 'unknown_extra'; end if;
    insert into company_extras(company_id, extra_code, status, price_pence, quantity, started_at, access_ends_at, cancel_requested_at, stripe_item_id, billing_interval)
      values (c.id, ex.code, 'active', ex.price_pence, greatest(coalesce(p_quantity, 1), 1), now(), null, null, p_subscription, per)
      on conflict (company_id, extra_code) do update set status = 'active', price_pence = excluded.price_pence, quantity = excluded.quantity,
        started_at = now(), access_ends_at = null, cancel_requested_at = null, stripe_item_id = excluded.stripe_item_id, billing_interval = excluded.billing_interval;
    update companies set stripe_customer_id = coalesce(stripe_customer_id, p_customer) where id = c.id;
    select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = c.id and status = 'active';
    select count(*)::int into n from properties where company_id = c.id;
    update companies set monthly_value_pence = base_monthly_value(id, n) + xsum where id = c.id;
    return 'extra_applied';
  end if;

  if p_subscription is not null then
    select exists (select 1 from company_extras where company_id = c.id and stripe_item_id = p_subscription) into is_extra_sub;
    if is_extra_sub then
      if p_action = 'cancelled' then
        update company_extras set status = 'cancelled', access_ends_at = now() where company_id = c.id and stripe_item_id = p_subscription;
        select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = c.id and status = 'active';
        select count(*)::int into n from properties where company_id = c.id;
        update companies set monthly_value_pence = base_monthly_value(id, n) + xsum where id = c.id;
        return 'extra_cancelled';
      end if;
      return 'extra_ignored';
    elsif c.stripe_subscription_id is not null and c.stripe_subscription_id <> p_subscription then
      return 'other_subscription';   -- an add-on's first invoice can arrive before we know about it; it is not the main account
    end if;
  end if;

  select count(*)::int into n from properties where company_id = c.id;
  select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = c.id and status = 'active';
  monthly := base_monthly_value(c.id, n);
  monthly := monthly + xsum;
  if p_action = 'paid' then
    update companies set subscription = 'active', monthly_value_pence = monthly,
           stripe_customer_id = coalesce(p_customer, stripe_customer_id), stripe_subscription_id = coalesce(p_subscription, stripe_subscription_id)
     where id = c.id;
  elsif p_action = 'failed' then
    if c.subscription in ('active', 'past_due') then update companies set subscription = 'past_due' where id = c.id; end if;
  else
    update companies set subscription = 'cancelled', access_ends_at = coalesce(access_ends_at, now()) where id = c.id;
  end if;
  return 'applied';
end $$;
revoke all on function apply_stripe_event(text, text, uuid, text, text, text, text, int, text) from public, anon, authenticated;
grant execute on function apply_stripe_event(text, text, uuid, text, text, text, text, int, text) to service_role;
