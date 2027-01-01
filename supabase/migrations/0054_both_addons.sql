-- Migration 0054: both add-ons together for one price, and the Poster Generator is no longer sold (1 Jan 2027).
-- Lee: Toolbox Talks and Staff Clock In / Out together are 7.99 a month per site (on their own 2.99 and 5.99), with the Compliance Passport.
-- Buying both at once is one Stripe subscription with a line for each: Toolbox Talks at its usual price and Staff Clock In / Out at what is left
-- (7.99 - 2.99 = 5.00). Someone who already pays for one of them gets the other at what is left, so they pay 7.99 in total too.
-- A business that already has the Poster Generator keeps it at the price it pays now. Tremcore Managed clients still get it.

alter table extras add column for_sale boolean not null default true;
update extras set for_sale = false where code = 'posters';
alter table company_extras add column together boolean not null default false;   -- bought at the both-together price
insert into app_settings(key, value) values ('both_addons', '{"price_pence": 799}'::jsonb) on conflict (key) do nothing;

create or replace function yearly_addon(p int) returns int language sql immutable as $$ select (round(p * 12 * 0.85 / 10.0)::int) * 10 $$;

create or replace function both_price() returns int language sql stable security definer set search_path = public as $$
  select coalesce((select (value ->> 'price_pence')::int from app_settings where key = 'both_addons'), 799)
$$;
revoke all on function both_price() from public, anon, authenticated;

-- What both together means for one business today. null = no offer (not a paying passport account, nothing left to save, or already has both).
-- talks / clock = what each costs a month for one site in the offer; have = the one they already pay us for.
create or replace function both_offer(cid uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare co companies; tt int; ss int; b int := both_price(); t company_extras; s company_extras; t_on boolean; s_on boolean;
begin
  select * into co from companies where id = cid;
  if co.id is null or co.level <> 1 or not co.has_passport or co.subscription <> 'active' then return null; end if;
  select coalesce((select x.price_pence from company_extra_prices x where x.company_id = cid and x.extra_code = e.code), e.price_pence) into tt from extras e where e.code = 'toolbox_talks' and e.active and e.for_sale;
  select coalesce((select x.price_pence from company_extra_prices x where x.company_id = cid and x.extra_code = e.code), e.price_pence) into ss from extras e where e.code = 'staff_signin' and e.active and e.for_sale;
  if tt is null or ss is null then return null; end if;
  t_on := has_extra(cid, 'toolbox_talks'); s_on := has_extra(cid, 'staff_signin');
  if t_on and s_on then return null; end if;
  if t_on or s_on then
    select * into t from company_extras where company_id = cid and extra_code = case when t_on then 'toolbox_talks' else 'staff_signin' end;
    if t.status <> 'active' or t.source <> 'stripe' or t.stripe_item_id is null or t.price_pence <= 0 then return null; end if;   -- being cancelled, free, or from a phone store
    if t_on then tt := t.price_pence; if b - tt < 100 or b - tt >= ss then return null; end if; ss := b - tt;
    else ss := t.price_pence; if b - ss < 100 or b - ss >= tt then return null; end if; tt := b - ss; end if;
    return jsonb_build_object('price_pence', b, 'talks', tt, 'clock', ss, 'have', t.extra_code);
  end if;
  if tt < 100 or b - tt < 100 or b >= tt + ss then return null; end if;
  return jsonb_build_object('price_pence', b, 'save_pence', tt + ss - b, 'yearly_pence', yearly_addon(tt) + yearly_addon(b - tt), 'talks', tt, 'clock', b - tt, 'have', null);
end $$;
revoke all on function both_offer(uuid) from public, anon, authenticated;

-- What one add-on costs this business if bought today: the both-together remainder when they already pay for the other one, else their own price, else the standard price.
create or replace function addon_price(cid uuid, p_code text) returns int language plpgsql stable security definer set search_path = public as $$
declare f jsonb; r int;
begin
  if cid is not null and p_code in ('toolbox_talks', 'staff_signin') and not has_extra(cid, p_code) then
    f := both_offer(cid);
    if f is not null and f ->> 'have' is not null then return (f ->> case when p_code = 'toolbox_talks' then 'talks' else 'clock' end)::int; end if;
  end if;
  select coalesce((select x.price_pence from company_extra_prices x where x.company_id = cid and x.extra_code = e.code), e.price_pence) into r from extras e where e.code = p_code;
  return r;
end $$;
revoke all on function addon_price(uuid, text) from public, anon, authenticated;

-- The app: the offer for the signed-in business.
create or replace function my_both_offer() returns jsonb language sql stable security definer set search_path = public as $$
  select case when my_company() is null then null else both_offer(my_company()) end
$$;
revoke all on function my_both_offer() from public, anon;
grant execute on function my_both_offer() to authenticated;

-- The server, when head office presses Unlock both: who is paying and the two Stripe lines.
create or replace function both_checkout_info(p_interval text default 'month') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_company(); f jsonb; n int; yr boolean := p_interval = 'year';
begin
  if cid is null or not is_client_super() or not mfa_ok() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_interval is null or p_interval not in ('month', 'year') then raise exception 'invalid_details' using errcode = '22023'; end if;
  if has_extra(cid, 'toolbox_talks') or has_extra(cid, 'staff_signin') then raise exception 'already_owned' using errcode = '23505'; end if;
  f := both_offer(cid); if f is null then raise exception 'not_on_offer' using errcode = '42501'; end if;
  select greatest(count(*)::int, 1) into n from properties where company_id = cid;
  return jsonb_build_object('company_id', cid, 'quantity', n, 'billing_interval', p_interval,
    'email', (select u.email from auth.users u where u.id = auth.uid()), 'stripe_customer_id', (select c.stripe_customer_id from companies c where c.id = cid),
    'lines', jsonb_build_array(
      jsonb_build_object('code', 'toolbox_talks', 'name', (select e.name from extras e where e.code = 'toolbox_talks'), 'unit_pence', case when yr then yearly_addon((f ->> 'talks')::int) else (f ->> 'talks')::int end),
      jsonb_build_object('code', 'staff_signin', 'name', (select e.name from extras e where e.code = 'staff_signin'), 'unit_pence', case when yr then yearly_addon((f ->> 'clock')::int) else (f ->> 'clock')::int end)));
end $$;
revoke all on function both_checkout_info(text) from public, anon;
grant execute on function both_checkout_info(text) to authenticated;

-- Administrator (with 2FA): the both-together price. What people already pay does not change.
create or replace function set_both_price(p_pence int) returns int language plpgsql security definer set search_path = public as $$
begin
  if not (mfa_ok() and is_tremcore_admin()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_pence is null or p_pence not between 200 and 100000 then raise exception 'invalid_price' using errcode = '22023'; end if;
  insert into app_settings(key, value) values ('both_addons', jsonb_build_object('price_pence', p_pence)) on conflict (key) do update set value = excluded.value;
  return p_pence;
end $$;
revoke all on function set_both_price(int) from public, anon;
grant execute on function set_both_price(int) to authenticated;

-- Standard prices for the website and app: only what is for sale, plus the both-together price.
create or replace function public_prices() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'monthly', coalesce((select value -> 'monthly' from app_settings where key = 'prices'), '[1499,799]'::jsonb),
    'annual',  coalesce((select value -> 'annual'  from app_settings where key = 'prices'), '[15290,8150]'::jsonb),
    'extras',  coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'price_pence', price_pence, 'charged_per', charged_per, 'yearly_pence', yearly_pence) order by code) from extras where active and for_sale), '[]'::jsonb),
    'both_pence', both_price(),
    'packages', packages_public())
