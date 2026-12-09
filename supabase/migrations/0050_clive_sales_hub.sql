-- Clive: Tremcore's internal sales hub (9 Dec 2026). Tremcore staff only (is_tremcore() + 2FA), never seen by customers.
-- Six tables, named clive_* so they can never collide with the compliance passport's own data.
-- Clive (the AI) researches real UK businesses twice a day and writes drafts here; a person reviews and approves every send.

create table clive_leads (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sector text,
  town text,
  address text,
  channel text not null default 'email' check (channel in ('email', 'phone')),
  ltd text not null default 'check' check (ltd in ('yes', 'no', 'check')),
  company text,                        -- "SR Dreams Ltd (16642945), director Sanjay Raval" or a sole-trader note
  contact text,                        -- person to address / ask for
  contact_role text,
  legal_status text,                   -- phone-only: "Sole trader", "Ordinary partnership" etc.
  leaseholder text,
  best_time text,
  alt_phone text,
  email text,                          -- may hold two addresses separated by a comma
  phone text,
  stage text not null default 'new' check (stage in ('new', 'sent', 'replied', 'offer', 'won', 'lost')),
  priority text check (priority in ('hot', 'warm', 'cool')),
  sites int check (sites is null or sites >= 1),
  subject text,
  body text,
  follow_subject text,
  follow_body text,
  facts jsonb not null default '[]'::jsonb,       -- array of strings: specific, sourced points
  angle text,                                      -- why they need the Passport
  approach jsonb not null default '[]'::jsonb,     -- array of strings: steps
  addons jsonb not null default '[]'::jsonb,       -- array of: talks, clock, reviews, posters
  call_script text,
  call_notes text,
  group_data jsonb,                     -- {owner, summary, companies:[...], venues:[...], checked}
  new_business jsonb,                   -- {signal, date, source} (Kent watch)
  sources jsonb not null default '[]'::jsonb,      -- every web page used
  log jsonb not null default '[]'::jsonb,          -- [{at:"YYYY-MM-DD HH:MM", text, by}], newest last
  opted_out_at date,
  snooze_until date,
  snoozed_from text,                    -- the stage it was at when snoozed
  snooze_woke boolean not null default false,
  sent_at date,
  follow_up_due date,
  follow_up_sent_at date,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on clive_leads(stage);
create index on clive_leads(channel);
create index on clive_leads(snooze_until);
create index on clive_leads(lower(name));

-- Permanent record of every business ever found, emailed or called. Never deleted, even if its lead is removed:
-- this is how Clive (and the hub) enforce "never approach the same business twice".
create table clive_contacted (
  id text primary key,                  -- "d-<email domain>" or "n-<normalised name><town>", see section 14
  name text,
  email text,
  phone text,
  domain text,
  town text,
  sector text,
  address text,
  lead_id uuid references clive_leads(id) on delete set null,
  channel text check (channel in ('email', 'phone')),
  first_seen timestamptz not null default now(),
  last_at timestamptz not null default now(),
  status text not null default 'found' check (status in ('found', 'emailed', 'called', 'declined')),
  sent_at date,
  called_at date,
  opted_out_at date,
  note text
);
create index on clive_contacted(domain);
create index on clive_contacted(lower(name));

create table clive_research (
  id uuid primary key default gen_random_uuid(),
  sector text,
  area text,
  count int,
  notes text,
  status text not null default 'queued' check (status in ('queued', 'done')),
  at timestamptz not null default now(),
  by text,
  done_at timestamptz,
  added int,
  duplicates int,
  result text
);
create index on clive_research(status);

create table clive_activity (
  id uuid primary key default gen_random_uuid(),
  at timestamptz not null default now(),
  log_date date not null default (now() at time zone 'Europe/London')::date,
  by text,                              -- the credited person's name, or null for Clive's own research entries
  lead_id uuid references clive_leads(id) on delete set null,
  lead_name text,
  channel text check (channel in ('email', 'phone')),
  text text not null
);
create index on clive_activity(log_date);
create index on clive_activity(lead_id);

create table clive_settings (
  id text primary key default 'main' check (id = 'main'),
  sender_name text,
  sender_title text,
  sender_email text not null default 'info@tremcore.co.uk',
  phone text,
  website text not null default 'https://www.tremcore.co.uk',
  sig_mode text not null default 'text' check (sig_mode in ('text', 'app')),
  price_pence int,                      -- the Passport base price: blank until Aaron sets it
  brochure_url text,
  brochure_approved boolean not null default false,
  links_in_email boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into clive_settings (id) values ('main');

-- Who is using the hub right now, on this device: a first-name tag for crediting actions (section 5, 12), not a
-- security boundary (real access control is is_tremcore() + 2FA below).
create table clive_users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  at timestamptz not null default now()
);

alter table clive_leads enable row level security;
alter table clive_contacted enable row level security;
alter table clive_research enable row level security;
alter table clive_activity enable row level security;
alter table clive_settings enable row level security;
alter table clive_users enable row level security;
revoke all on clive_leads, clive_contacted, clive_research, clive_activity, clive_settings, clive_users from public, anon;

create policy clive_leads_rw on clive_leads for all using (mfa_ok() and is_tremcore()) with check (mfa_ok() and is_tremcore());
create policy clive_contacted_rw on clive_contacted for all using (mfa_ok() and is_tremcore()) with check (mfa_ok() and is_tremcore());
create policy clive_research_rw on clive_research for all using (mfa_ok() and is_tremcore()) with check (mfa_ok() and is_tremcore());
create policy clive_activity_rw on clive_activity for all using (mfa_ok() and is_tremcore()) with check (mfa_ok() and is_tremcore());
create policy clive_settings_rw on clive_settings for all using (mfa_ok() and is_tremcore()) with check (mfa_ok() and is_tremcore());
create policy clive_users_rw on clive_users for all using (mfa_ok() and is_tremcore()) with check (mfa_ok() and is_tremcore());
grant select, insert, update, delete on clive_leads, clive_contacted, clive_research, clive_activity, clive_settings, clive_users to authenticated;

-- Normalise a business name the way section 14 defines it: lower case, "&" -> "and", drop the/ltd/limited/llp/plc/co/uk,
-- letters and digits only.
create or replace function clive_normalise_name(p_name text) returns text
language sql immutable as $$
  select regexp_replace(
    regexp_replace(
      regexp_replace(lower(coalesce(p_name, '')), '&', 'and', 'g'),
      '\mthe\M|\mltd\M|\mlimited\M|\mllp\M|\mplc\M|\mco\M|\muk\M', '', 'g'
    ), '[^a-z0-9]', '', 'g'
  )
$$;

-- The contact-record key for a business: "d-<domain>" if it has its own email domain (generic providers excluded),
-- otherwise "n-<normalised name><town>", clamped to 80 characters, any other character becoming "-".
create or replace function clive_contact_key(p_email text, p_name text, p_town text) returns text
language plpgsql immutable as $$
declare domain text; generic text[] := array['gmail','googlemail','hotmail','outlook','live','yahoo','ymail','icloud','me','aol','btinternet','sky','talktalk','virginmedia','msn','mail','protonmail']; key text;
begin
  domain := lower(split_part(nullif(trim(split_part(coalesce(p_email, ''), ',', 1)), ''), '@', 2));
  -- "generic" is checked against the domain's first label only, so a regional variant (hotmail.co.uk, yahoo.co.uk,
  -- aol.co.uk) is still caught, not just the exact .com address.
  if domain <> '' and not (split_part(domain, '.', 1) = any(generic)) then key := 'd-' || domain;
  else key := 'n-' || clive_normalise_name(p_name) || clive_normalise_name(coalesce(p_town, '')); end if;
  key := regexp_replace(key, '[^a-z0-9-]', '-', 'g');
  return left(key, 80);
