-- 0047: push notification tokens for the phone app (iPhone and Android).
-- A signed-in person registers their phone's token (push_register); the server (service key only) asks for the tokens
-- of the people it is emailing a reminder to (push_targets) and switches off tokens the phone makers reject (push_disable).
-- Nobody can read anyone else's tokens: the table has no policies at all, and the functions check auth.uid().

create table if not exists push_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles(id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  token text not null check (length(token) between 20 and 4096),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (platform, token)
);
create index if not exists push_tokens_profile on push_tokens(profile_id) where active;
alter table push_tokens enable row level security;     -- no policies: only the functions below and the service key can touch it
revoke all on push_tokens from public, anon, authenticated;
grant all on push_tokens to service_role;

-- The signed-in person saves this phone's token. The same token moving to another account (shared phone) follows the new sign-in.
create or replace function push_register(p_platform text, p_token text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if not exists (select 1 from profiles p where p.id = auth.uid() and p.active) then raise exception 'no active profile' using errcode = '42501'; end if;
  if p_platform not in ('ios', 'android') then raise exception 'unknown platform' using errcode = '22023'; end if;
  insert into push_tokens(profile_id, platform, token) values (auth.uid(), p_platform, p_token)
  on conflict (platform, token) do update set profile_id = excluded.profile_id, active = true, updated_at = now();
  return true;
end $$;

-- Signing out on a phone: forget that token for this person only.
create or replace function push_forget(p_token text) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'not signed in' using errcode = '42501'; end if;
  delete from push_tokens where token = p_token and profile_id = auth.uid();
  get diagnostics n = row_count;
  return n;
end $$;

-- Server only: the active tokens for a list of people (used right after a reminder email is sent).
create or replace function push_targets(p_profile_ids uuid[]) returns table(profile_id uuid, platform text, token text)
language sql security definer set search_path = public stable as $$
  select t.profile_id, t.platform, t.token from push_tokens t
  where t.active and t.profile_id = any(coalesce(p_profile_ids, '{}'::uuid[]))
$$;

-- Server only: tokens Apple or Google say are dead are switched off, so they are not tried again.
create or replace function push_disable(p_tokens text[]) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update push_tokens set active = false, updated_at = now() where active and token = any(coalesce(p_tokens, '{}'::text[]));
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function push_register(text, text) from public, anon;
grant execute on function push_register(text, text) to authenticated;
revoke all on function push_forget(text) from public, anon;
grant execute on function push_forget(text) to authenticated;
revoke all on function push_targets(uuid[]) from public, anon, authenticated;
grant execute on function push_targets(uuid[]) to service_role;
revoke all on function push_disable(text[]) from public, anon, authenticated;
grant execute on function push_disable(text[]) to service_role;

-- Task alerts now also say WHO each person is (profile_id), so the server can send the same alert to their phone.
-- Same as 0040 otherwise.
create or replace function task_alerts_pending() returns jsonb
language plpgsql security definer set search_path = public as $$
declare result jsonb;
begin
  with a as (
    select t.id as task_id, w.which, t.title, t.due_date, t.due_time, t.all_day, t.location, t.priority, pr.name as site, pr.company_id, c.name as company, c.level,
           (((t.due_date + (case when t.all_day or t.due_time is null then time '09:00' else t.due_time end))::timestamp at time zone 'Europe/London') - make_interval(mins => w.mins)) as fire_at, w.mins
    from tasks t
    join properties pr on pr.id = t.property_id
    join companies c on c.id = pr.company_id
    cross join lateral (values (1, t.alert_minutes, t.alert_sent_at), (2, t.alert2_minutes, t.alert2_sent_at)) as w(which, mins, sent)
    where t.status = 'pending' and t.due_date is not null and w.mins is not null and w.sent is null
      and c.subscription in ('trial', 'active', 'past_due') and (c.access_ends_at is null or c.access_ends_at > now())
  ),
  due as (select * from a where fire_at <= now() and fire_at > now() - interval '1 day'),
  people as (
    select pf.id, u.email, pf.full_name, pf.company_id, pf.role
    from profiles pf join auth.users u on u.id = pf.id
    where pf.active and u.email is not null and u.email_confirmed_at is not null
      and pf.role in ('client_super', 'client_site') and (pf.role = 'client_super' or pf.perm in ('update', 'full'))
  ),
  hits as (
    select p.id as profile_id, p.email, p.full_name, d.company, d.level, d.task_id, d.which, d.title, d.site, d.due_date, d.due_time, d.all_day, d.location, d.priority, d.mins
    from people p join due d on d.company_id = p.company_id
      and (p.role = 'client_super' or (d.level = 1 and exists (select 1 from profile_properties pp where pp.profile_id = p.id and pp.property_id = (select property_id from tasks where id = d.task_id))))
  )
  select coalesce(jsonb_agg(person order by person ->> 'email'), '[]'::jsonb) into result from (
    select jsonb_build_object('profile_id', profile_id, 'email', email, 'name', full_name, 'company', company,
             'items', jsonb_agg(jsonb_build_object('task_id', task_id, 'which', which, 'title', title, 'site', site, 'due_date', due_date, 'due_time', due_time, 'all_day', all_day, 'location', location, 'priority', priority, 'minutes', mins) order by due_date, title)) as person
    from hits group by profile_id, email, full_name, company
  ) x;
  return result;
end $$;
revoke all on function task_alerts_pending() from public, anon, authenticated;
grant execute on function task_alerts_pending() to service_role;