$$;

-- The add-ons a business has (with what it really pays) or can buy. One that is no longer sold is listed only for those who have it.
drop function if exists my_extras();
create or replace function my_extras()
returns table (code text, name text, description text, price_pence int, charged_per text, owned boolean, yearly_pence int, billing_interval text, source text)
language sql stable security definer set search_path = public as $$
  select e.code, e.name, e.description, coalesce(pays.p, addon_price(my_company(), e.code)), e.charged_per, coalesce(my_company() is not null and has_extra(my_company(), e.code), false),
         yearly_addon(coalesce(pays.p, addon_price(my_company(), e.code))),
         (select ce.billing_interval from company_extras ce where ce.company_id = my_company() and ce.extra_code = e.code and ce.status in ('active', 'cancelling')),
         (select ce.source from company_extras ce where ce.company_id = my_company() and ce.extra_code = e.code and ce.status in ('active', 'cancelling'))
  from extras e left join lateral (select ce.price_pence p from company_extras ce where ce.company_id = my_company() and ce.extra_code = e.code and ce.status in ('active', 'cancelling') and ce.source = 'stripe' and ce.stripe_item_id is not null and ce.price_pence > 0) pays on true
  where e.active and (e.for_sale or coalesce(my_company() is not null and has_extra(my_company(), e.code), false)) order by e.code
$$;
revoke all on function my_extras() from public, anon;
grant execute on function my_extras() to authenticated;

