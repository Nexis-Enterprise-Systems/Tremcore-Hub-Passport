-- Standard prices, changed from the hub (Tremcore administrators only). Level 1 monthly and yearly prices live here; add-on prices are already in `extras`.
-- The payment server reads these when it makes a payment page, and the website and app read them to show prices. If anything fails, the old built-in prices are used.

insert into app_settings(key, value) values ('prices', '{"monthly":[1499,799],"annual":[15290,8150]}'::jsonb) on conflict (key) do nothing;

-- Anyone (even signed out) can read the CURRENT standard prices: they are shown on the public website anyway.
create or replace function public_prices() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'monthly', coalesce((select value -> 'monthly' from app_settings where key = 'prices'), '[1499,799]'::jsonb),
    'annual',  coalesce((select value -> 'annual'  from app_settings where key = 'prices'), '[15290,8150]'::jsonb),
    'extras',  coalesce((select jsonb_agg(jsonb_build_object('code', code, 'name', name, 'price_pence', price_pence, 'charged_per', charged_per) order by code) from extras where active), '[]'::jsonb))
$$;
revoke all on function public_prices() from public;
grant execute on function public_prices() to anon, authenticated, service_role;

-- Administrator (with 2FA): set the four Level 1 prices, in pence.
create or replace function set_prices(p_monthly_first int, p_monthly_extra int, p_annual_first int, p_annual_extra int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  if not (mfa_ok() and is_tremcore_admin()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_monthly_first not between 100 and 100000 or p_monthly_extra not between 100 and 100000 or p_annual_first not between 100 and 1000000 or p_annual_extra not between 100 and 1000000 then
    raise exception 'invalid_price' using errcode = '22023'; end if;
  v := jsonb_build_object('monthly', jsonb_build_array(p_monthly_first, p_monthly_extra), 'annual', jsonb_build_array(p_annual_first, p_annual_extra));
  insert into app_settings(key, value, updated_at) values ('prices', v, now()) on conflict (key) do update set value = excluded.value, updated_at = now();
  return v;
end $$;
revoke all on function set_prices(int, int, int, int) from public, anon;
grant execute on function set_prices(int, int, int, int) to authenticated;

-- Administrator (with 2FA): set the standard price of an add-on, in pence. (Clients who already have it keep the price they started on.)
create or replace function set_extra_price(p_code text, p_pence int) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (mfa_ok() and is_tremcore_admin()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  if p_pence not between 0 and 100000 then raise exception 'invalid_price' using errcode = '22023'; end if;
  update extras set price_pence = p_pence where code = p_code; get diagnostics n = row_count;
  if n = 0 then raise exception 'unknown_extra' using errcode = 'P0002'; end if;
  return p_pence;
end $$;
revoke all on function set_extra_price(text, int) from public, anon;
grant execute on function set_extra_price(text, int) to authenticated;