end $$;

-- True if a candidate business is already in the records, by any of the three rules in section 14: the same email
-- address, the same non-generic email domain, or the same normalised name (town included) — checked independently,
-- not by recomputing one contact-record key and comparing keys (that missed a name match whenever the existing
-- record happened to have its own domain, since its key was then "d-..." while a same-named candidate with no
-- domain of its own produced "n-...", and the two never matched even though the names were identical).
-- p_exclude_lead_id lets a lead's OWN approve-and-send check ask "is this business recorded anywhere else",
-- without the lead's own contact record (made the moment it was added) always matching itself.
create or replace function clive_is_duplicate(p_email text, p_name text, p_town text, p_exclude_lead_id uuid default null) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_email1 text; v_domain text; v_norm text; generic text[] := array['gmail','googlemail','hotmail','outlook','live','yahoo','ymail','icloud','me','aol','btinternet','sky','talktalk','virginmedia','msn','mail','protonmail'];
begin
  v_email1 := lower(trim(split_part(coalesce(p_email, ''), ',', 1)));
  v_domain := split_part(v_email1, '@', 2);
  v_norm := clive_normalise_name(p_name) || clive_normalise_name(coalesce(p_town, ''));
  return (v_norm <> '' or v_email1 <> '') and (
    exists (
      select 1 from clive_contacted c
      where (p_exclude_lead_id is null or c.lead_id is distinct from p_exclude_lead_id)
        and (
          (v_email1 <> '' and lower(split_part(coalesce(c.email, ''), ',', 1)) = v_email1)
          or (v_domain <> '' and not (split_part(v_domain, '.', 1) = any(generic)) and lower(coalesce(c.domain, '')) = v_domain)
          or (v_norm <> '' and clive_normalise_name(c.name) || clive_normalise_name(coalesce(c.town, '')) = v_norm)
        )
    )
    or exists (
      select 1 from clive_leads l
      where (p_exclude_lead_id is null or l.id is distinct from p_exclude_lead_id)
        and (
          (v_email1 <> '' and lower(split_part(coalesce(l.email, ''), ',', 1)) = v_email1)
          or (v_domain <> '' and not (split_part(v_domain, '.', 1) = any(generic)) and lower(split_part(coalesce(l.email, ''), ',', 1)) like '%@' || v_domain)
          or (v_norm <> '' and clive_normalise_name(l.name) || clive_normalise_name(coalesce(l.town, '')) = v_norm)
        )
    )
  );