-- Buying one add-on.
create or replace function extra_checkout_info(p_code text, p_interval text default 'month')
returns table (company_id uuid, sites int, email text, stripe_customer_id text, name text, price_pence int, charged_per text, quantity int, unit_pence int, billing_interval text)
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_company(); e extras; n int; own int;
begin
  if cid is null or not is_client_super() or not mfa_ok() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_interval is null or p_interval not in ('month', 'year') then raise exception 'invalid_details' using errcode = '22023'; end if;
  select * into e from extras where code = p_code and active and for_sale;
  if not found then raise exception 'unknown_extra' using errcode = '22023'; end if;
  if not exists (select 1 from companies c where c.id = cid and c.level = 1 and c.subscription = 'active') then raise exception 'not_allowed' using errcode = '42501'; end if;
  if has_extra(cid, p_code) then raise exception 'already_owned' using errcode = '23505'; end if;
  own := addon_price(cid, p_code);   -- their own price, or what is left of the both-together price
  if own <> e.price_pence then e.price_pence := own; e.yearly_pence := yearly_addon(own); end if;
  select count(*)::int into n from properties where properties.company_id = cid;
  return query select cid, n, (select u.email from auth.users u where u.id = auth.uid()), (select c.stripe_customer_id from companies c where c.id = cid),
                      e.name, e.price_pence, e.charged_per, case when e.charged_per = 'site' then greatest(n, 1) else 1 end,
                      case when p_interval = 'year' then e.yearly_pence else e.price_pence end, p_interval;
end $$;

-- Stripe events: one payment can now open both add-ons.
create or replace function apply_stripe_event(p_event_id text, p_event_type text, p_company uuid, p_customer text, p_subscription text, p_action text,
                                              p_extra text default null, p_quantity int default 1, p_interval text default 'month')
returns text
language plpgsql security definer set search_path = public as $$
declare c companies; n int; monthly int; fresh boolean; ex extras; xsum int; is_extra_sub boolean; f jsonb; x text; per text := case when p_interval = 'year' then 'year' else 'month' end;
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
    if p_subscription is null then return 'unknown_extra'; end if;
    if p_extra = 'both_addons' then
      -- One payment, both add-ons, one subscription. The prices were fixed when they paid, so if the offer has just changed the remainder is still taken from the current price.
      f := both_offer(c.id);
      if f is null or f ->> 'have' is not null then f := jsonb_build_object('talks', (select price_pence from extras where code = 'toolbox_talks'), 'clock', both_price() - (select price_pence from extras where code = 'toolbox_talks')); end if;
      foreach x in array array['toolbox_talks', 'staff_signin'] loop
        insert into company_extras(company_id, extra_code, status, price_pence, quantity, started_at, access_ends_at, cancel_requested_at, stripe_item_id, billing_interval, source, together)
          values (c.id, x, 'active', (f ->> case when x = 'toolbox_talks' then 'talks' else 'clock' end)::int, greatest(coalesce(p_quantity, 1), 1), now(), null, null, p_subscription, per, 'stripe', true)
          on conflict (company_id, extra_code) do update set status = 'active', price_pence = excluded.price_pence, quantity = excluded.quantity, started_at = now(), access_ends_at = null,
            cancel_requested_at = null, stripe_item_id = excluded.stripe_item_id, billing_interval = excluded.billing_interval, source = 'stripe', together = true;
      end loop;
    else
      select * into ex from extras where code = p_extra and active;
      if not found then return 'unknown_extra'; end if;
      f := both_offer(c.id);
      ex.price_pence := addon_price(c.id, ex.code);
      insert into company_extras(company_id, extra_code, status, price_pence, quantity, started_at, access_ends_at, cancel_requested_at, stripe_item_id, billing_interval, source, together)
        values (c.id, ex.code, 'active', ex.price_pence, greatest(coalesce(p_quantity, 1), 1), now(), null, null, p_subscription, per, 'stripe', f ->> 'have' is not null and ex.code in ('toolbox_talks', 'staff_signin'))
        on conflict (company_id, extra_code) do update set status = 'active', price_pence = excluded.price_pence, quantity = excluded.quantity,
          started_at = now(), access_ends_at = null, cancel_requested_at = null, stripe_item_id = excluded.stripe_item_id, billing_interval = excluded.billing_interval, source = 'stripe', together = excluded.together;
    end if;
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

-- One client's own prices: clearing a price must not lift someone on the both-together price back to the single price.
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
      -- bought at the both-together price: that is their standard price, so leave it alone unless they had a price of their own
      if exists (select 1 from company_extras where company_id = p_company and extra_code = k and together) then
        if before_x ->> k is not null then
          update company_extras set price_pence = greatest(both_price() - coalesce((select o.price_pence from company_extras o where o.company_id = p_company and o.status = 'active' and o.extra_code <> k and o.extra_code in ('toolbox_talks', 'staff_signin')), 0), 0)
            where company_id = p_company and extra_code = k and status = 'active' and price_pence > 0;
        end if;
      else
        update company_extras set price_pence = (select price_pence from extras where code = k) where company_id = p_company and extra_code = k and status = 'active' and price_pence > 0;
      end if;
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
