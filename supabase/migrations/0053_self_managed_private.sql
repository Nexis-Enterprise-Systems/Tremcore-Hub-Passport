-- Self-Managed customers' records are private from Tremcore (1 Jan 2027, asked for by Lee Tremain).
-- Tremcore staff see only the doughnut figures, the building name and its address for a Level 1 (Self-Managed) or add-ons-only
-- customer. Checks, certificates, files, notes, tasks, emergency details, staff lists, clock records, toolbox talks and the change
-- history can only be opened for customers Tremcore manages (Level 2 and 3). Customers themselves are not affected.
-- Name, contact and payment details of the account stay visible: Tremcore needs them to run and bill the service.

-- 1. Seeing a property's RECORDS. Everything else (editing, files in storage, tasks, staff, history) is built on this one rule.
create or replace function can_access_property(pid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select mfa_ok() and exists (
    select 1 from profiles p join properties pr on pr.id = pid join companies c on c.id = pr.company_id
    where p.id = auth.uid() and p.active
      and (
        (p.role in ('tremcore_admin','tremcore_staff') and c.level >= 2)
        or (p.role = 'client_super' and pr.company_id = p.company_id and company_access_ok(pr.company_id))
        or (p.role = 'client_site' and pr.company_id = p.company_id and company_access_ok(pr.company_id)
            and exists (select 1 from profile_properties pp where pp.profile_id = p.id and pp.property_id = pid))
      )
  )
$$;

-- 2. Staff still see the property itself (its name and address) for every customer.
drop policy if exists properties_read on properties;
create policy properties_read on properties for select using ((mfa_ok() and is_tremcore()) or can_access_property(id));

-- 3. Places where staff had their own separate way in.
drop policy if exists renewals_write on renewal_tasks;
create policy renewals_write on renewal_tasks for all
  using (mfa_ok() and is_tremcore() and can_access_property(property_id)) with check (mfa_ok() and is_tremcore() and can_access_property(property_id));
drop policy if exists floor_plans_staff on floor_plans;
create policy floor_plans_staff on floor_plans for all
  using (is_tremcore() and mfa_ok() and can_access_property(property_id)) with check (is_tremcore() and mfa_ok() and can_access_property(property_id));
create or replace function talks_visible(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (is_tremcore() and (cid is null or exists (select 1 from companies c where c.id = cid and c.level >= 2)))
      or (my_company() is not null and has_extra(my_company(), 'toolbox_talks') and (cid is null or cid = my_company()))
$$;

-- 4. The doughnut: how many checks are in date, due soon, overdue or have no date. Numbers only, never which check.
create or replace function site_scores()
returns table (property_id uuid, company_id uuid, name text, green bigint, amber bigint, red bigint, missing bigint, total bigint, pct_in_date numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (is_tremcore() and mfa_ok()) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query
    select s.property_id, s.company_id, s.name, s.green, s.amber, s.red, s.missing, s.total, s.pct_in_date
    from property_summary s join companies c on c.id = s.company_id where c.has_passport;
end $$;
revoke all on function site_scores() from public, anon;
grant execute on function site_scores() to authenticated;

-- 5. Nobody at Tremcore can open the records by switching a Self-Managed customer to managed, or by moving their building to a managed
-- customer. A managed customer is always set up as new, with the owner. (Payments and sign-ups run on the server and are not affected.)
create or replace function guard_private_records() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not is_tremcore() then return new; end if;
  if tg_table_name = 'companies' then
    if old.level = 1 and new.level > 1 then raise exception 'self_managed_private' using errcode = '42501'; end if;
  elsif new.company_id is distinct from old.company_id then raise exception 'self_managed_private' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists companies_private on companies;
create trigger companies_private before update of level on companies for each row execute function guard_private_records();
drop trigger if exists properties_private on properties;
create trigger properties_private before update of company_id on properties for each row execute function guard_private_records();
drop function if exists make_managed(uuid, int);
