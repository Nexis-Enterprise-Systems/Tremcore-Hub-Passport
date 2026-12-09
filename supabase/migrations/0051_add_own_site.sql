-- Self-managed clients can now add a site themselves in the app (Settings > Manage Premises), instead of emailing
-- Tremcore. Scoped to Level 1, with the Compliance Passport, billed through Stripe (not a store band, not managed,
-- not add-ons only, not free access): those cases keep a plain explanation instead of a button (10 Dec 2026).
--
-- The server (web/server.js, handleAddSite) does the work in this order: check eligibility, insert the property
-- (finish_add_own_site), THEN charge Stripe for it (the server already has that part); if Stripe refuses, the
-- property is removed again (cancel_add_own_site) so nothing is left half-done. This mirrors how a client's own
-- prices are changed (migration 0046): the database is the one that can be safely put back if Stripe says no.

-- What the app shows before asking to pay: whether this account can add a site here at all, the per-site price it
-- would be charged (today's standard price, or this client's own price, or its package's price), and the Stripe
-- subscription to charge if the server goes ahead.
create or replace function my_add_site_eligibility() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare pf profiles; c companies; per_site int; yr boolean;
begin
  select * into pf from profiles where id = auth.uid() and active and role = 'client_super';
  if not found or pf.company_id is null then return jsonb_build_object('eligible', false, 'reason', 'not_head_office'); end if;
  select * into c from companies where id = pf.company_id;
  if c.id is null then return jsonb_build_object('eligible', false, 'reason', 'not_head_office'); end if;
  if c.level <> 1 then return jsonb_build_object('eligible', false, 'reason', 'managed'); end if;
  if not c.has_passport then return jsonb_build_object('eligible', false, 'reason', 'addons_only'); end if;
  if c.billed_by in ('apple', 'google') then return jsonb_build_object('eligible', false, 'reason', 'store'); end if;
  if c.free_access then return jsonb_build_object('eligible', false, 'reason', 'free_access'); end if;
  if c.stripe_subscription_id is null then return jsonb_build_object('eligible', false, 'reason', 'no_subscription'); end if;
  yr := c.billing_interval = 'annual';
  if c.package_code is not null then
    select (case when yr then round(yearly_of(pk.monthly_extra_pence) / 12.0)::int else pk.monthly_extra_pence end) into per_site
      from packages pk where pk.code = c.package_code;
  else
    select (p -> (case when yr then 'annual' else 'monthly' end) ->> 1)::int into per_site from client_prices(c.id) p;
  end if;
  return jsonb_build_object('eligible', true, 'sites', (select count(*)::int from properties where company_id = c.id),
    'interval', case when yr then 'year' else 'month' end, 'per_site_pence', per_site, 'subscription_id', c.stripe_subscription_id);
end $$;
revoke all on function my_add_site_eligibility() from public, anon;
grant execute on function my_add_site_eligibility() to authenticated;

-- Adds the site and recomputes the monthly figure the hub shows. Does its own eligibility check again (never trusts
-- that the server already looked), so this is safe even if called directly.
create or replace function finish_add_own_site(p_name text, p_address text, p_postcode text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pf profiles; c companies; pid uuid; n int; xsum int;
begin
  if coalesce(btrim(p_name), '') = '' then raise exception 'bad_input' using errcode = '22023'; end if;
  select * into pf from profiles where id = auth.uid() and active and role = 'client_super';
  if not found or pf.company_id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into c from companies where id = pf.company_id;
  if c.id is null or c.level <> 1 or not c.has_passport or c.billed_by in ('apple', 'google') or c.free_access or c.stripe_subscription_id is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  insert into properties (company_id, name, address, postcode) values (c.id, p_name, p_address, p_postcode) returning id into pid;
  select count(*)::int into n from properties where company_id = c.id;
  select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = c.id and status = 'active';
  update companies set monthly_value_pence = base_monthly_value(c.id, n) + xsum where id = c.id;
  return jsonb_build_object('property_id', pid, 'sites', n);
end $$;
revoke all on function finish_add_own_site(text, text, text) from public, anon;
grant execute on function finish_add_own_site(text, text, text) to authenticated;

-- The rollback: used only when Stripe refuses the charge straight after finish_add_own_site. Only ever removes a
-- site that belongs to the caller's own company, and only the one just added.
create or replace function cancel_add_own_site(p_property_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare pf profiles; c companies; n int; xsum int;
begin
  select * into pf from profiles where id = auth.uid() and active and role = 'client_super';
  if not found or pf.company_id is null then raise exception 'not_allowed' using errcode = '42501'; end if;
  select * into c from companies where id = pf.company_id;
  delete from properties where id = p_property_id and company_id = c.id;
  select count(*)::int into n from properties where company_id = c.id;
  select coalesce(sum(extra_monthly_value(price_pence, billing_interval) * quantity), 0)::int into xsum from company_extras where company_id = c.id and status = 'active';
  update companies set monthly_value_pence = base_monthly_value(c.id, n) + xsum where id = c.id;
end $$;
revoke all on function cancel_add_own_site(uuid) from public, anon;
grant execute on function cancel_add_own_site(uuid) to authenticated;