end $$;
revoke all on function clive_is_duplicate(text, text, text, uuid) from public, anon;
grant execute on function clive_is_duplicate(text, text, text, uuid) to authenticated;

-- Lead score out of 100, shown as 1-5 stars (section 19). Not now / opted out leads score 0.
create or replace function clive_lead_score(l clive_leads) returns int
language plpgsql immutable as $$
declare s int := 0; words text;
begin
  if l.stage = 'lost' or l.opted_out_at is not null then return 0; end if;
  s := s + case when l.sites >= 10 then 30 when l.sites >= 4 then 25 when l.sites >= 2 then 15 else 0 end;
  words := lower(coalesce(l.sector, '') || ' ' || coalesce(l.name, ''));
  s := s + case
    when words ~ 'nursery|pre-school|preschool|care home|hotel|\minn\M|rooms|pool|spa|leisure|school|clinic|dental|vet|kitchen|restaurant|gastro' then 15
    when words ~ 'pub|\mbar\M|caf[eé]|coffee|bakery|takeaway|salon|barber|beauty|gym|fitness|tattoo|grooming|garage|venue|tea room|deli' then 10
    else 4 end;
  if l.channel = 'email' then
    if l.ltd = 'yes' then s := s + 15; end if;
    if l.email is not null and l.email <> '' then
      s := s + case when lower(split_part(split_part(l.email, ',', 1), '@', 2)) = any(array['gmail.com','googlemail.com','hotmail.com','outlook.com','live.com','yahoo.com','ymail.com','icloud.com','me.com','aol.com','btinternet.com','sky.com','talktalk.net','virginmedia.com','msn.com','mail.com','protonmail.com']) then 3 else 10 end;
    end if;
    if l.contact is not null and l.contact <> '' then s := s + 8; end if;
  else
    if l.contact is not null and l.contact <> '' then s := s + 10; end if;
    if l.phone is not null and l.phone <> '' then s := s + 5; end if;
  end if;
  if l.group_data is not null and jsonb_array_length(coalesce(l.group_data -> 'venues', '[]'::jsonb)) > 0 then s := s + 5; end if;
  s := s + case when l.priority = 'hot' then 10 when l.priority = 'warm' then 5 else 0 end;
  s := s + case when l.stage = 'offer' then 20 when l.stage = 'replied' then 15 else 0 end;
  if l.snooze_woke then s := s + 5; end if;
  if l.new_business is not null then s := s + 10; end if;
  return least(s, 100);
end $$;

-- 1 to 5 gold stars from the score above (0 only for not-now / opted-out leads, which clive_lead_score already zeroes).
create or replace function clive_lead_stars(l clive_leads) returns int
language sql immutable as $$ select case when clive_lead_score(l) = 0 then 0 else ceil(clive_lead_score(l) / 20.0)::int end $$;

-- Team score (section 12): one point per credited tracker step, from the activity log. A reply that makes the
-- follow-up "Not needed" scores twice (it logs two matching entries), which this simply counts.
create or replace function clive_team_score() returns table (by text, points int)
language sql stable security definer set search_path = public as $$
  select a.by, count(*)::int from clive_activity a
  where a.by is not null and a.text ~* '^(email sent|call made|follow-up sent|not needed|they replied|interested|offer sent|signed up|back from snooze|called back)'
  group by a.by order by 2 desc
$$;
revoke all on function clive_team_score() from public, anon;
grant execute on function clive_team_score() to authenticated;

-- Every lead with its score and stars worked out (PostgREST cannot call a function that takes a row straight from
-- the browser, so the app reads scores through this view and writes through the table).
create view clive_leads_scored with (security_invoker = true) as
  select l.*, clive_lead_score(l) as score, clive_lead_stars(l) as stars from clive_leads l;
grant select on clive_leads_scored to authenticated;

comment on table clive_leads is 'Clive sales hub: one business (or one owner''s group) being approached. Tremcore-internal, never read by customers.';
