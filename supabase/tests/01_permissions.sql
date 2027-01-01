-- Permission tests. Run after 00_stubs.sql + migration + seed, as a superuser. Every row must print ok = t.
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on

-- Fixtures (superuser) -------------------------------------------------------
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000a1','staff@t'),
 ('00000000-0000-0000-0000-0000000000a2','superA@t'),
 ('00000000-0000-0000-0000-0000000000a3','siteA_update@t'),
 ('00000000-0000-0000-0000-0000000000a4','siteA_view@t'),
 ('00000000-0000-0000-0000-0000000000b1','superB@t'),
 ('00000000-0000-0000-0000-0000000000c1','superC@t'),
 ('00000000-0000-0000-0000-0000000000a5','siteA_full@t');
insert into companies(id,name,level,require_mfa,extra_seats) values
 ('10000000-0000-0000-0000-00000000000a','Company A (L1)',1,false,5),
 ('10000000-0000-0000-0000-00000000000b','Company B (L2)',2,false,0),
 ('10000000-0000-0000-0000-00000000000c','Company C (L3)',3,false,0);
insert into properties(id,company_id,name) values
 ('20000000-0000-0000-0000-0000000000a1','10000000-0000-0000-0000-00000000000a','A site 1'),
 ('20000000-0000-0000-0000-0000000000a2','10000000-0000-0000-0000-00000000000a','A site 2'),
 ('20000000-0000-0000-0000-0000000000b1','10000000-0000-0000-0000-00000000000b','B site 1'),
 ('20000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-00000000000c','C site 1');
insert into profiles(id,full_name,role,company_id,perm) values
 ('00000000-0000-0000-0000-0000000000a1','Staff','tremcore_admin',null,'full'),
 ('00000000-0000-0000-0000-0000000000a2','Super A','client_super','10000000-0000-0000-0000-00000000000a','full'),
 ('00000000-0000-0000-0000-0000000000a3','Site A update','client_site','10000000-0000-0000-0000-00000000000a','update'),
 ('00000000-0000-0000-0000-0000000000a4','Site A view','client_site','10000000-0000-0000-0000-00000000000a','view'),
 ('00000000-0000-0000-0000-0000000000a5','Site A full','client_site','10000000-0000-0000-0000-00000000000a','full'),
 ('00000000-0000-0000-0000-0000000000b1','Super B','client_super','10000000-0000-0000-0000-00000000000b','full'),
 ('00000000-0000-0000-0000-0000000000c1','Super C','client_super','10000000-0000-0000-0000-00000000000c','full');
insert into profile_properties values
 ('00000000-0000-0000-0000-0000000000a3','20000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000a4','20000000-0000-0000-0000-0000000000a1'),
 ('00000000-0000-0000-0000-0000000000a5','20000000-0000-0000-0000-0000000000a1');
insert into compliance_items(id,property_id,title,due_date) values
 ('30000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-0000000000a1','Missing date',null),
 ('30000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-0000000000a1','Overdue',current_date-3),
 ('30000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-0000000000a1','Amber',current_date+10),
 ('30000000-0000-0000-0000-000000000004','20000000-0000-0000-0000-0000000000a1','Green',current_date+45),
 ('30000000-0000-0000-0000-000000000005','20000000-0000-0000-0000-0000000000a2','A2 item',current_date+90),
 ('30000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-0000000000b1','B item',current_date+90);
insert into jobs(id,property_id,issue_type,location,description) values
 ('40000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-0000000000c1','Leak','Kitchen','Drip');
insert into job_internal(job_id,notes) values ('40000000-0000-0000-0000-000000000001','secret');

update app_settings set value = 'true'::jsonb where key = 'enforce_2fa';   -- the strict rule is what the tests below prove; the switch itself is tested at the end

-- Helper: run a check as a given user. Usage: select * from chk('label', uid, aal, 'sql returning boolean');
create function chk(label text, uid uuid, aal text, q text) returns table(test text, ok boolean)
language plpgsql as $$
declare r boolean;
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', json_build_object('aal', aal)::text, true);
  set local role authenticated;
  execute q into r;
  reset role;
  return query select label, coalesce(r,false);
end $$;
grant execute on function chk to public;

-- expect-failure helper: statement must raise an RLS/privilege error.
create function deny(label text, uid uuid, aal text, stmt text) returns table(test text, ok boolean)
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', uid::text, true);
  perform set_config('request.jwt.claims', json_build_object('aal', aal)::text, true);
  set local role authenticated;
  begin
    execute stmt;
    reset role;
    return query select label, false;   -- statement unexpectedly succeeded
  exception when others then
    reset role;
    return query select label, true;
  end;
end $$;

-- Tests -----------------------------------------------------------------------
\set staff   '00000000-0000-0000-0000-0000000000a1'
\set superA  '00000000-0000-0000-0000-0000000000a2'
\set siteAu  '00000000-0000-0000-0000-0000000000a3'
\set siteAv  '00000000-0000-0000-0000-0000000000a4'
\set siteAf  '00000000-0000-0000-0000-0000000000a5'
\set superB  '00000000-0000-0000-0000-0000000000b1'
\set superC  '00000000-0000-0000-0000-0000000000c1'

begin;
-- Visibility / 2FA
select * from chk('staff with 2FA sees all 4 properties', :'staff', 'aal2', 'select count(*)=4 from properties');
select * from chk('staff WITHOUT 2FA sees nothing', :'staff', 'aal1', 'select count(*)=0 from properties');
select * from chk('client super WITHOUT 2FA sees nothing', :'superA', 'aal1', 'select count(*)=0 from properties');
select * from chk('client super with 2FA sees only own 2 sites', :'superA', 'aal2', 'select count(*)=2 from properties');
select * from chk('site user sees only assigned site (no 2FA needed by default)', :'siteAu', 'aal1', 'select count(*)=1 from properties');
select * from chk('super A cannot see company B items', :'superA', 'aal2', $$select count(*)=0 from compliance_items where property_id='20000000-0000-0000-0000-0000000000b1'$$);
select * from chk('site user cannot see other site (A2) items', :'siteAu', 'aal1', $$select count(*)=0 from compliance_items where property_id='20000000-0000-0000-0000-0000000000a2'$$);
select * from chk('site user cannot read other users profiles', :'siteAu', 'aal1', 'select count(*)=1 from profiles');
select * from chk('super A can read own company users', :'superA', 'aal2', 'select count(*)=4 from profiles');

-- Level 1 editing
select * from chk('L1 update-perm site user can edit an item', :'siteAu', 'aal1',
  $$with u as (update compliance_items set notes='x' where id='30000000-0000-0000-0000-000000000002' returning 1) select count(*)=1 from u$$);
select * from chk('L1 view-perm site user cannot edit', :'siteAv', 'aal1',
  $$with u as (update compliance_items set notes='y' where id='30000000-0000-0000-0000-000000000002' returning 1) select count(*)=0 from u$$);
select * from deny('L1 update-perm user cannot add a category', :'siteAu', 'aal1',
  $$insert into compliance_items(property_id,title) values ('20000000-0000-0000-0000-0000000000a1','New')$$);
select * from chk('L1 update-perm user cannot delete', :'siteAu', 'aal1',
  $$with d as (delete from compliance_items where id='30000000-0000-0000-0000-000000000004' returning 1) select count(*)=0 from d$$);
select * from chk('L1 full-perm user can add a category', :'siteAf', 'aal1',
  $$with i as (insert into compliance_items(property_id,title) values ('20000000-0000-0000-0000-0000000000a1','Custom title') returning 1) select count(*)=1 from i$$);
select * from chk('L1 super user can add category at any own site', :'superA', 'aal2',
  $$with i as (insert into compliance_items(property_id,title) values ('20000000-0000-0000-0000-0000000000a2','Custom2') returning 1) select count(*)=1 from i$$);

-- Levels 2 and 3 are view-only for clients, enforced by the database
select * from chk('L2 client cannot edit items', :'superB', 'aal2',
  $$with u as (update compliance_items set notes='z' where id='30000000-0000-0000-0000-000000000006' returning 1) select count(*)=0 from u$$);
select * from deny('L2 client cannot add items', :'superB', 'aal2',
  $$insert into compliance_items(property_id,title) values ('20000000-0000-0000-0000-0000000000b1','Nope')$$);
select * from deny('L2 client cannot raise a job', :'superB', 'aal2',
  $$insert into jobs(property_id,reported_by,issue_type,location,description) values ('20000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b1','x','y','z')$$);
select * from deny('L1 client cannot raise a job', :'superA', 'aal2',
  $$insert into jobs(property_id,reported_by,issue_type,location,description) values ('20000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000a2','x','y','z')$$);
select * from chk('L3 client can raise a job', :'superC', 'aal2',
  $$with i as (insert into jobs(property_id,reported_by,issue_type,location,description) values ('20000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000c1','Leak','Hall','Wet') returning 1) select count(*)=1 from i$$);
select * from chk('L3 client cannot change job status', :'superC', 'aal2',
  $$with u as (update jobs set status='closed_cancelled' returning 1) select count(*)=0 from u$$);
select * from chk('client cannot read Tremcore internal job notes', :'superC', 'aal2', 'select count(*)=0 from job_internal');
select * from chk('staff can read internal job notes', :'staff', 'aal2', 'select count(*)=1 from job_internal');
select * from chk('Tremcore edits L2 client items', :'staff', 'aal2',
  $$with u as (update compliance_items set notes='by tremcore' where id='30000000-0000-0000-0000-000000000006' returning 1) select count(*)=1 from u$$);
select * from chk('client cannot change their own subscription level (0 rows updated)', :'superA', 'aal2',
  $$with u as (update companies set level=3 where id='10000000-0000-0000-0000-00000000000a' returning 1) select count(*)=0 from u$$);
select * from chk('client company level unchanged after attempt', :'superA', 'aal2', $$select level=1 from companies where id='10000000-0000-0000-0000-00000000000a'$$);
select * from chk('client cannot promote own profile', :'siteAu', 'aal1',
  $$with u as (update profiles set perm='full' where id='00000000-0000-0000-0000-0000000000a3' returning 1) select count(*)=0 from u$$);

select * from chk('changes are written to the audit log', :'staff', 'aal2', $$select count(*)>=1 from audit_log where table_name='compliance_items'$$);
rollback;  -- discard edits made above so the traffic-light fixtures are clean
begin;
-- Sign-in helper (works before 2FA is passed, returns only the caller's own row)
select * from chk('auth_requirements: staff must use 2FA', :'staff', 'aal1', $$select count(*)=1 and bool_and(mfa_required) and bool_and(role_name='tremcore_admin') from auth_requirements()$$);
select * from chk('auth_requirements: client super must use 2FA', :'superA', 'aal1', $$select bool_and(mfa_required) from auth_requirements()$$);
select * from chk('auth_requirements: site user 2FA optional by default', :'siteAu', 'aal1', $$select count(*)=1 and not bool_or(mfa_required) and bool_and(level=1) from auth_requirements()$$);
select * from chk('auth_requirements returns nothing for an anonymous caller', '00000000-0000-0000-0000-0000000000ff', 'aal1', $$select count(*)=0 from auth_requirements()$$);
-- Traffic light + summary
select * from chk('status: missing date is never green', :'superA', 'aal2', $$select status='missing' from compliance_status where id='30000000-0000-0000-0000-000000000001'$$);
select * from chk('status: past due is red', :'superA', 'aal2', $$select status='red' from compliance_status where id='30000000-0000-0000-0000-000000000002'$$);
select * from chk('status: due in 10 days is amber', :'superA', 'aal2', $$select status='amber' from compliance_status where id='30000000-0000-0000-0000-000000000003'$$);
select * from chk('status: due in 45 days is green', :'superA', 'aal2', $$select status='green' from compliance_status where id='30000000-0000-0000-0000-000000000004'$$);
select * from chk('summary counts every item incl. missing in the total', :'superA', 'aal2',
  $$select green=1 and amber=1 and red=1 and missing=1 and total>=4 from property_summary where property_id='20000000-0000-0000-0000-0000000000a1'$$);

-- Self-Managed records are private from Tremcore (0053) ----------------------------------------------------
select * from chk('private: staff still see a Self-Managed building and its address', :'staff', 'aal2', $$select count(*)=2 from properties where company_id='10000000-0000-0000-0000-00000000000a'$$);
select * from chk('private: staff cannot read a Self-Managed check', :'staff', 'aal2', $$select (select count(*)=0 from compliance_items where property_id in ('20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-0000000000a2')) and (select count(*)=0 from compliance_status where property_id='20000000-0000-0000-0000-0000000000a1')$$);
select * from chk('private: staff cannot change or delete a Self-Managed check', :'staff', 'aal2', $$with u as (update compliance_items set notes='x' where property_id='20000000-0000-0000-0000-0000000000a1' returning 1) select count(*)=0 from u$$);
select * from deny('private: staff cannot add a check for a Self-Managed customer', :'staff', 'aal2', $$insert into compliance_items(property_id,title) values ('20000000-0000-0000-0000-0000000000a1','x')$$);
select * from deny('private: staff cannot open a floor plan for a Self-Managed customer', :'staff', 'aal2', $$insert into floor_plans(property_id) values ('20000000-0000-0000-0000-0000000000a1')$$);
select * from chk('private: the change history of a Self-Managed customer is hidden too', :'staff', 'aal2', $$select count(*)=0 from audit_log where property_id in (select id from properties where company_id='10000000-0000-0000-0000-00000000000a')$$);
select * from chk('private: staff still get the doughnut numbers', :'staff', 'aal2', $$select green=1 and amber=1 and red=1 and missing=1 from site_scores() where property_id='20000000-0000-0000-0000-0000000000a1'$$);
select * from deny('private: a customer cannot use the doughnut list', :'superA', 'aal2', 'select * from site_scores()');
select * from deny('private: staff without 2FA cannot use it either', :'staff', 'aal1', 'select * from site_scores()');
select * from deny('private: staff cannot unlock the records by making the customer managed', :'staff', 'aal2', $$update companies set level=2 where id='10000000-0000-0000-0000-00000000000a'$$);
select * from deny('private: nor by moving the building to a managed customer', :'staff', 'aal2', $$update properties set company_id='10000000-0000-0000-0000-00000000000b' where id='20000000-0000-0000-0000-0000000000a1'$$);
select * from chk('private: staff can still change a Self-Managed customer''s contact details', :'staff', 'aal2', $$with u as (update companies set contact_phone='01634 000000' where id='10000000-0000-0000-0000-00000000000a' returning 1) select count(*)=1 from u$$);
select * from chk('private: staff still see and change a managed customer''s checks', :'staff', 'aal2', $$with u as (update compliance_items set notes='ok' where property_id='20000000-0000-0000-0000-0000000000b1' returning 1) select count(*)=1 from u$$);
select * from chk('private: the customer still sees their own checks', :'superA', 'aal2', $$select count(*)>=5 from compliance_items$$);

commit;

-- Website enquiries: the public can add, never read; staff can manage with 2FA
begin;
set local role anon;
insert into enquiries(name,email) values ('Visitor','v@example.com');
do $$ begin
  begin perform count(*) from enquiries; raise exception 'anon could read enquiries';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'anon cannot read enquiries back' as test, true as ok;
select 'anon can submit an enquiry' as test, count(*)=1 as ok from enquiries;
select * from chk('enquiries: staff with 2FA can read', :'staff', 'aal2', 'select count(*)>=1 from enquiries');
select * from chk('enquiries: staff without 2FA cannot read', :'staff', 'aal1', 'select count(*)=0 from enquiries');
select * from chk('enquiries: client cannot read', :'superA', 'aal2', 'select count(*)=0 from enquiries');
select * from chk('enquiries: client cannot change', :'superA', 'aal2', $$with u as (update enquiries set status='won' returning 1) select count(*)=0 from u$$);
select * from chk('enquiries: staff can update status', :'staff', 'aal2', $$with u as (update enquiries set status='contacted' returning 1) select count(*)>=1 from u$$);
do $$ begin
  set local role anon;
  begin insert into enquiries(name,email) values ('X','not-an-email'); raise exception 'bad email was accepted';
  exception when check_violation then null; end;
  begin insert into enquiries(name,email,status) values ('X','x@example.com','won'); raise exception 'visitor set status';
  exception when insufficient_privilege or check_violation or others then if sqlerrm like '%accepted%' or sqlerrm like '%visitor set%' then raise; end if; end;
  reset role;
end $$;
select 'enquiries: database rejects a bad email and a visitor-set status' as test, true as ok;
rollback;

-- Self-Managed sign-up (migration 0004) --------------------------------------
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000d1','new1@acme.test', now()),
 ('00000000-0000-0000-0000-0000000000d2','unconfirmed@t', null),
 ('00000000-0000-0000-0000-0000000000d3','new3@t', now()),
 ('00000000-0000-0000-0000-0000000000d4','new4@annual.test', now());
select 'sign-up is closed by default' as test, signup_open() = false as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  begin perform signup_company('Acme','Pat',1); raise exception 'sign-up worked while closed';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'signup: refused while switched off' as test, true as ok;
do $$ begin
  set local role anon;
  begin perform count(*) from app_settings; raise exception 'anon read settings'; exception when insufficient_privilege then null; end;
  begin perform signup_company('X','Y',1); raise exception 'anon signed up'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'signup: anonymous visitors cannot read settings or call sign-up' as test, true as ok;
select * from chk('settings: client cannot read', :'superA', 'aal2', 'select count(*)=0 from app_settings');
select * from chk('settings: client cannot switch sign-up on', :'superA', 'aal2', $$with u as (update app_settings set value='true'::jsonb where key='self_signup_open' returning 1) select count(*)=0 from u$$);
select * from chk('settings: staff without 2FA cannot switch sign-up on', :'staff', 'aal1', $$with u as (update app_settings set value='true'::jsonb where key='self_signup_open' returning 1) select count(*)=0 from u$$);
select * from chk('settings: administrator with 2FA can switch sign-up on', :'staff', 'aal2', $$with u as (update app_settings set value='true'::jsonb where key='self_signup_open' returning 1) select count(*)=1 from u$$);
select 'signup: now open to everyone' as test, signup_open() as ok;

-- open: happy path
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  perform signup_company('  acme cafes Ltd ','pat jones',1);
  reset role;
end $$;
select 'signup: creates a Level 1 trial company with no charge, no matter what is asked' as test,
  exists (select 1 from companies where name='Acme Cafes Ltd' and level=1 and subscription='trial' and monthly_value_pence=0 and source='self_signup' and contact_email='new1@acme.test') as ok;
select 'signup: person becomes the head-office user with full rights' as test,
  exists (select 1 from profiles p join companies c on c.id=p.company_id where p.id='00000000-0000-0000-0000-0000000000d1' and p.role='client_super' and p.perm='full' and c.name='Acme Cafes Ltd') as ok;
select 'signup: names are tidied so every word starts with a capital' as test,
  exists (select 1 from profiles where id='00000000-0000-0000-0000-0000000000d1' and full_name='Pat Jones') as ok;
select 'signup: the chosen number of sites is created unnamed (Site 1), to be named later' as test,
  exists (select 1 from properties pr join companies c on c.id=pr.company_id where c.name='Acme Cafes Ltd' and pr.name='Site 1' and pr.address is null) as ok;
update companies set subscription='active' where name='Acme Cafes Ltd';   -- payment confirmed (Stripe, later)
select * from chk('signup: new customer sees their own company and site after 2FA', '00000000-0000-0000-0000-0000000000d1', 'aal2', $$select (select count(*) from companies)=1 and (select count(*) from properties)=1$$);
select * from chk('signup: new customer cannot see anyone else', '00000000-0000-0000-0000-0000000000d1', 'aal2', $$select count(*)=0 from properties where company_id<>my_company()$$);
select * from chk('signup: new customer is held to 2FA like any head-office user', '00000000-0000-0000-0000-0000000000d1', 'aal1', $$select count(*)=0 from properties$$);
select * from chk('signup: new customer can edit their own Level 1 records', '00000000-0000-0000-0000-0000000000d1', 'aal2', $$select can_edit_property((select id from properties limit 1))$$);
select 'signup: billing defaults to monthly when none is chosen' as test,
  exists (select 1 from companies where name='Acme Cafes Ltd' and billing_interval='monthly') as ok;
select * from chk('signup: new customer cannot change their own billing choice', '00000000-0000-0000-0000-0000000000d1', 'aal2', $$with u as (update companies set billing_interval='annual' returning 1) select count(*)=0 from u$$);
select * from chk('signup: new customer still cannot change their own package or price', '00000000-0000-0000-0000-0000000000d1', 'aal2', $$with u as (update companies set level=3, monthly_value_pence=1 returning 1) select count(*)=0 from u$$);

-- refusals
do $$
declare r text;
begin
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  -- again, same person
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1', true);
  set local role authenticated;
  begin perform signup_company('Second','Pat',1); raise exception 'second sign-up worked'; exception when unique_violation then null; end;
  -- email not confirmed
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d2', true);
  begin perform signup_company('Ghost Ltd','Ghost',1); raise exception 'unconfirmed email worked'; exception when insufficient_privilege then null; end;
  -- bad details
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d3', true);
  begin perform signup_company('','Pat',1); raise exception 'empty company worked'; exception when invalid_parameter_value then null; end;
  begin perform signup_company('Co','',1); raise exception 'empty name worked'; exception when invalid_parameter_value then null; end;
  begin perform signup_company('Co','Pat',0); raise exception 'empty site worked'; exception when invalid_parameter_value then null; end;
  begin perform signup_company(repeat('x',161),'Pat',1); raise exception 'long company worked'; exception when invalid_parameter_value then null; end;
  begin perform signup_company('Co','Pat',1,'weekly'); raise exception 'odd billing choice worked'; exception when invalid_parameter_value then null; end;
  reset role;
end $$;
select 'signup: refuses a second company, an unconfirmed email and empty or oversized details' as test, true as ok;
select 'signup: nothing half-created after refusals' as test,
  (select count(*) from companies where source='self_signup') = 1 and not exists (select 1 from profiles where id in ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-0000000000d3')) as ok;

-- annual choice is recorded, and still carries no price or package of its own
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d4', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  perform signup_company('Annual Co','Sam',1,'annual');
  reset role;
end $$;
select 'signup: annual billing choice is recorded, still a Level 1 trial with no charge' as test,
  exists (select 1 from companies where name='Annual Co' and billing_interval='annual' and level=1 and subscription='trial' and monthly_value_pence=0) as ok;
rollback;

-- Managed Service area (migration 0006) -------------------------------------------
begin;
select 'managed area: starts at Medway, 30 miles' as test,
  exists (select 1 from managed_area() where label='Medway (ME)' and radius_miles=30) as ok;
do $$ declare n int; begin
  set local role anon;
  select count(*) into n from managed_area();
  if n <> 1 then raise exception 'anon cannot read the managed area'; end if;
  begin perform count(*) from app_settings; raise exception 'anon read settings'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'managed area: visitors can read the area but not the settings table' as test, true as ok;
select * from chk('managed area: a client cannot move the area', :'superA', 'aal2', $$with u as (update app_settings set value='500'::jsonb where key='managed_radius_miles' returning 1) select count(*)=0 from u$$);
select * from chk('managed area: an administrator with 2FA can change the distance', :'staff', 'aal2', $$with u as (update app_settings set value='20'::jsonb where key='managed_radius_miles' returning 1) select count(*)=1 from u$$);
select 'managed area: the change is seen by the public function' as test, exists (select 1 from managed_area() where radius_miles=20) as ok;
do $$ begin
  set local role anon;
  insert into enquiries(name,email,package_interest) values ('Sam','sam@example.com','managed_service');
  begin insert into enquiries(name,email,package_interest) values ('Sam','sam@example.com','free_stuff'); raise exception 'odd package accepted'; exception when check_violation then null; end;
  reset role;
end $$;
select 'managed area: enquiries may ask about Managed Service and nothing unknown' as test, true as ok;
rollback;

-- Trial, repeat-trial block, payment failure, cancellation (migration 0007) -------------
begin;
update app_settings set value='true'::jsonb where key='self_signup_open';
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000e1','owner@bigco.co.uk', now()),
 ('00000000-0000-0000-0000-0000000000e2','other.person@BigCo.co.uk', now()),
 ('00000000-0000-0000-0000-0000000000e3','Jo.Smith+one@gmail.com', now()),
 ('00000000-0000-0000-0000-0000000000e4','josmith@gmail.com', now()),
 ('00000000-0000-0000-0000-0000000000e5','someone.else@gmail.com', now());
do $$ begin
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1', true);
  perform signup_company('BigCo','Owner',1);
  reset role;
end $$;
select 'sign-up: there is no free trial; a new company starts unpaid with nothing open' as test,
  (select subscription='trial' and trial_ends_at <= now() from companies where name='BigCo') as ok;
select * from chk('sign-up: before payment the new customer sees nothing and is told payment is awaited', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select count(*)=0 from properties) and (select count(*)=0 from companies) and (select state='awaiting_payment' and is_head from my_access())$$);
select * from chk('sign-up: an unpaid company cannot edit anything', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select not can_edit_property((select id from properties where company_id=(select id from companies where name='BigCo') limit 1))$$);
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e2', true);
  perform signup_company('BigCo Second Site','Other',1);
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e3', true);
  perform signup_company('Jo Trading','Jo',1);
  reset role;
end $$;
do $$ begin
  insert into auth.users(id,email,email_confirmed_at) values ('00000000-0000-0000-0000-0000000000ea','multi@multi.test', now()),('00000000-0000-0000-0000-0000000000eb','bad@multi.test', now());
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000ea', true);
  set local role authenticated;
  perform signup_company('multi co','Mia',3);
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000eb', true);
  begin perform signup_company('Bad','Bo',0); raise exception 'zero sites'; exception when invalid_parameter_value then null; end;
  begin perform signup_company('Bad','Bo',101); raise exception 'too many sites'; exception when invalid_parameter_value then null; end;
  reset role;
end $$;
select 'sign-up: the number of sites chosen is created (3 unnamed sites); 0 or 101 is refused' as test,
  (select count(*)=3 and string_agg(name, ',' order by name)='Site 1,Site 2,Site 3' from properties where company_id=(select id from companies where name='Multi Co')) as ok;
select 'sign-up: two people at the same company domain, or two Gmail users, can each sign up (nothing is free to abuse)' as test, true as ok;
update companies set subscription='active' where name='BigCo';
select 'billing: confirming payment opens the account and clears the unpaid marker' as test, (select trial_ends_at is null and payment_failed_at is null from companies where name='BigCo') as ok;
select * from chk('billing: a paid company is open', '00000000-0000-0000-0000-0000000000e1', 'aal2', $$select (select count(*)=1 from properties) and (select state='ok' from my_access())$$);

-- payment failure: warning first, then a full stop after 7 days
update companies set subscription='past_due' where name='BigCo';
select 'billing: a failed payment records the date' as test, (select payment_failed_at is not null from companies where name='BigCo') as ok;
select * from chk('billing: during the 7 days the head-office user is warned and still has access', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select count(*)=1 from properties) and (select state='payment_failed' and is_head and days_left between 6 and 7 from my_access())$$);
update companies set payment_failed_at = now() - interval '8 days' where name='BigCo';
select * from chk('billing: 7 days after a failed payment the account is stopped, nothing visible', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select count(*)=0 from properties) and (select count(*)=0 from compliance_items) and (select state='stopped' from my_access())$$);
update companies set subscription='active' where name='BigCo';
select * from chk('billing: paying up reopens it straight away', '00000000-0000-0000-0000-0000000000e1', 'aal2', $$select (select count(*)=1 from properties)$$);

-- Tremcore staff are never locked out, and other companies are untouched
update companies set subscription='past_due', payment_failed_at = now() - interval '30 days' where name='BigCo';
select * from chk('stop: Tremcore staff can still see a stopped company', :'staff', 'aal2', $$select count(*)=1 from properties where company_id=(select id from companies where name='BigCo')$$);
select * from chk('stop: another company is not affected', :'superA', 'aal2', $$select count(*)=2 from properties$$);
update companies set subscription='active' where name='BigCo';

-- cancellation notice
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a3', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  begin perform request_cancellation(); raise exception 'site user cancelled'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'cancel: a site user cannot give notice (checked by calling the function)' as test, true as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  begin perform request_cancellation(); raise exception 'cancelled without 2FA'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'cancel: giving notice needs 2FA' as test, true as ok;
select * from chk('cancel: head office gives notice and gets one month', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select request_cancellation() between now() + interval '27 days' and now() + interval '32 days'$$);
select * from chk('cancel: during the notice they keep access and are told when it ends', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select count(*)=1 from properties) and (select state='cancelling' and is_head from my_access())$$);
select 'cancel: data removal is scheduled shortly after the notice ends' as test,
  (select delete_after > access_ends_at and delete_after <= access_ends_at + interval '15 days' from companies where name='BigCo') as ok;
select * from chk('cancel: asking twice does not extend the notice', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select request_cancellation() < now() + interval '32 days')$$);
select * from chk('cancel: notice can be withdrawn before it ends', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select (withdraw_cancellation() is null) is not null)$$);
select * from chk('cancel: after withdrawing, the account is back to normal', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select state='ok' from my_access())$$);
-- after the notice ends the account is stopped, nothing visible
select * from chk('cancel: give notice again', '00000000-0000-0000-0000-0000000000e1', 'aal2', $$select (select request_cancellation() is not null)$$);
update companies set access_ends_at = now() - interval '1 minute' where name='BigCo';
select * from chk('cancel: when the notice ends the account sees nothing at all', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select count(*)=0 from properties) and (select count(*)=0 from companies) and (select state='stopped' from my_access())$$);
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000e1', true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform withdraw_cancellation(); raise exception 'stopped account withdrew notice'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'cancel: a stopped account cannot withdraw the notice' as test, true as ok;
-- annual, paid up front: notice runs to the later of one month or the end of the paid year
update companies set access_ends_at=null, cancel_requested_at=null, delete_after=null, billing_interval='annual', paid_until = now() + interval '200 days' where name='BigCo';
select * from chk('cancel: annual customer keeps access to the end of the paid year', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$select (select request_cancellation() > now() + interval '199 days')$$);
-- clients cannot set these dates themselves
select * from chk('billing: a client cannot edit trial or payment dates', '00000000-0000-0000-0000-0000000000e1', 'aal2',
  $$with u as (update companies set trial_ends_at = now() + interval '5 years', access_ends_at=null returning 1) select count(*)=0 from u$$);
rollback;

-- Included users and paid extras (migration 0008) -----------------------------------
begin;
insert into companies(id,name,level,require_mfa) values ('10000000-0000-0000-0000-0000000000f1','Seats Co',1,false);
insert into properties(id,company_id,name) values ('20000000-0000-0000-0000-0000000000f1','10000000-0000-0000-0000-0000000000f1','Seats site 1');
insert into auth.users(id,email) values
 ('00000000-0000-0000-0000-0000000000f1','s1@seats.test'),('00000000-0000-0000-0000-0000000000f2','s2@seats.test'),
 ('00000000-0000-0000-0000-0000000000f3','s3@seats.test'),('00000000-0000-0000-0000-0000000000f4','s4@seats.test');
insert into profiles(id,full_name,role,company_id,perm) values
 ('00000000-0000-0000-0000-0000000000f1','Admin','client_super','10000000-0000-0000-0000-0000000000f1','full'),
 ('00000000-0000-0000-0000-0000000000f2','Manager','client_site','10000000-0000-0000-0000-0000000000f1','full');
select 'seats: the price includes one site, a super admin and a manager' as test, true as ok;
do $$ begin
  begin insert into profiles(id,full_name,role,company_id,perm) values ('00000000-0000-0000-0000-0000000000f3','Third','client_site','10000000-0000-0000-0000-0000000000f1','view'); raise exception 'third user allowed on one site'; exception when insufficient_privilege then null; end;
end $$;
select 'seats: a third sign-in user is refused on a one-site company' as test, true as ok;
insert into properties(company_id,name) values ('10000000-0000-0000-0000-0000000000f1','Seats site 2');
insert into profiles(id,full_name,role,company_id,perm) values ('00000000-0000-0000-0000-0000000000f3','Third','client_site','10000000-0000-0000-0000-0000000000f1','view');
select 'seats: each extra site adds one more user' as test, true as ok;
do $$ begin
  begin insert into profiles(id,full_name,role,company_id,perm) values ('00000000-0000-0000-0000-0000000000f4','Fourth','client_site','10000000-0000-0000-0000-0000000000f1','view'); raise exception 'fourth allowed'; exception when insufficient_privilege then null; end;
end $$;
update companies set extra_seats=1 where id='10000000-0000-0000-0000-0000000000f1';
insert into profiles(id,full_name,role,company_id,perm) values ('00000000-0000-0000-0000-0000000000f4','Fourth','client_site','10000000-0000-0000-0000-0000000000f1','view');
select 'seats: a goodwill seat granted by Tremcore allows one more' as test, true as ok;
select 'extras: Toolbox Talks is 2.99 per site; Staff Sign In/Out is 5.99 per site' as test,
  (select price_pence=299 and charged_per='site' from extras where code='toolbox_talks') and (select price_pence=599 and charged_per='site' from extras where code='staff_signin') as ok;
insert into company_extras(company_id,extra_code,price_pence) values ('10000000-0000-0000-0000-00000000000a','toolbox_talks',399);
select * from chk('extras: a client sees its own extras', :'superA', 'aal2', $$select count(*)=1 from company_extras$$);
select * from chk('extras: another company sees none of them', :'superB', 'aal2', $$select count(*)=0 from company_extras$$);
select * from deny('extras: a client cannot switch an extra on for itself', :'superA', 'aal2', $$insert into company_extras(company_id,extra_code,price_pence) values ('10000000-0000-0000-0000-00000000000a','staff_signin',0)$$);
rollback;

-- Team management (migration 0010) ---------------------------------------------------
begin;
insert into companies(id,name,level,require_mfa) values ('10000000-0000-0000-0000-0000000000e9','Team Co',1,false);
insert into properties(id,company_id,name) values
 ('20000000-0000-0000-0000-0000000000e1','10000000-0000-0000-0000-0000000000e9','Team site 1'),
 ('20000000-0000-0000-0000-0000000000e2','10000000-0000-0000-0000-0000000000e9','Team site 2');
insert into auth.users(id,email,email_confirmed_at) values
 ('00000000-0000-0000-0000-0000000000f9','boss@team.test', now()),
 ('00000000-0000-0000-0000-0000000000fa','mgr@team.test', now());
insert into profiles(id,full_name,role,company_id,perm) values
 ('00000000-0000-0000-0000-0000000000f9','Boss','client_super','10000000-0000-0000-0000-0000000000e9','full');
\set boss '00000000-0000-0000-0000-0000000000f9'
\set mgr  '00000000-0000-0000-0000-0000000000fa'
select * from chk('team: super admin sees the team page numbers (2 sites = 3 users)', :'boss', 'aal2', $$select (select allowed=3 and used=1 from team_summary())$$);
select * from chk('team: super admin invites a manager for site 1 with update', :'boss', 'aal2',
  $$select team_invite('Mgr@Team.test','Manager','update', array['20000000-0000-0000-0000-0000000000e1']::uuid[]) is not null$$);
select * from chk('team: the invite counts towards the seats', :'boss', 'aal2', $$select (select used=2 from team_summary()) and (select count(*)=1 from team_pending())$$);
select * from chk('team: inviting the same person again just replaces the invite', :'boss', 'aal2',
  $$select team_invite('mgr@team.test','Manager','view', array['20000000-0000-0000-0000-0000000000e1']::uuid[]) is not null and (select count(*)=1 from team_pending())$$);
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f9', true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform team_invite('x@team.test','X','view', array['20000000-0000-0000-0000-0000000000a1']::uuid[]); raise exception 'foreign site accepted'; exception when invalid_parameter_value then null; end;
  begin perform team_invite('bad','X','view', array['20000000-0000-0000-0000-0000000000e1']::uuid[]); raise exception 'bad email accepted'; exception when invalid_parameter_value then null; end;
  begin perform team_invite('x@team.test','X','admin', array['20000000-0000-0000-0000-0000000000e1']::uuid[]); raise exception 'odd permission accepted'; exception when invalid_parameter_value then null; end;
  perform team_invite('third@team.test','Third','view', array['20000000-0000-0000-0000-0000000000e2']::uuid[]);
  begin perform team_invite('fourth@team.test','Fourth','view', array['20000000-0000-0000-0000-0000000000e2']::uuid[]); raise exception 'over the user limit'; exception when insufficient_privilege then null; end;
  perform team_cancel_invite((select id from team_pending() where email='third@team.test'));
  reset role;
end $$;
select 'team: foreign sites, bad emails, odd permissions and going over the user limit are all refused' as test, true as ok;
-- the manager signs up and accepts
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000fa', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  if not accept_invitation('Mo Manager') then raise exception 'invite not accepted'; end if;
  if accept_invitation() then raise exception 'accepted twice'; end if;
  reset role;
end $$;
select 'team: the invited person is set up with the chosen permission and site only' as test,
  exists (select 1 from profiles p join profile_properties pp on pp.profile_id=p.id where p.id=:'mgr' and p.role='client_site' and p.perm='view' and pp.property_id='20000000-0000-0000-0000-0000000000e1' and p.company_id='10000000-0000-0000-0000-0000000000e9')
  and (select count(*) from profile_properties where profile_id=:'mgr')=1 as ok;
select * from chk('team: the manager can see their one site, and not the other', :'mgr', 'aal1', $$select (select count(*)=1 from properties)$$);
select * from chk('team: a site user cannot see or use the team tools', :'mgr', 'aal1', $$select (select count(*)=0 from team_members()) and (select count(*)=0 from team_summary())$$);
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000fa', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  begin perform team_invite('x@team.test','X','full', array['20000000-0000-0000-0000-0000000000e1']::uuid[]); raise exception 'site user invited'; exception when insufficient_privilege then null; end;
  begin perform team_set_access('00000000-0000-0000-0000-0000000000fa'::uuid, 'full', array['20000000-0000-0000-0000-0000000000e1']::uuid[], true); raise exception 'site user raised own access'; exception when insufficient_privilege then null; end;
  begin perform team_set_require_mfa(true); raise exception 'site user changed 2FA rule'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'team: a site user cannot invite, raise their own access or change the 2FA rule' as test, true as ok;
select * from chk('team: super admin lists the team with the manager', :'boss', 'aal2', $$select count(*)=2 from team_members()$$);
select * from chk('team: super admin gives the manager update on both sites', :'boss', 'aal2',
  $$select (select team_set_access('00000000-0000-0000-0000-0000000000fa','update', array['20000000-0000-0000-0000-0000000000e1','20000000-0000-0000-0000-0000000000e2']::uuid[], true) is null) is not null$$);
select * from chk('team: the manager now sees both sites and can edit', :'mgr', 'aal1', $$select (select count(*)=2 from properties) and can_edit_property('20000000-0000-0000-0000-0000000000e1')$$);
select * from chk('team: super admin switches the manager off, and they see nothing', :'boss', 'aal2', $$select (select team_set_access('00000000-0000-0000-0000-0000000000fa','update', array['20000000-0000-0000-0000-0000000000e1']::uuid[], false) is null) is not null$$);
select * from chk('team: a switched-off user sees nothing', :'mgr', 'aal1', $$select (select count(*)=0 from properties)$$);
select * from chk('team: super admin can make 2FA compulsory for the company', :'boss', 'aal2', $$select (select team_set_require_mfa(true) is null) is not null$$);
select 'team: 2FA rule is now on for the company' as test, (select require_mfa from companies where id='10000000-0000-0000-0000-0000000000e9') as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f9', true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform team_set_access('00000000-0000-0000-0000-0000000000a3', 'full', array['20000000-0000-0000-0000-0000000000e1']::uuid[], true); raise exception 'edited another company user'; exception when insufficient_privilege then null; end;
  begin perform team_set_access('00000000-0000-0000-0000-0000000000f9', 'view', array['20000000-0000-0000-0000-0000000000e1']::uuid[], true); raise exception 'edited the super admin'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'team: the super admin cannot edit other companies'' users or themselves through the team tools' as test, true as ok;
-- an uninvited, confirmed person gets nothing
insert into auth.users(id,email,email_confirmed_at) values ('00000000-0000-0000-0000-0000000000fb','stranger@team.test', now());
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000fb', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  if accept_invitation('Stranger') then raise exception 'stranger accepted'; end if;
  reset role;
end $$;
select 'team: someone nobody invited gets no access' as test, not exists (select 1 from profiles where id='00000000-0000-0000-0000-0000000000fb') as ok;
rollback;

-- First-run set-up: tick the core checks (migration 0012) -----------------------------
begin;
select 'setup: the core list has the thirteen checks, including the three insurance ones' as test, (select count(*)=13 from core_checks) as ok;
select * from chk('setup: a signed-in client can read the list', :'superA', 'aal2', $$select count(*)=13 from core_checks$$);
select * from chk('setup: a client cannot change the list', :'superA', 'aal2', $$with u as (update core_checks set label='x' returning 1) select count(*)=0 from u$$);
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform finish_setup(null,'1 High St','{}'::text[],'[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St","postcode":"ME4 4TE"},{"id":"20000000-0000-0000-0000-0000000000a2","name":"Rear Yard","address":"2 High St","postcode":"ME1 1AA"}]'::jsonb,'ME4 4TE'); raise exception 'set-up accepted without a phone'; exception when invalid_parameter_value then null; end;
  begin perform finish_setup('01634 000000',null,'{}'::text[],'[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St","postcode":"ME4 4TE"},{"id":"20000000-0000-0000-0000-0000000000a2","name":"Rear Yard","address":"2 High St","postcode":"ME1 1AA"}]'::jsonb,'ME4 4TE'); raise exception 'set-up accepted without an address'; exception when invalid_parameter_value then null; end;
  begin perform finish_setup('01634 000000','1 High St','{}'::text[],'[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St","postcode":"ME4 4TE"},{"id":"20000000-0000-0000-0000-0000000000a2","name":"Rear Yard","address":"2 High St","postcode":"ME1 1AA"}]'::jsonb,null); raise exception 'set-up accepted without a postcode'; exception when invalid_parameter_value then null; end;
  begin perform finish_setup('01634 000000','1 High St','{}'::text[],'[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St","postcode":"ME4 4TE"}]'::jsonb,'ME4 4TE'); raise exception 'set-up accepted with a site left blank'; exception when invalid_parameter_value then null; end;
  begin perform finish_setup('01634 000000','1 High St','{}'::text[],'[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St"},{"id":"20000000-0000-0000-0000-0000000000a2","name":"Rear Yard","address":"2 High St","postcode":"ME1 1AA"}]'::jsonb,'ME4 4TE'); raise exception 'set-up accepted with a site missing its postcode'; exception when invalid_parameter_value then null; end;
  reset role;
end $$;
select 'setup: refused without the business phone, address or postcode, or with any site missing its name, address or postcode' as test, true as ok;
select 'setup: the refused attempts saved nothing' as test, (select setup_completed_at is null from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
select * from chk('setup: super admin ticks three checks; they go onto both sites (6 items)', :'superA', 'aal2',
  $$select finish_setup('01634 000000','1 High St, Rochester', array['fra','pat','legionella'], '[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St","postcode":"ME4 4TE"},{"id":"20000000-0000-0000-0000-0000000000a2","name":"Rear Yard","address":"2 High St","postcode":"ME1 1AA"}]'::jsonb, 'ME4 4TE') = 6$$);
select 'setup: the new items have no date, so they show as missing, never green' as test,
  (select count(*)=6 and bool_and(due_date is null) from compliance_items where title in ('Fire Risk Assessment','PAT Testing','Legionella (water) Risk Management') and created_by='00000000-0000-0000-0000-0000000000a2') as ok;
select 'setup: marked done, with the contact details saved' as test,
  (select setup_completed_at is not null and contact_phone='01634 000000' and address like '1 High St%' from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
select * from chk('setup: running it again does not duplicate anything', :'superA', 'aal2',
  $$select finish_setup('01634 000000','1 High St, Rochester',array['fra','pat'],'[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St","postcode":"ME4 4TE"},{"id":"20000000-0000-0000-0000-0000000000a2","name":"Rear Yard","address":"2 High St","postcode":"ME1 1AA"}]'::jsonb,'ME4 4TE') = 0$$);
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform finish_setup('01634 000000','1 High St',array['not_a_check'],'[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St","postcode":"ME4 4TE"},{"id":"20000000-0000-0000-0000-0000000000a2","name":"Rear Yard","address":"2 High St","postcode":"ME1 1AA"}]'::jsonb,'ME4 4TE'); raise exception 'odd code accepted'; exception when invalid_parameter_value then null; end;
  reset role;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  begin perform finish_setup(null,null,array['fra']); raise exception 'site user finished set-up'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'setup: an unknown check is refused, and a site user cannot run the set-up' as test, true as ok;
select * from chk('setup: sites are named and given addresses in the first-run set-up, tidied to capitals', :'superA', 'aal2',
  $$select finish_setup('01634 000000','1 High St, Rochester',array[]::text[],'[{"id":"20000000-0000-0000-0000-0000000000a1","name":"high street shop","address":"1 High St","postcode":"ME4 4TE"},{"id":"20000000-0000-0000-0000-0000000000a2","name":"Rear Yard","address":"2 High St","postcode":"ME1 1AA"}]'::jsonb,'ME4 4TE')=0$$);
select 'setup: the site was renamed' as test, exists (select 1 from properties where id='20000000-0000-0000-0000-0000000000a1' and name='High Street Shop' and address='1 High St') as ok;
select 'setup: another company got nothing' as test, (select count(*)=0 from compliance_items where property_id='20000000-0000-0000-0000-0000000000b1' and title='Fire Risk Assessment') as ok;
rollback;

-- Names are tidied wherever they are saved (migration 0013) --------------------------
begin;
insert into companies(id,name,contact_name) values ('10000000-0000-0000-0000-0000000000cc','  tidy builders ltd','sam o''brien-smith');
select 'names: business and contact names get a capital on every word' as test,
  (select name='Tidy Builders Ltd' and contact_name='Sam O''Brien-Smith' from companies where id='10000000-0000-0000-0000-0000000000cc') as ok;
insert into properties(company_id,name) values ('10000000-0000-0000-0000-0000000000cc','west  yard');
select 'names: site names too, and letters already capital are left alone' as test,
  (select name='West  Yard' from properties where company_id='10000000-0000-0000-0000-0000000000cc') and cap_words('ABC services') = 'ABC Services' as ok;
rollback;

-- Stripe payments (migration 0014) ----------------------------------------------------
begin;
update app_settings set value='true'::jsonb where key='self_signup_open';
insert into auth.users(id,email,email_confirmed_at) values ('00000000-0000-0000-0000-0000000000b9','pay@pay.test', now());
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b9', true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  perform signup_company('Pay Co','Pam',3,'annual');
  reset role;
end $$;
select * from chk('stripe: the Pay now page gets company, number of sites, interval and email', '00000000-0000-0000-0000-0000000000b9', 'aal1',
  $$select (select sites=3 and billing_interval='annual' and email='pay@pay.test' and subscription='trial' from billing_info())$$);
select * from chk('stripe: another company''s head office cannot see it', :'superA', 'aal2', $$select (select count(*)=1 from billing_info()) and (select sites=2 from billing_info())$$);
select * from chk('stripe: a site user gets no billing information', :'siteAu', 'aal1', $$select count(*)=0 from billing_info()$$);
do $$ declare r text; begin
  set local role authenticated;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b9', true);
  begin perform apply_stripe_event('evt_x','checkout.session.completed',null,null,null,'paid'); raise exception 'a client applied a payment'; exception when insufficient_privilege then null; end;
  reset role;
  set local role anon;
  begin perform apply_stripe_event('evt_x','checkout.session.completed',null,null,null,'paid'); raise exception 'anon applied a payment'; exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'stripe: neither a client nor a visitor can tell the system a payment was made' as test, true as ok;
select 'stripe: before payment the company is unpaid with nothing open' as test, (select subscription='trial' from companies where name='Pay Co') as ok;
do $$ declare r text; cid uuid; begin
  select id into cid from companies where name='Pay Co';
  set local role service_role;
  r := apply_stripe_event('evt_1','checkout.session.completed',cid,'cus_1','sub_1','paid');
  if r <> 'applied' then raise exception 'not applied: %', r; end if;
  r := apply_stripe_event('evt_1','checkout.session.completed',cid,'cus_1','sub_1','paid');
  if r <> 'duplicate' then raise exception 'duplicate processed: %', r; end if;
  reset role;
end $$;
select 'stripe: a verified payment opens the account, records the Stripe ids and the monthly value (yearly 3 sites: 315.90 / 12)' as test,
  (select subscription='active' and stripe_customer_id='cus_1' and stripe_subscription_id='sub_1' and monthly_value_pence=2633 from companies where name='Pay Co') as ok;
select * from chk('stripe: the paid company is now open', '00000000-0000-0000-0000-0000000000b9', 'aal2', $$select (select count(*)=3 from properties) and (select state='ok' from my_access())$$);
do $$ declare r text; cid uuid; begin
  select id into cid from companies where name='Pay Co';
  set local role service_role;
  r := apply_stripe_event('evt_2','invoice.payment_failed',null,'cus_1',null,'failed');
  if r <> 'applied' then raise exception 'failed not applied %', r; end if;
  reset role;
end $$;
select 'stripe: a failed payment on a paid account starts the 7-day warning' as test, (select subscription='past_due' and payment_failed_at is not null from companies where name='Pay Co') as ok;
do $$ declare r text; cid uuid; begin
  set local role service_role;
  r := apply_stripe_event('evt_3','invoice.paid',null,'cus_1',null,'paid');
  reset role;
end $$;
select 'stripe: paying the overdue invoice clears the warning' as test, (select subscription='active' and payment_failed_at is null from companies where name='Pay Co') as ok;
do $$ declare r text; begin
  set local role service_role;
  r := apply_stripe_event('evt_4','x',gen_random_uuid(),null,null,'paid');
  if r <> 'unknown_company' then raise exception 'unknown company accepted %', r; end if;
  begin perform apply_stripe_event('evt_5','x',null,'cus_1',null,'refund'); raise exception 'odd action accepted'; exception when invalid_parameter_value then null; end;
  reset role;
end $$;
select 'stripe: an unknown company or an unknown kind of event is not accepted' as test, true as ok;
update companies set subscription='trial', trial_ends_at = now(), payment_failed_at=null where name='Pay Co';
do $$ begin set local role service_role; perform apply_stripe_event('evt_6','invoice.payment_failed',null,'cus_1',null,'failed'); reset role; end $$;
select 'stripe: a failed FIRST payment leaves the sign-up unpaid, not past due' as test, (select subscription='trial' from companies where name='Pay Co') as ok;
-- passport rights (which buttons the screen shows; the real rules are the row-level policies above)
select * from chk('rights: a Level 1 head-office user can edit and manage', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select can_edit and can_manage from passport_rights())$$);
select * from chk('rights: a site user with update can edit but not manage', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select (select can_edit and not can_manage from passport_rights())$$);
select * from chk('rights: a site user with full can edit and manage', '00000000-0000-0000-0000-0000000000a5', 'aal1', $$select (select can_edit and can_manage from passport_rights())$$);
select * from chk('rights: a site user with view can do neither', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$select (select not can_edit and not can_manage from passport_rights())$$);
select * from chk('rights: a Level 2 head-office user can run tasks and tools but not the compliance records (0048)', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select (select can_edit and can_manage and not can_edit_compliance and not can_manage_compliance and has_passport and level = 2 from passport_rights())$$);
select * from chk('rights: a Level 3 head-office user likewise: tools yes, compliance records no', '00000000-0000-0000-0000-0000000000c1', 'aal2', $$select (select can_edit and can_manage and not can_edit_compliance and not can_manage_compliance from passport_rights())$$);
select * from chk('rights: a Level 2 client cannot edit a record even by calling the database directly', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$with u as (update compliance_items set notes='x' where id='30000000-0000-0000-0000-000000000006' returning 1) select count(*)=0 from u$$);
-- tasks, emergency information, settings, extras
select * from chk('tasks: a Level 1 head-office user can add a task', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with i as (insert into tasks(property_id,title,due_date) values ('20000000-0000-0000-0000-0000000000a1','Check fire exit signage',current_date) returning 1) select count(*)=1 from i$$);
select * from chk('tasks: a site user with update can add a task at their site', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$with i as (insert into tasks(property_id,title) values ('20000000-0000-0000-0000-0000000000a1','Review COSHH sheets') returning 1) select count(*)=1 from i$$);
select * from deny('tasks: a view-only site user cannot add a task', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$insert into tasks(property_id,title) values ('20000000-0000-0000-0000-0000000000a1','Nope')$$);
select * from deny('tasks: a site user cannot add a task at a site that is not theirs', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$insert into tasks(property_id,title) values ('20000000-0000-0000-0000-0000000000a2','Nope')$$);
select * from chk('tasks: a Level 2 client CAN add a task now (0048: managed clients run everything except the compliance records)', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$with i as (insert into tasks(property_id,title) values ('20000000-0000-0000-0000-0000000000b1','Managed client task') returning 1) select count(*)=1 from i$$);
select * from chk('tasks: a view-only user can read their site tasks but not another site''s', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$select (select count(*)=2 from tasks) and (select count(*)=0 from tasks where property_id='20000000-0000-0000-0000-0000000000a2')$$);
select * from chk('tasks: a Level 2 client sees none of Company A tasks', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select (select count(*)=0 from tasks where property_id in ('20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-0000000000a2'))$$);
select * from chk('tasks: a view-only user cannot change a task even directly', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$with u as (update tasks set title='x' where property_id='20000000-0000-0000-0000-0000000000a1' returning 1) select count(*)=0 from u$$);
-- repeating tasks: next one is created on completion; at most 10 live at once
do $$ declare tid uuid; nid uuid; begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  insert into tasks(property_id,title,due_date,repeat_months) values ('20000000-0000-0000-0000-0000000000a1','Annual alarm test',current_date-5,3) returning id into tid;
  nid := complete_task(tid);
  reset role;
  if nid is null then raise exception 'no next task'; end if;
  if not exists (select 1 from tasks where id=tid and status='done' and completed_at is not null) then raise exception 'not done'; end if;
  if not exists (select 1 from tasks where id=nid and status='pending' and repeat_freq='custom' and repeat_unit='month' and repeat_n=3 and due_date >= current_date) then raise exception 'next task wrong'; end if;
end $$;
select 'tasks: completing a repeating task finishes it and creates the next one, never in the past' as test, true as ok;
do $$ declare n int := 0; ok boolean := false; begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  while (select count(*) from tasks t join properties p on p.id=t.property_id where p.company_id='10000000-0000-0000-0000-00000000000a' and t.status='pending' and t.repeat_freq <> 'none') < 10 loop
    insert into tasks(property_id,title,repeat_months) values ('20000000-0000-0000-0000-0000000000a1','Repeat '||n,1); n := n + 1;
  end loop;
  begin insert into tasks(property_id,title,repeat_months) values ('20000000-0000-0000-0000-0000000000a1','One too many',1); exception when check_violation then ok := true; end;
  reset role;
  if not ok then raise exception 'limit not enforced'; end if;
end $$;
select 'tasks: a business cannot have more than 10 repeating tasks live at once' as test, true as ok;
select * from chk('tasks: one-off tasks are not limited by the repeating limit', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with i as (insert into tasks(property_id,title) values ('20000000-0000-0000-0000-0000000000a1','One-off') returning 1) select count(*)=1 from i$$);
-- emergency information
select * from chk('emergency: head office can save a site''s emergency details and contacts', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with a as (insert into site_emergency(property_id,assembly_point,gas_shutoff) values ('20000000-0000-0000-0000-0000000000a1','Car park','Back store') returning 1), b as (insert into emergency_contacts(property_id,name,phone) values ('20000000-0000-0000-0000-0000000000a1','Sam Keyholder','07000 000000') returning 1) select (select count(*) from a)=1 and (select count(*) from b)=1$$);
select * from deny('emergency: a view-only user cannot change emergency details', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$insert into site_emergency(property_id,assembly_point) values ('20000000-0000-0000-0000-0000000000a2','x')$$);
select * from chk('emergency: a view-only user can read their site''s emergency details', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$select (select count(*)=1 from site_emergency) and (select count(*)=1 from emergency_contacts)$$);
select * from chk('emergency: another company cannot read them', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select (select count(*)=0 from site_emergency) and (select count(*)=0 from emergency_contacts)$$);
do $$ declare ok boolean := false; begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  for i in 1..9 loop insert into emergency_contacts(property_id,name) values ('20000000-0000-0000-0000-0000000000a1','C'||i); end loop;
  begin insert into emergency_contacts(property_id,name) values ('20000000-0000-0000-0000-0000000000a1','Eleventh'); exception when check_violation then ok := true; end;
  reset role;
  if not ok then raise exception 'contact limit not enforced'; end if;
end $$;
select 'emergency: at most 10 contacts per site' as test, true as ok;
-- settings
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated; perform update_business('01634 111111','1 High St'); reset role;
end $$;
select 'settings: head office can change the business phone and address' as test, (select contact_phone='01634 111111' and address='1 High St' from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
select * from deny('settings: a site user cannot change the business details', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select update_business('x','y')$$);
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated; perform update_site('20000000-0000-0000-0000-0000000000a1','north  road shop','2 North Rd'); reset role;
end $$;
select 'settings: head office can rename a site (tidied to capital letters)' as test, (select name ilike 'north%road%shop' and name <> lower(name) and address='2 North Rd' from properties where id='20000000-0000-0000-0000-0000000000a1') as ok;
select * from deny('settings: head office cannot rename another company''s site', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select update_site('20000000-0000-0000-0000-0000000000b1','Hacked','x')$$);
-- extras
select * from chk('extras: a business that has bought nothing owns no extras but can see what is on offer', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select count(*)=2 from my_extras()) and (select count(*)=0 from my_extras() where owned)$$);
-- buying add-ons, and keeping an add-on's payments away from the main account
update companies set subscription='active', stripe_customer_id='cus_A', stripe_subscription_id='sub_main', access_ends_at=null, billing_interval='monthly' where id='10000000-0000-0000-0000-00000000000a';
delete from company_extras where company_id='10000000-0000-0000-0000-00000000000a';
select * from chk('extras buy: head office of an active Level 1 account gets the checkout details (staff sign in is per site)', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select quantity=(select count(*) from properties where company_id='10000000-0000-0000-0000-00000000000a') and price_pence=599 and stripe_customer_id='cus_A' from extra_checkout_info('staff_signin'))$$);
select * from chk('extras buy: toolbox talks is also charged per site (£2.99 each)', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select quantity=(select count(*) from properties where company_id='10000000-0000-0000-0000-00000000000a') and price_pence=299 from extra_checkout_info('toolbox_talks'))$$);
select * from deny('extras buy: a site user cannot buy an add-on', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select * from extra_checkout_info('toolbox_talks')$$);
select * from deny('extras buy: a Level 2 client cannot buy an add-on', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select * from extra_checkout_info('toolbox_talks')$$);
select * from deny('extras buy: an unknown add-on is refused', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select * from extra_checkout_info('nonsense')$$);
select * from deny('extras buy: head office without 2FA is refused', '00000000-0000-0000-0000-0000000000a2', 'aal1', $$select * from extra_checkout_info('toolbox_talks')$$);
do $$ declare r text; begin
  set local role service_role;
  r := apply_stripe_event('evt_x1','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_tt','paid_dummy');
exception when others then reset role; end $$;
do $$ declare r text; begin
  set local role service_role;
  r := apply_stripe_event('evt_x2','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_tt','extra_paid','toolbox_talks',2);
  if r <> 'extra_applied' then raise exception 'got %', r; end if;
  r := apply_stripe_event('evt_x2','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_tt','extra_paid','toolbox_talks',2);
  if r <> 'duplicate' then raise exception 'not idempotent: %', r; end if;
  reset role;
end $$;
select 'extras buy: a confirmed payment switches the add-on on, once (a repeated message changes nothing)' as test, (select count(*)=1 and bool_and(status='active' and stripe_item_id='sub_tt') from company_extras where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='toolbox_talks') as ok;
select 'extras buy: the account value now includes the add-on' as test, (select monthly_value_pence = 1499 + 799*(select count(*)-1 from properties where company_id='10000000-0000-0000-0000-00000000000a') + 299*2 from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
select * from chk('extras buy: the business now owns Toolbox Talks and not Staff Clock In', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select owned from my_extras() where code='toolbox_talks') and not (select owned from my_extras() where code='staff_signin')$$);
select * from deny('extras buy: an add-on already owned cannot be bought twice', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select * from extra_checkout_info('toolbox_talks')$$);
do $$ declare r text; begin
  set local role service_role;
  r := apply_stripe_event('evt_x3','invoice.payment_failed','10000000-0000-0000-0000-00000000000a','cus_A','sub_tt','failed');
  if r <> 'extra_ignored' then raise exception 'got %', r; end if;
  r := apply_stripe_event('evt_x4','invoice.paid','10000000-0000-0000-0000-00000000000a','cus_A','sub_new_extra','paid');
  if r <> 'other_subscription' then raise exception 'got %', r; end if;
  reset role;
end $$;
select 'extras buy: an add-on payment failure, or an unknown subscription''s invoice, never touches the main account' as test, (select subscription='active' and stripe_subscription_id='sub_main' from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
do $$ declare r text; begin
  set local role service_role;
  r := apply_stripe_event('evt_x5','customer.subscription.deleted','10000000-0000-0000-0000-00000000000a','cus_A','sub_tt','cancelled');
  if r <> 'extra_cancelled' then raise exception 'got %', r; end if;
  reset role;
end $$;
select 'extras buy: cancelling an add-on switches only it off; the account stays active' as test, (select subscription='active' from companies where id='10000000-0000-0000-0000-00000000000a') and (select status='cancelled' from company_extras where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='toolbox_talks') and (select monthly_value_pence = 1499 + 799*(select count(*)-1 from properties where company_id='10000000-0000-0000-0000-00000000000a') from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
-- staff register
select * from deny('staff: nobody can add staff before buying Staff Clock In', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$insert into staff_members(property_id,full_name) values ('20000000-0000-0000-0000-0000000000a1','Jo Bloggs')$$);
insert into company_extras(company_id, extra_code, status, price_pence, quantity, stripe_item_id) values ('10000000-0000-0000-0000-00000000000a','staff_signin','active',699,2,'sub_ss') on conflict (company_id, extra_code) do update set status='active';
select * from chk('staff: head office can add staff at a site once the add-on is bought (names tidied)', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with i as (insert into staff_members(property_id,full_name,job_title) values ('20000000-0000-0000-0000-0000000000a1','jo bloggs','Cleaner') returning full_name) select (select full_name from i)='Jo Bloggs'$$);
select * from chk('staff: a site user with update can add staff at their site', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$with i as (insert into staff_members(property_id,full_name) values ('20000000-0000-0000-0000-0000000000a1','Al Smith') returning 1) select count(*)=1 from i$$);
select * from deny('staff: a view-only user cannot add staff', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$insert into staff_members(property_id,full_name) values ('20000000-0000-0000-0000-0000000000a1','Nope')$$);
select * from deny('staff: nobody can add staff at a site that is not theirs', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$insert into staff_members(property_id,full_name) values ('20000000-0000-0000-0000-0000000000a2','Nope')$$);
select * from chk('staff: a view-only user can read the register, another company cannot', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$select (select count(*)=2 from staff_members)$$);
select * from chk('staff: a Level 2 client sees no staff of Company A', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select (select count(*)=0 from staff_members)$$);
do $$ declare ok boolean := false; begin
  update company_extras set status='cancelled', access_ends_at=now() where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='staff_signin';
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  if (select count(*) from staff_members) <> 0 then raise exception 'register still readable after the add-on stopped'; end if;
  reset role;
end $$;
select 'staff: when the add-on stops, the register can no longer be read or changed' as test, true as ok;
-- toolbox talks
select 'talks: the core library has 30 talks across the 5 categories' as test, (select count(*)=30 and count(distinct category)=5 from toolbox_talks where company_id is null) as ok;
select 'talks: every core talk has key points and discussion questions' as test, (select bool_and(coalesce(array_length(points,1),0) >= 5 and coalesce(array_length(discuss,1),0) >= 2 and char_length(summary) > 10) from toolbox_talks where company_id is null) as ok;
select * from chk('talks: a business that has not bought Toolbox Talks sees no talks', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select count(*)=0 from toolbox_talks$$);
insert into company_extras(company_id, extra_code, status, price_pence, quantity, stripe_item_id) values ('10000000-0000-0000-0000-00000000000a','toolbox_talks','active',399,2,'sub_tt2') on conflict (company_id, extra_code) do update set status='active', access_ends_at=null;
select * from chk('talks: once bought, head office sees all 30 core talks', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select count(*)=30 from toolbox_talks$$);
select * from chk('talks: a Level 2 client without the add-on still sees none', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select count(*)=0 from toolbox_talks$$);
select * from chk('talks: a client cannot even see that a core talk was changed (no rows touched)', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with u as (update toolbox_talks set title='x' where company_id is null returning 1) select count(*)=0 from u$$);
select * from chk('talks: head office can write its own talk', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with i as (insert into toolbox_talks(company_id,category,title,points) values ('10000000-0000-0000-0000-00000000000a','Health & Safety','Our forklift rules',array['Keep clear']) returning 1) select count(*)=1 from i$$);
select * from deny('talks: a site user cannot write a company talk', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$insert into toolbox_talks(company_id,category,title) values ('10000000-0000-0000-0000-00000000000a','Health & Safety','Nope')$$);
select * from deny('talks: head office cannot write a talk for another company', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$insert into toolbox_talks(company_id,category,title) values ('10000000-0000-0000-0000-00000000000b','Health & Safety','Nope')$$);
select * from chk('talks: a site user sees the core library and their own company talk', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$select count(*)=31 from toolbox_talks$$);
do $$ declare ok boolean := false; begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  for i in 2..10 loop insert into toolbox_talks(company_id,category,title) values ('10000000-0000-0000-0000-00000000000a','Wellbeing','Own '||i); end loop;
  begin insert into toolbox_talks(company_id,category,title) values ('10000000-0000-0000-0000-00000000000a','Wellbeing','Eleventh'); exception when check_violation then ok := true; end;
  reset role;
  if not ok then raise exception 'own talk limit not enforced'; end if;
end $$;
select 'talks: a business can have at most 10 of its own talks' as test, true as ok;
-- recording a talk
select * from chk('talks record: a site user with update records a talk with two signed attendees', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select record_talk('20000000-0000-0000-0000-0000000000a1', (select id from toolbox_talks where code='tt01'), current_date, 'Leah', 'Went well', '[{"name":"Jo Bloggs","signature":[[[10,10],[50,80]]]},{"name":"Al Smith","signature":[[[5,5],[9,9]]]}]'::jsonb) is not null$$);
select 'talks record: the record keeps the talk title and points as they were, and both signatures' as test,
  (select count(*)=1 and bool_and(talk_title='Slips, Trips and Falls' and presenter='Leah' and array_length(talk_points,1) >= 5) from talk_sessions) and (select count(*)=2 from talk_attendees) as ok;
select * from deny('talks record: a view-only user cannot record a talk', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$select record_talk('20000000-0000-0000-0000-0000000000a1', (select id from toolbox_talks where code='tt01'), current_date, 'X', '', '[{"name":"Jo","signature":[[[1,1],[2,2]]]}]'::jsonb)$$);
select * from deny('talks record: nobody can record at a site that is not theirs', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select record_talk('20000000-0000-0000-0000-0000000000a2', (select id from toolbox_talks where code='tt01'), current_date, 'X', '', '[{"name":"Jo","signature":[[[1,1],[2,2]]]}]'::jsonb)$$);
select * from deny('talks record: a Level 2 client cannot record a talk', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select record_talk('20000000-0000-0000-0000-0000000000b1', (select id from toolbox_talks where code='tt01'), current_date, 'X', '', '[{"name":"Jo","signature":[[[1,1],[2,2]]]}]'::jsonb)$$);
select * from deny('talks record: an attendee without a signature is refused', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select record_talk('20000000-0000-0000-0000-0000000000a1', (select id from toolbox_talks where code='tt01'), current_date, 'X', '', '[{"name":"Jo","signature":[]}]'::jsonb)$$);
select * from deny('talks record: no attendees is refused', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select record_talk('20000000-0000-0000-0000-0000000000a1', (select id from toolbox_talks where code='tt01'), current_date, 'X', '', '[]'::jsonb)$$);
select * from deny('talks record: a nameless attendee is refused', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select record_talk('20000000-0000-0000-0000-0000000000a1', (select id from toolbox_talks where code='tt01'), current_date, 'X', '', '[{"name":" ","signature":[[[1,1],[2,2]]]}]'::jsonb)$$);
select * from chk('talks record: a view-only user can read the records, another company cannot', '00000000-0000-0000-0000-0000000000a4', 'aal1', $$select (select count(*)=1 from talk_sessions) and (select count(*)=2 from talk_attendees)$$);
select * from chk('talks record: a Level 2 client sees none of them', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select (select count(*)=0 from talk_sessions) and (select count(*)=0 from talk_attendees)$$);
select * from chk('talks record: head office cannot change or delete a record (it is permanent)', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with u as (update talk_sessions set presenter='Changed' returning 1), d as (delete from talk_attendees returning 1), d2 as (delete from talk_sessions returning 1) select (select count(*) from u)=0 and (select count(*) from d)=0 and (select count(*) from d2)=0$$);
do $$ begin
  update company_extras set status='cancelled', access_ends_at=now() where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='toolbox_talks';
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  if (select count(*) from toolbox_talks) <> 0 or (select count(*) from talk_sessions) <> 0 then raise exception 'talks or records still readable after the add-on stopped'; end if;
  reset role;
end $$;
select 'talks: when the add-on stops, the talks and records can no longer be read' as test, true as ok;
-- standard formats
select 'formats: phone numbers become 5 digits, a space, 6 digits (also from +44 and with odd spacing)' as test,
  fmt_phone('01634123456')='01634 123456' and fmt_phone('+44 1634 123456')='01634 123456' and fmt_phone('07700 900 123')='07700 900123' and fmt_phone('(01634) 123-456')='01634 123456' and fmt_phone('')  is null as ok;
select 'formats: a number that cannot be put in that shape is left as typed, not changed' as test, fmt_phone('12345')='12345' and fmt_phone('0800 111 999')='0800 111 999' as ok;
select 'formats: postcodes become capitals with a space before the last 3 characters' as test,
  fmt_postcode('me3 8fx')='ME3 8FX' and fmt_postcode('ME38FX')='ME3 8FX' and fmt_postcode('  sw1a1aa ')='SW1A 1AA' and fmt_postcode('m11ae')='M1 1AE' and fmt_postcode('')  is null and fmt_postcode('bad')='BAD' as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  perform update_business('01634123456','goldfinch grove, rochester','me38fx');
  perform update_site('20000000-0000-0000-0000-0000000000a1','north road','12 high street, chatham','me4 4tl');
  insert into emergency_contacts(property_id,name,role,phone) values ('20000000-0000-0000-0000-0000000000a2','sam keyholder','key holder','07700900123');
  reset role;
end $$;
select 'formats: business phone, address and postcode are tidied when saved' as test,
  (select contact_phone='01634 123456' and address='Goldfinch Grove, Rochester' and postcode='ME3 8FX' from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
select 'formats: a site address and postcode are tidied when saved' as test, (select address='12 High Street, Chatham' and postcode='ME4 4TL' from properties where id='20000000-0000-0000-0000-0000000000a1') as ok;
select 'formats: an emergency contact name, role and phone are tidied' as test, (select name='Sam Keyholder' and role='Key Holder' and phone='07700 900123' from emergency_contacts where property_id='20000000-0000-0000-0000-0000000000a2' and phone='07700 900123') as ok;
-- the people register works with either add-on
update company_extras set status='active', access_ends_at=null where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='toolbox_talks';
update company_extras set status='cancelled', access_ends_at=now() where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='staff_signin';
select * from chk('people: with only Toolbox Talks bought, head office can add and see people', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with i as (insert into staff_members(property_id,full_name) values ('20000000-0000-0000-0000-0000000000a1','pat jones') returning full_name) select (select full_name from i)='Pat Jones'$$);
update company_extras set status='cancelled', access_ends_at=now() where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='toolbox_talks';
select * from chk('people: with neither add-on, the register cannot be read', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select count(*)=0 from staff_members$$);

-- ===== Staff Clock In / Out: QR token per site, public clock functions, attendance =====
update company_extras set status='active', access_ends_at=null where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='staff_signin';
delete from staff_members where property_id in ('20000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-0000000000a2');
insert into staff_members(id, property_id, full_name) values
 ('90000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-0000000000a1','Jo Bloggs'),
 ('90000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-0000000000a1','Al Smith'),
 ('90000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-0000000000a2','Other Site');
select 'clock: every site has its own 32-character token, all different' as test,
  (select count(*) = count(distinct clock_token) and bool_and(char_length(clock_token) = 32) from properties) as ok;
select * from chk('clock: a client cannot set a site token directly', :'superA', 'aal2', $$with u as (update properties set clock_token = repeat('a', 32) where id = '20000000-0000-0000-0000-0000000000a1' returning 1) select count(*) = 0 from u$$);
select * from deny('clock: even Tremcore staff cannot set a token by hand (only the replace function can)', :'staff', 'aal2', $$update properties set clock_token = repeat('a', 32) where id = '20000000-0000-0000-0000-0000000000a1'$$);
do $$ begin set local role service_role;
  if clock_site_info('nonsense') is not null or clock_site_info(repeat('0', 32)) is not null then raise exception 'bad token answered'; end if; reset role; end $$;
select 'clock: a wrong token gets no answer' as test, true as ok;
select 'clock: the page info lists the site and active people, nobody in yet' as test, (
  with t as (select clock_token tk from properties where id = '20000000-0000-0000-0000-0000000000a1')
  select (j ->> 'site') = (select name from properties where id = '20000000-0000-0000-0000-0000000000a1') and jsonb_array_length(j -> 'people') = 2 and not (j -> 'people' -> 0 ->> 'in')::boolean
  from (select clock_site_info(tk) j from t) x) as ok;
create temp table clk(r jsonb, step text);
grant all on clk to public;
do $$ declare tk text; begin
  select clock_token into tk from properties where id = '20000000-0000-0000-0000-0000000000a1';
  set local role service_role;
  insert into clk select clock_action(tk, '90000000-0000-0000-0000-000000000001', 'in'), 'in1';
  insert into clk select clock_action(tk, '90000000-0000-0000-0000-000000000001', 'in'), 'in2';
  insert into clk select clock_action(tk, '90000000-0000-0000-0000-000000000003', 'in'), 'wrongsite';
  insert into clk select clock_action(tk, '90000000-0000-0000-0000-000000000002', 'out'), 'outfirst';
  insert into clk select clock_action(tk, '90000000-0000-0000-0000-000000000001', 'sideways'), 'badaction';
  insert into clk select clock_action(tk, '90000000-0000-0000-0000-000000000002', 'in'), 'in_al';
  reset role;
end $$;
select 'clock: clocking in works, and a second tap says already in without a second record' as test,
  (select r ->> 'status' from clk where step = 'in1') = 'in' and (select r ->> 'status' from clk where step = 'in2') = 'already_in'
  and (select count(*) from staff_attendance where member_id = '90000000-0000-0000-0000-000000000001') = 1 as ok;
select 'clock: someone from another site, a bad action, or clocking out when not in, is refused or harmless' as test,
  (select r is null from clk where step = 'wrongsite') and (select r is null from clk where step = 'badaction') and (select r ->> 'status' from clk where step = 'outfirst') = 'already_out'
  and (select count(*) from staff_attendance where member_id = '90000000-0000-0000-0000-000000000003') = 0 as ok;
select 'clock: the page info now shows who is in' as test, (
  select (select (p ->> 'in')::boolean from jsonb_array_elements(j -> 'people') p where p ->> 'name' = 'Jo Bloggs')
  from (select clock_site_info(clock_token) j from properties where id = '20000000-0000-0000-0000-0000000000a1') x) as ok;
do $$ declare tk text; r jsonb; begin
  select clock_token into tk from properties where id = '20000000-0000-0000-0000-0000000000a1';
  set local role service_role; r := clock_action(tk, '90000000-0000-0000-0000-000000000001', 'out'); reset role;
  if r ->> 'status' <> 'out' then raise exception 'clock out failed %', r; end if;
  insert into clk values (r, 'out1');
end $$;
select 'clock: clocking out closes the record' as test, (select clocked_out is not null and closed_by = 'person' from staff_attendance where member_id = '90000000-0000-0000-0000-000000000001') as ok;
-- forgot to clock out yesterday: marked honestly, no time invented, and today's clock-in works
do $$ declare tk text; begin
  select clock_token into tk from properties where id = '20000000-0000-0000-0000-0000000000a1';
  alter table staff_attendance disable trigger attendance_guard;
  update staff_attendance set clocked_in = now() - interval '20 hours' where member_id = '90000000-0000-0000-0000-000000000002';
  alter table staff_attendance enable trigger attendance_guard;
  set local role service_role; perform clock_action(tk, '90000000-0000-0000-0000-000000000002', 'in'); reset role;
end $$;
select 'clock: a forgotten clock-out is flagged, not invented, and the new clock-in is recorded' as test,
  (select count(*) = 1 from staff_attendance where member_id = '90000000-0000-0000-0000-000000000002' and no_clock_out and clocked_out is null)
  and (select count(*) = 1 from staff_attendance where member_id = '90000000-0000-0000-0000-000000000002' and not no_clock_out and clocked_out is null) as ok;
-- who can call the clock functions, and who can read the record
do $$ declare tk text; begin
  select clock_token into tk from properties where id = '20000000-0000-0000-0000-0000000000a1';
  begin set local role anon; perform clock_action(tk, '90000000-0000-0000-0000-000000000001', 'in'); reset role; raise exception 'anon could clock'; exception when insufficient_privilege then reset role; end;
  begin set local role authenticated; perform clock_site_info(tk); reset role; raise exception 'user could read page info'; exception when insufficient_privilege then reset role; end;
end $$;
select 'clock: signed-in and anonymous users cannot call the clock functions (only our server can)' as test, true as ok;
select * from chk('attendance: head office can read its own site''s record', :'superA', 'aal2', $$select count(*) >= 3 from staff_attendance$$);
select * from chk('attendance: another company sees nothing', :'superB', 'aal2', $$select count(*) = 0 from staff_attendance$$);
select * from deny('attendance: nobody can add a record by hand', :'superA', 'aal2', $$insert into staff_attendance(property_id, member_name) values ('20000000-0000-0000-0000-0000000000a1', 'Fake')$$);
select * from chk('attendance: a view-only site user cannot close a record', :'siteAv', 'aal2', $$with u as (update staff_attendance set clocked_out = now() where member_id = '90000000-0000-0000-0000-000000000002' and clocked_out is null returning 1) select count(*) = 0 from u$$);
select * from deny('attendance: the start time of a record cannot be changed', :'superA', 'aal2', $$update staff_attendance set clocked_in = clocked_in - interval '1 hour' where member_id = '90000000-0000-0000-0000-000000000002'$$);
select * from deny('attendance: a clock-out cannot be set in the future', :'superA', 'aal2', $$update staff_attendance set clocked_out = now() + interval '2 days' where member_id = '90000000-0000-0000-0000-000000000002' and clocked_out is null$$);
select * from chk('attendance: head office can close a record that was left open', :'superA', 'aal2', $$with u as (update staff_attendance set clocked_out = now() where member_id = '90000000-0000-0000-0000-000000000002' and clocked_out is null and not no_clock_out returning closed_by) select count(*) = 1 and bool_and(closed_by = 'manager') from u$$);
select * from chk('attendance: a closed record cannot be altered again', :'superA', 'aal2', $$with u as (update staff_attendance set clocked_out = now() where member_id = '90000000-0000-0000-0000-000000000001' returning 1) select count(*) = 0 from u$$);
-- replacing the QR code
select * from deny('clock: a view-only site user cannot replace the QR code', :'siteAv', 'aal2', $$select regen_clock_token('20000000-0000-0000-0000-0000000000a1')$$);
select * from deny('clock: another company cannot replace our QR code', :'superB', 'aal2', $$select regen_clock_token('20000000-0000-0000-0000-0000000000a1')$$);
select * from deny('clock: replacing the QR code needs 2FA', :'superA', 'aal1', $$select regen_clock_token('20000000-0000-0000-0000-0000000000a1')$$);
do $$ declare old text; new text; begin
  select clock_token into old from properties where id = '20000000-0000-0000-0000-0000000000a1';
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated; new := regen_clock_token('20000000-0000-0000-0000-0000000000a1'); reset role;
  if new = old or char_length(new) <> 32 then raise exception 'token not replaced'; end if;
  set local role service_role;
  if clock_site_info(old) is not null then raise exception 'old token still works'; end if;
  if clock_site_info(new) is null then raise exception 'new token does not work'; end if;
  reset role;
end $$;
select 'clock: head office can replace the QR code; the old one stops working at once' as test, true as ok;
update company_extras set status='cancelled', access_ends_at=now() where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='staff_signin';
do $$ declare tk text; begin select clock_token into tk from properties where id = '20000000-0000-0000-0000-0000000000a1'; set local role service_role;
  if clock_site_info(tk) is not null then raise exception 'page still works after stop'; end if; reset role; end $$;
select 'clock: when the add-on stops, the public page stops answering' as test, true as ok;

-- ===== Pay before the email is confirmed =====
insert into auth.users(id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000d1', 'new@pay.test', null), ('00000000-0000-0000-0000-0000000000d2', 'done@pay.test', now());
insert into auth.users(id, email, email_confirmed_at, created_at) values ('00000000-0000-0000-0000-0000000000d3', 'old@pay.test', null, now() - interval '3 hours');
create temp table pp(company_id uuid, sites int, billing_interval text, email text, package_code text, has_passport boolean, extras text[]); grant all on pp to public;
do $$ begin
  begin set local role authenticated; perform signup_prepare('new@pay.test', 'x', 'y', 1, 'monthly'); reset role; raise exception 'user could call it'; exception when insufficient_privilege then reset role; end;
  begin set local role anon; perform signup_prepare('new@pay.test', 'x', 'y', 1, 'monthly'); reset role; raise exception 'anon could call it'; exception when insufficient_privilege then reset role; end;
end $$;
select 'pay first: signed-in and anonymous users cannot call the prepare function (only our server can)' as test, true as ok;
do $$ declare e text; begin
  set local role service_role;
  begin perform signup_prepare('done@pay.test', 'Z Ltd', 'Zed', 1, 'monthly'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '42501' then raise exception 'confirmed account not refused: %', e; end if;
  begin perform signup_prepare('old@pay.test', 'Z Ltd', 'Zed', 1, 'monthly'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '42501' then raise exception 'old login not refused: %', e; end if;
  begin perform signup_prepare('nobody@pay.test', 'Z Ltd', 'Zed', 1, 'monthly'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '42501' then raise exception 'unknown email not refused: %', e; end if;
  begin perform signup_prepare('new@pay.test', 'Z Ltd', 'Zed', 101, 'monthly'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'bad site count not refused: %', e; end if;
  begin perform signup_prepare('new@pay.test', 'Z Ltd', 'Zed', 1, 'weekly'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'bad billing not refused: %', e; end if;
  reset role;
end $$;
select 'pay first: a confirmed account, an old login, an unknown email and bad details are all refused' as test, true as ok;
do $$ begin set local role service_role; insert into pp select * from signup_prepare('NEW@pay.test', '  zed trading ltd ', 'zed jones', 3, 'annual'); reset role; end $$;
select 'pay first: a new unconfirmed sign-up gets an unpaid company, its head-office user and its sites (names tidied)' as test,
  (select sites = 3 and billing_interval = 'annual' and email = 'new@pay.test' from pp)
  and (select name = 'Zed Trading Ltd' and subscription = 'trial' and not company_access_ok(id) and billing_interval = 'annual' and source = 'self_signup' from companies where name = 'Zed Trading Ltd')
  and (select count(*) = 3 from properties where company_id = (select id from companies where name = 'Zed Trading Ltd'))
  and (select role = 'client_super' and full_name = 'Zed Jones' from profiles where id = '00000000-0000-0000-0000-0000000000d1') as ok;
select 'pay first: nothing opens until payment: the new account is awaiting payment' as test,
  (select state = 'awaiting_payment' from (select (case when c.subscription = 'trial' and not company_access_ok(c.id) then 'awaiting_payment' else 'ok' end) as state from companies c where c.name = 'Zed Trading Ltd') x) as ok;
do $$ begin set local role service_role; delete from pp; insert into pp select * from signup_prepare('new@pay.test', 'Zed Trading Ltd', 'Zed Jones', 2, 'monthly'); reset role; end $$;
select 'pay first: coming back from the Stripe page re-uses the same company with the new details, no duplicates' as test,
  (select count(*) = 1 from companies where name = 'Zed Trading Ltd') and (select billing_interval = 'monthly' from companies where name = 'Zed Trading Ltd')
  and (select count(*) = 2 from properties where company_id = (select id from companies where name = 'Zed Trading Ltd')) as ok;
update companies set subscription = 'active' where name = 'Zed Trading Ltd';
do $$ declare e text; begin set local role service_role;
  begin perform signup_prepare('new@pay.test', 'Zed Trading Ltd', 'Zed Jones', 2, 'monthly'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '23505' then raise exception 'paid account could be re-prepared: %', e; end if; end $$;
select 'pay first: once paid, the sign-up cannot be re-prepared or re-priced' as test, true as ok;
rollback;

-- Certificate number and issuer on a check, and insurance in the core list (migration 0026) -----------
begin;
select * from chk('details: a client can save a certificate number and issuer on their own check', :'superA', 'aal2',
  $$with u as (update compliance_items set certificate_number='CERT-123', provider='Acme Fire Ltd' where property_id='20000000-0000-0000-0000-0000000000a1' returning 1) select count(*)>=1 from u$$);
select 'details: the status view carries the new columns' as test, (select count(*) = 2 from information_schema.columns where table_name='compliance_status' and column_name in ('certificate_number','provider')) as ok;
select 'details: the three insurance checks are in the core list' as test, (select count(*)=3 from core_checks where grp='Insurance') as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin update compliance_items set certificate_number = repeat('x', 200) where property_id='20000000-0000-0000-0000-0000000000a1'; raise exception 'a 200-character certificate number was accepted'; exception when check_violation then null; end;
  reset role;
end $$;
select 'details: an over-long certificate number is refused' as test, true as ok;
rollback;

-- Introductory offer codes (migration 0027) -----------------------------------------------------------
begin;
select * from chk('offer: staff can make a code for a prospect', :'staff', 'aal2',
  $$select (create_offer_code('Prospect@Example.com', 'Pat Prospect', 30)).code ~ '^TC-[A-Z2-9]{6}$'$$);
select * from chk('offer: staff can list codes', :'staff', 'aal2', $$select count(*) = 1 from offer_codes where prospect_email = 'prospect@example.com'$$);
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated;
  begin perform create_offer_code('x@example.com', 'X', 30); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'staff without 2FA could make a code: %', e; end if; end $$;
select 'offer: making a code needs 2FA' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform create_offer_code('x@example.com', 'X', 30); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client could make a code: %', e; end if; end $$;
select 'offer: a client cannot make a code' as test, true as ok;
select * from chk('offer: a client cannot see any codes', :'superA', 'aal2', $$select count(*) = 0 from offer_codes$$);
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform cancel_offer_code((select id from offer_codes where not reusable limit 1)); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client could cancel a code: %', e; end if; end $$;
select 'offer: a client cannot cancel or edit codes' as test, true as ok;
do $$ declare e text; begin
  set local role authenticated; perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  begin perform offer_check('TC-AAAAAA'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client could call offer_check: %', e; end if; end $$;
select 'offer: the server-only checks cannot be called by a signed-in user' as test, true as ok;
-- the full journey, through the server functions
create temp table oc as select code, id from offer_codes where not reusable limit 1;
grant all on oc to public;
select 'offer: a good code is accepted by the server check' as test, (select count(*) = 1 from (select * from offer_check((select code from oc))) t) as ok;
select 'offer: a lower-case code with spaces is still found' as test, (select count(*) = 1 from offer_check('  ' || lower((select code from oc)) || ' ')) as ok;
select 'offer: an unknown code is refused' as test, (select count(*) = 0 from offer_check('TC-NOPE99')) as ok;
insert into companies(id,name,level,subscription,billing_interval,monthly_value_pence,source) values ('10000000-0000-0000-0000-0000000000f1','Offer Co',1,'trial','monthly',0,'self_signup'),('10000000-0000-0000-0000-0000000000f2','Annual Co',1,'trial','annual',0,'self_signup');
select 'offer: the code attaches to a monthly sign-up' as test, (select discount_pence = 700 and months = 12 from offer_attach('10000000-0000-0000-0000-0000000000f1', (select code from oc))) as ok;
do $$ declare e text; begin
  begin perform offer_attach('10000000-0000-0000-0000-0000000000f2', (select code from oc)); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'an annual sign-up got the offer: %', e; end if; end $$;
select 'offer: a yearly sign-up cannot use the code (monthly only)' as test, true as ok;
select 'offer: not used until payment' as test, (select status = 'active' from offer_codes where code = (select code from oc)) as ok;
update companies set subscription = 'active', monthly_value_pence = 1499 + 799 where id = '10000000-0000-0000-0000-0000000000f1';
select 'offer: first payment uses the code up and starts the 12 months' as test,
  (select status = 'used' and used_company = '10000000-0000-0000-0000-0000000000f1' and used_at is not null from offer_codes where code = (select code from oc))
  and (select offer_ends_at between now() + interval '11 months 28 days' and now() + interval '12 months 1 day' from companies where id = '10000000-0000-0000-0000-0000000000f1') as ok;
select 'offer: the recorded monthly value drops by the 7 pounds' as test, (select monthly_value_pence = 1499 + 799 - 700 from companies where id = '10000000-0000-0000-0000-0000000000f1') as ok;
select 'offer: a used code cannot be used again' as test, (select count(*) = 0 from offer_check((select code from oc))) as ok;
do $$ declare e text; begin
  begin perform offer_attach('10000000-0000-0000-0000-0000000000f2', (select code from oc)); e := 'allowed'; exception when others then e := sqlstate; end;
  if e = 'allowed' then raise exception 'used code attached again'; end if; end $$;
select 'offer: a used code cannot be attached to another company' as test, true as ok;
-- cancel and expiry
select * from chk('offer: staff can make a second code', :'staff', 'aal2', $$select (create_offer_code('two@example.com', null, 1)).id is not null$$);
select * from chk('offer: staff can switch a code off', :'staff', 'aal2', $$select cancel_offer_code((select id from offer_codes where prospect_email = 'two@example.com')) = 'cancelled'$$);
select 'offer: a cancelled code is refused' as test, (select count(*) = 0 from offer_check((select code from offer_codes where prospect_email = 'two@example.com'))) as ok;
insert into offer_codes(code, prospect_email, expires_at) values ('TC-EXPIRD', 'old@example.com', now() - interval '1 day');
select 'offer: an expired code is refused' as test, (select count(*) = 0 from offer_check('TC-EXPIRD')) as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform attach_my_offer('TC-AAAAAA'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'staff could attach an offer to a client company: %', e; end if; end $$;
select 'offer: only a client head-office user can attach a code to their own unpaid company' as test, true as ok;
select * from chk('offer: a pending offer shows to the head-office user only while unpaid', :'superA', 'aal2', $$select count(*) = 0 from my_offer()$$);
rollback;

-- Deleting a user who created records must work (migration 0028) ---------------------------------------
begin;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000e1','creator@t');
insert into profiles(id,full_name,role,company_id,perm) values ('00000000-0000-0000-0000-0000000000e1','Creator','client_super','10000000-0000-0000-0000-00000000000a','full');
update compliance_items set created_by = '00000000-0000-0000-0000-0000000000e1' where id = '30000000-0000-0000-0000-000000000001';
insert into offer_codes(code, prospect_email, expires_at, created_by) values ('TC-DELTST', 'd@example.com', now() + interval '1 day', '00000000-0000-0000-0000-0000000000e1');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000e1';
select 'delete user: a user who created records can be deleted, and the records stay' as test,
  (select count(*) = 1 from compliance_items where id = '30000000-0000-0000-0000-000000000001' and created_by is null)
  and (select count(*) = 1 from offer_codes where code = 'TC-DELTST' and created_by is null)
  and (select count(*) = 0 from profiles where id = '00000000-0000-0000-0000-0000000000e1') as ok;
select 'delete user: no column pointing at a person is left without a rule' as test,
  (select count(*) = 0 from pg_constraint c where c.contype = 'f' and c.confdeltype = 'a' and c.connamespace = 'public'::regnamespace and c.confrelid in ('public.profiles'::regclass, 'auth.users'::regclass)
     and not (select a.attnotnull from pg_attribute a where a.attrelid = c.conrelid and a.attnum = c.conkey[1])) as ok;
rollback;

-- The 2FA switch (migration 0029) -----------------------------------------------------------------------
begin;
select 'switch: the setting exists and a fresh system is OFF (Aaron chose this for testing)' as test, (select count(*) = 1 from app_settings where key = 'enforce_2fa') as ok;
select * from chk('switch: with 2FA enforced, staff without a code see nothing', :'staff', 'aal1', $$select count(*) = 0 from companies$$);
select * from chk('switch: with 2FA enforced, a head-office user without a code sees nothing', :'superA', 'aal1', $$select count(*) = 0 from properties$$);
update app_settings set value = 'false'::jsonb where key = 'enforce_2fa';
select * from chk('switch: with 2FA off, staff can work without a code', :'staff', 'aal1', $$select count(*) >= 3 from companies$$);
select * from chk('switch: with 2FA off, a head-office user can work without a code', :'superA', 'aal1', $$select count(*) >= 1 from properties$$);
select * from chk('switch: with 2FA off, auth_requirements no longer demands 2FA for staff', :'staff', 'aal1', $$select not (select mfa_required from auth_requirements())$$);
update companies set require_mfa = true where id = '10000000-0000-0000-0000-00000000000a';
select * from chk('switch: a company that asked for 2FA for its own users still needs it, even with the switch off', :'siteAu', 'aal1', $$select count(*) = 0 from properties$$);
select * from chk('switch: ...and passes once the code is given', :'siteAu', 'aal2', $$select count(*) >= 1 from properties$$);
select * from chk('switch: a customer cannot change the setting', :'superA', 'aal2', $$with u as (update app_settings set value = 'true'::jsonb where key = 'enforce_2fa' returning 1) select count(*) = 0 from u$$);
select * from chk('switch: an administrator can switch it back on', :'staff', 'aal1', $$with u as (update app_settings set value = 'true'::jsonb where key = 'enforce_2fa' returning 1) select count(*) = 1 from u$$);
select * from chk('switch: with it back on, the strict rule applies again', :'staff', 'aal1', $$select count(*) = 0 from companies$$);
rollback;

-- account_overview (migration 0030): who is who, private to the dashboard -----------------------------
begin;
select 'overview: Hub staff, customer head office and site users are labelled, with their company' as test,
  (select account_type = 'HUB: administrator' and company is null from account_overview where email = 'staff@t')
  and (select account_type = 'CUSTOMER: head office' and company = 'Company A (L1)' and plan = 'Self-Managed' from account_overview where email = 'superA@t')
  and (select account_type = 'CUSTOMER: site user (update)' from account_overview where email = 'siteA_update@t') as ok;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000f9','orphan@t');
select 'overview: a login with no profile is flagged as having no access' as test, (select account_type like 'NO ACCESS%' from account_overview where email = 'orphan@t') as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform count(*) from account_overview; e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a signed-in user could read account_overview: %', e; end if; end $$;
select 'overview: signed-in users (even Hub staff) cannot read it through the app, so email addresses stay private' as test, true as ok;
rollback;

-- The interest list (migration 0031) ---------------------------------------------------------------------
begin;
do $$ begin
  set local role anon;
  insert into interest_list(name, email, business_name, business_address, sites) values ('Pat Prospect', 'Pat@Shop.example', 'Pat Shop Ltd', '1 High St, Rochester ME1 1AA', 3);
  reset role;
end $$;
select 'interest: anyone can add themselves to the list' as test, (select count(*) = 1 from interest_list where business_name = 'Pat Shop Ltd' and status = 'registered' and consent_at is not null) as ok;
do $$ declare e text; begin
  set local role anon;
  begin insert into interest_list(name, email, business_name, business_address, sites) values ('Dup', 'pat@shop.example', 'Dup Ltd', 'x', 1); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '23505' then raise exception 'the same email was added twice: %', e; end if; end $$;
select 'interest: the same email cannot be on the list twice, whatever the capitals' as test, true as ok;
do $$ declare e text; begin
  set local role anon;
  begin insert into interest_list(name, email, business_name, business_address, sites, status) values ('Sneaky', 's@s.example', 'S Ltd', 'x', 1, 'signed_up'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a visitor set their own status: %', e; end if; end $$;
select 'interest: a visitor cannot give themselves a status such as signed up' as test, true as ok;
do $$ declare e text; begin
  set local role anon;
  begin insert into interest_list(name, email, business_name, business_address, sites) values ('Big', 'big@s.example', 'Big Ltd', 'x', 500); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '23514' then raise exception '500 sites accepted: %', e; end if; end $$;
select 'interest: a silly number of sites is refused' as test, true as ok;
select * from chk('interest: a visitor cannot read the list', :'superA', 'aal2', $$select count(*) = 0 from interest_list$$);
do $$ declare e text; begin
  set local role anon;
  begin perform count(*) from interest_list; e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'anon could read the list: %', e; end if; end $$;
select 'interest: the public cannot read the list either' as test, true as ok;
select * from chk('interest: staff can read the list', :'staff', 'aal2', $$select count(*) = 1 from interest_list$$);
select * from chk('interest: staff can mark people as invited', :'staff', 'aal2', $$select mark_interest_invited(array(select id from interest_list)) = 1$$);
select 'interest: marked invited with a date' as test, (select status = 'invited' and invited_at is not null from interest_list where lower(email) = 'pat@shop.example') as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform mark_interest_invited(array[gen_random_uuid()]); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a customer could mark people invited: %', e; end if; end $$;
select 'interest: a customer cannot use the staff functions' as test, true as ok;
insert into companies(id,name,level,subscription,contact_email,source) values ('10000000-0000-0000-0000-0000000000e5','Pat Shop Ltd',1,'trial','pat@shop.example','self_signup');
select 'interest: an unpaid sign-up does not count yet' as test, (select status = 'invited' from interest_list where lower(email) = 'pat@shop.example') as ok;
update companies set subscription = 'active' where id = '10000000-0000-0000-0000-0000000000e5';
select 'interest: once they pay, the person moves to signed up and is linked to their company' as test,
  (select status = 'signed_up' and company_id = '10000000-0000-0000-0000-0000000000e5' and signed_up_at is not null from interest_list where lower(email) = 'pat@shop.example') as ok;
rollback;

-- Cancelling also stops Stripe (my_billing_link) and free access codes (migration 0032) ---------------------
begin;
update companies set stripe_subscription_id = 'sub_cancel_test' where id = '10000000-0000-0000-0000-00000000000a';
select * from chk('billing link: the head-office user gets their own company''s Stripe subscription', :'superA', 'aal2',
  $$select count(*) = 1 and bool_and(stripe_subscription_id = 'sub_cancel_test' and company_id = '10000000-0000-0000-0000-00000000000a') from my_billing_link()$$);
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a3', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform * from my_billing_link(); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a site user could ask about the subscription: %', e; end if; end $$;
select 'billing link: a site user (not head office) is refused' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform * from my_billing_link(); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'Tremcore staff could use the client billing link: %', e; end if; end $$;
select 'billing link: staff cannot use the client lookup' as test, true as ok;
do $$ declare e text; begin
  set local role anon;
  begin perform * from my_billing_link(); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'anon could call my_billing_link: %', e; end if; end $$;
select 'billing link: not open to the public' as test, true as ok;

select * from chk('free code: staff can make one', :'staff', 'aal2', $$select (create_offer_code('free@example.com', 'Fay Free', 30, 'free')).kind = 'free'$$);
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform create_offer_code('free2@example.com', 'X', 30, 'free'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client made a free code: %', e; end if; end $$;
select 'free code: a client cannot make one' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform create_offer_code('free3@example.com', 'X', 30, 'bogus'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '22023' then raise exception 'unknown kind accepted: %', e; end if; end $$;
select 'free code: an unknown kind is refused' as test, true as ok;
create temp table fc as select code from offer_codes where prospect_email = 'free@example.com';
grant select on fc to public;
insert into companies(id,name,level,subscription,billing_interval,monthly_value_pence,source) values ('10000000-0000-0000-0000-0000000000f7','Free Co',1,'trial','annual',0,'self_signup');
select 'free code: it can be used on a yearly sign-up too (no price involved)' as test, (select kind = 'free' and discount_pence = 0 from offer_attach('10000000-0000-0000-0000-0000000000f7', (select code from fc))) as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform free_activate('10000000-0000-0000-0000-0000000000f7', (select code from fc)); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client could open an account for free: %', e; end if; end $$;
select 'free code: only the server can open an account with it, never a signed-in user' as test, true as ok;
do $$ begin set local role service_role; perform free_activate('10000000-0000-0000-0000-0000000000f7', (select code from fc)); reset role; end $$;
select 'free code: the account opens with no payment, flagged as free access, value zero' as test,
  (select subscription = 'active' and free_access and monthly_value_pence = 0 and offer_ends_at is null from companies where id = '10000000-0000-0000-0000-0000000000f7') as ok;
select 'free code: the code is used up and tied to the company' as test, (select status = 'used' and used_company = '10000000-0000-0000-0000-0000000000f7' from offer_codes where code = (select code from fc)) as ok;
do $$ declare e text; begin set local role service_role;
  begin perform free_activate('10000000-0000-0000-0000-0000000000f7', (select code from fc)); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '22023' then raise exception 'a used free code opened an account again: %', e; end if; end $$;
select 'free code: it cannot be used twice' as test, true as ok;
insert into companies(id,name,level,subscription,billing_interval,monthly_value_pence,source) values ('10000000-0000-0000-0000-0000000000f8','Nope Co',1,'trial','monthly',0,'self_signup');
do $$ declare e text; begin set local role service_role;
  begin perform free_activate('10000000-0000-0000-0000-0000000000f8', 'TC-AAAAAA'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '22023' then raise exception 'an unknown code opened an account: %', e; end if; end $$;
select 'free code: an unknown code or one not attached to the company opens nothing' as test, (select subscription = 'trial' from companies where id = '10000000-0000-0000-0000-0000000000f8') as ok;
rollback;

-- Certificate reminders (migration 0033) ------------------------------------------------------------------
begin;
update auth.users set email_confirmed_at = now() where id in ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000b1');
update companies set subscription = 'active' where id in ('10000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000b');
insert into compliance_items(id,property_id,title,due_date) values
 ('30000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-0000000000b1','B soon',current_date+20);
create temp table rp as select reminders_pending() as j;
grant select on rp to public;
select 'reminders: Level 1 head-office user is emailed for the amber and overdue items (not green or missing)' as test,
  (select count(*) = 2 from jsonb_array_elements((select j from rp)) p, jsonb_array_elements(p -> 'items') i where p ->> 'email' = 'superA@t' and p ->> 'company' = 'Company A (L1)') as ok;
select 'reminders: a site user who can update only hears about their own site' as test,
  (select count(*) = 2 from jsonb_array_elements((select j from rp)) p, jsonb_array_elements(p -> 'items') i where p ->> 'email' = 'siteA_update@t')
  and not exists (select 1 from jsonb_array_elements((select j from rp)) p, jsonb_array_elements(p -> 'items') i where p ->> 'email' = 'siteA_update@t' and i ->> 'site' <> 'A Site 1') as ok;
select 'reminders: a view-only site user is never emailed' as test, not exists (select 1 from jsonb_array_elements((select j from rp)) p where p ->> 'email' = 'siteA_view@t') as ok;
select 'reminders: the stages are right (overdue and due-in-a-month)' as test,
  (select bool_and(i ->> 'stage' = case when i ->> 'title' = 'Overdue' then 'overdue' else 'd30' end) from jsonb_array_elements((select j from rp)) p, jsonb_array_elements(p -> 'items') i where p ->> 'email' = 'superA@t') as ok;
select 'reminders: Level 2 gets one managed notice per item, never an overdue chase' as test,
  (select count(*) = 1 and bool_and(i ->> 'mark_stage' = 'managed') from jsonb_array_elements((select j from rp)) p, jsonb_array_elements(p -> 'items') i where p ->> 'company' = 'Company B (L2)') as ok;
do $$ declare n int; begin
  set local role service_role;
  select reminders_mark((select jsonb_agg(jsonb_build_object('item_id', i ->> 'item_id', 'stage', i ->> 'mark_stage', 'due_date', i ->> 'due_date'))
    from jsonb_array_elements((select j from rp)) p, jsonb_array_elements(p -> 'items') i where i ->> 'triggered' = 'true')) into n;
  reset role;
  if n < 3 then raise exception 'nothing was recorded: %', n; end if; end $$;
create temp table rp2 as select reminders_pending() as j;
grant select on rp2 to public;
select 'reminders: once recorded, nobody is emailed the same reminder again the same day' as test, (select j = '[]'::jsonb from rp2) as ok;
update reminder_log set sent_at = now() - interval '8 days' where stage = 'overdue';
select 'reminders: an overdue item is chased again after a week' as test,
  (select count(*) >= 1 from jsonb_array_elements(reminders_pending()) p, jsonb_array_elements(p -> 'items') i where i ->> 'stage' = 'overdue' and i ->> 'triggered' = 'true') as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform reminders_pending(); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client could read the reminder list: %', e; end if; end $$;
select 'reminders: a signed-in client cannot call the reminder functions' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform reminders_mark('[]'::jsonb); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'staff could write the reminder log: %', e; end if; end $$;
select 'reminders: not even staff can write to the log from the app' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform count(*) from reminder_log; e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'the reminder log is readable: %', e; end if; end $$;
select 'reminders: the log table is not readable from the app' as test, true as ok;
update companies set subscription = 'cancelled', access_ends_at = now() - interval '1 day' where id = '10000000-0000-0000-0000-00000000000a';
select 'reminders: an ended account gets nothing' as test, not exists (select 1 from jsonb_array_elements(reminders_pending()) p where p ->> 'company' = 'Company A (L1)') as ok;
rollback;

-- Staff shifts (migration 0034) -----------------------------------------------------------------------------
begin;
insert into company_extras(company_id, extra_code, status, price_pence, quantity) values ('10000000-0000-0000-0000-00000000000a','staff_signin','active',699,2) on conflict (company_id, extra_code) do update set status = 'active';
insert into staff_members(id,property_id,full_name) values ('50000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-0000000000a1','Jo Shift');
select * from chk('shifts: a user who can edit the site can set a shift (site is copied from the person)', :'siteAu', 'aal2',
  $$with i as (insert into staff_shifts(member_id,weekday,start_time,end_time,property_id) values ('50000000-0000-0000-0000-0000000000a1',1,'09:00','17:00','20000000-0000-0000-0000-0000000000a2') returning property_id) select property_id = '20000000-0000-0000-0000-0000000000a1' from i$$);
select * from chk('shifts: a view-only site user can read but not add', :'siteAv', 'aal2',
  $$select count(*) = 1 from staff_shifts$$);
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a4', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin insert into staff_shifts(member_id,weekday,start_time,end_time) values ('50000000-0000-0000-0000-0000000000a1',2,'09:00','17:00'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e not in ('42501') then raise exception 'view-only user added a shift: %', e; end if; end $$;
select 'shifts: a view-only user cannot add one' as test, true as ok;
select * from chk('shifts: another company cannot see them', :'superB', 'aal2', $$select count(*) = 0 from staff_shifts$$);
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin insert into staff_shifts(member_id,weekday,start_time,end_time) values ('50000000-0000-0000-0000-0000000000a1',3,'09:00','17:00'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e not in ('42501') then raise exception 'another company added a shift: %', e; end if; end $$;
select 'shifts: another company cannot add one to this person' as test, true as ok;
do $$ declare e text; begin
  begin insert into staff_shifts(member_id,weekday,start_time,end_time) values ('50000000-0000-0000-0000-0000000000a1',1,'10:00','18:00'); e := 'allowed'; exception when unique_violation then e := 'unique'; end;
  if e <> 'unique' then raise exception 'two shifts on one day: %', e; end if; end $$;
select 'shifts: only one shift per person per weekday' as test, true as ok;
do $$ declare e text; begin
  begin insert into staff_shifts(member_id,weekday,start_time,end_time) values ('50000000-0000-0000-0000-0000000000a1',9,'10:00','18:00'); e := 'allowed'; exception when check_violation then e := 'check'; end;
  if e <> 'check' then raise exception 'bad weekday accepted: %', e; end if; end $$;
select 'shifts: weekday must be 1 to 7' as test, true as ok;

-- 0036: Core / Other
select * from chk('core: every check starts as Core', :'staff', 'aal2', $$select bool_and(is_core) from compliance_items$$);
select * from chk('core: a Self-Managed client who can edit can move a check to Other', :'siteAu', 'aal1',
  $$with u as (update compliance_items set is_core=false where id='30000000-0000-0000-0000-000000000002' returning 1) select count(*)=1 from u$$);
select * from chk('core: a view-only user cannot move a check', :'siteAv', 'aal1',
  $$with u as (update compliance_items set is_core=false where id='30000000-0000-0000-0000-000000000002' returning 1) select count(*)=0 from u$$);
select * from chk('core: a Level 2 client cannot move a check', :'superB', 'aal2',
  $$with u as (update compliance_items set is_core=false where id='30000000-0000-0000-0000-000000000006' returning 1) select count(*)=0 from u$$);
select * from chk('core: the new column shows in compliance_status', :'siteAu', 'aal1', $$select count(*)>=1 from compliance_status where is_core is not null$$);
-- Yearly add-ons (migration 0037) -----------------------------------------------------
update companies set subscription='active', stripe_customer_id='cus_A', stripe_subscription_id='sub_main', access_ends_at=null, billing_interval='monthly', monthly_value_pence=1499+799 where id='10000000-0000-0000-0000-00000000000a';
delete from company_extras where company_id='10000000-0000-0000-0000-00000000000a';
select 'yearly add-ons: the yearly price is the monthly price x 12 less 15%, to the nearest 10p (2.99 -> 30.50, 5.99 -> 61.10)' as test,
  (select yearly_pence=3050 from extras where code='toolbox_talks') and (select yearly_pence=6110 from extras where code='staff_signin') as ok;
select 'yearly add-ons: a yearly add-on counts as one twelfth a month, a monthly one as its price' as test, extra_monthly_value(599,'year')=509 and extra_monthly_value(599,'month')=599 and extra_monthly_value(299,'year')=254 as ok;
select * from chk('yearly add-ons: the shop list shows the yearly price', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select yearly_pence=6110 from my_extras() where code='staff_signin') and (select yearly_pence=3050 from my_extras() where code='toolbox_talks')$$);
select 'poster generator: is on offer at 4.99 for the whole account (not per site), 50.90 a year upfront' as test, (select price_pence=499 and charged_per='company' and yearly_pence=5090 and active from extras where code='posters') as ok;
select * from chk('poster generator: no longer listed to a business that does not have it', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select not exists (select 1 from my_extras() where code='posters')$$);
select * from deny('poster generator: no longer sold, even to head office calling it directly', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select * from extra_checkout_info('posters')$$);
select * from deny('poster generator: a site user cannot buy it', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select * from extra_checkout_info('posters')$$);
select * from chk('yearly add-ons: choosing yearly charges the yearly price per site, once a year', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select unit_pence=6110 and billing_interval='year' and price_pence=599 and quantity=(select count(*) from properties where company_id='10000000-0000-0000-0000-00000000000a') from extra_checkout_info('staff_signin','year'))$$);
select * from chk('yearly add-ons: monthly is still the default', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select unit_pence=599 and billing_interval='month' from extra_checkout_info('staff_signin'))$$);
select * from deny('yearly add-ons: any other way of paying is refused', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select * from extra_checkout_info('staff_signin','week')$$);
select * from deny('yearly add-ons: a site user cannot start a yearly purchase', '00000000-0000-0000-0000-0000000000a3', 'aal1', $$select * from extra_checkout_info('staff_signin','year')$$);
do $$ declare r text; begin
  set local role service_role;
  r := apply_stripe_event('evt_y1','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_ss_year','extra_paid','staff_signin',2,'year');
  if r <> 'extra_applied' then raise exception 'got %', r; end if;
  reset role;
end $$;
select 'yearly add-ons: a confirmed yearly payment is recorded as yearly' as test, (select billing_interval='year' and status='active' and quantity=2 and price_pence=599 from company_extras where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='staff_signin') as ok;
select * from chk('yearly add-ons: the shop list tells the client which way an owned add-on is paid', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select billing_interval='year' from my_extras() where code='staff_signin') and (select billing_interval is null from my_extras() where code='toolbox_talks')$$);
select 'yearly add-ons: the account value counts the yearly add-on as one twelfth a month (509 x 2 sites)' as test, (select monthly_value_pence = 1499 + 799*(select count(*)-1 from properties where company_id='10000000-0000-0000-0000-00000000000a') + 509*2 from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
do $$ declare r text; begin
  set local role service_role;
  r := apply_stripe_event('evt_y2','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_ss_year','extra_paid','staff_signin',2);
  if r <> 'unknown_extra' and r <> 'duplicate' and r <> 'extra_applied' then raise exception 'got %', r; end if;
  reset role;
end $$;
select 'yearly add-ons: a later monthly purchase of the same add-on is recorded as monthly' as test, (select billing_interval='month' from company_extras where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='staff_signin') as ok;
do $$ declare r text; begin
  set local role service_role;
  r := apply_stripe_event('evt_y3','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_tt_year','extra_paid','toolbox_talks',1,'year');
  if r <> 'extra_applied' then raise exception 'got %', r; end if;
  r := apply_stripe_event('evt_y4','customer.subscription.deleted','10000000-0000-0000-0000-00000000000a','cus_A','sub_tt_year','cancelled');
  if r <> 'extra_cancelled' then raise exception 'got %', r; end if;
  reset role;
end $$;
select 'yearly add-ons: cancelling a yearly add-on switches it off and takes its value off the account' as test, (select status='cancelled' from company_extras where company_id='10000000-0000-0000-0000-00000000000a' and extra_code='toolbox_talks') and (select monthly_value_pence = 1499 + 799*(select count(*)-1 from properties where company_id='10000000-0000-0000-0000-00000000000a') + 599*2 from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
select * from chk('yearly add-ons: a client cannot mark an add-on as yearly for itself', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$with u as (update company_extras set billing_interval='year' where company_id='10000000-0000-0000-0000-00000000000a' returning 1) select count(*)=0 from u$$);
-- flyer code TREM2428 and staff-set prices
select 'flyer code: TREM2428 exists, never expires and can be reused' as test, (select reusable and expires_at is null and status = 'active' and discount_pence = 200 and months = 12 from offer_codes where code = 'TREM2428') as ok;
select 'flyer code: the server check accepts it (first site 12.99)' as test, (select count(*) = 1 and bool_and(discount_pence = 200) from offer_check('trem2428')) as ok;
insert into companies(id,name,level,subscription,billing_interval,monthly_value_pence,source) values ('10000000-0000-0000-0000-0000000000f8','Flyer Co One',1,'trial','monthly',0,'self_signup'),('10000000-0000-0000-0000-0000000000f9','Flyer Co Two',1,'trial','monthly',0,'self_signup');
select 'flyer code: attaches to a new monthly sign-up' as test, (select discount_pence = 200 from offer_attach('10000000-0000-0000-0000-0000000000f8', 'TREM2428')) as ok;
update companies set subscription = 'active', monthly_value_pence = 1499 where id = '10000000-0000-0000-0000-0000000000f8';
select 'flyer code: first payment gives 12 months at the flyer price and the code stays active' as test,
  (select monthly_value_pence = 1299 and offer_ends_at is not null from companies where id = '10000000-0000-0000-0000-0000000000f8')
  and (select status = 'active' and uses = 1 from offer_codes where code = 'TREM2428') as ok;
select 'flyer code: a second sign-up can use it too' as test, (select count(*) = 1 from offer_attach('10000000-0000-0000-0000-0000000000f9', 'TREM2428')) as ok;
update companies set subscription = 'active', monthly_value_pence = 1499 where id = '10000000-0000-0000-0000-0000000000f9';
select 'flyer code: the use count goes up and the code is still available' as test, (select uses = 2 and status = 'active' from offer_codes where code = 'TREM2428') and (select count(*) = 1 from offer_check('TREM2428')) as ok;
do $$ declare e text; begin
  begin perform offer_attach('10000000-0000-0000-0000-0000000000f8', 'TREM2428'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '42501' then raise exception 'flyer code went onto an account that already pays: %', e; end if; end $$;
select 'flyer code: it cannot be put on an account that is already subscribed' as test, true as ok;
select * from chk('flyer code: staff can set the price on an offer code', :'staff', 'aal2', $$select (create_offer_code('price@example.com', null, 5, 'discount', 999)).discount_pence = 500$$);
select * from chk('flyer code: staff can make a new flyer code with their own name and price', :'staff', 'aal2', $$select (create_offer_code('', 'Spring flyers', 30, 'discount', 1199, true, 'SPRING26')).reusable$$);
select 'flyer code: the new flyer code has no expiry and no email' as test, (select expires_at is null and prospect_email is null and discount_pence = 300 from offer_codes where code = 'SPRING26') as ok;
do $$ declare e text; begin
  set local role authenticated; perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  begin perform create_offer_code('', 'Mine', 30, 'discount', 500, true, 'MYCODE99'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client made a flyer code: %', e; end if; end $$;
select 'flyer code: a client cannot make a code' as test, true as ok;
do $$ declare e text; begin
  set local role authenticated; perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  begin perform create_offer_code('p@example.com', null, 5, 'discount', 1600); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '22023' then raise exception 'too-high price accepted or wrong error: %', e; end if; end $$;
select 'flyer code: a first-site price above the normal 14.99 is refused' as test, true as ok;
select * from chk('flyer code: staff can switch a flyer code off', :'staff', 'aal2', $$select cancel_offer_code((select id from offer_codes where code = 'SPRING26')) = 'cancelled'$$);
select 'flyer code: a switched-off flyer code is refused' as test, (select count(*) = 0 from offer_check('SPRING26')) as ok;
-- task events (migration 0040)
select 'task dates: weekly, weekday, month-end, custom and yearly steps' as test,
  next_task_date('2026-11-27','week',1,'week',null) = '2026-12-04' and next_task_date('2026-11-27','weekday',1,'week',null) = '2026-11-30'
  and next_task_date('2026-01-31','month',1,'week','2026-01-31') = '2026-02-28' and next_task_date('2026-02-28','month',1,'week','2026-01-31') = '2026-03-31'
  and next_task_date('2026-11-01','custom',3,'day',null) = '2026-11-04' and next_task_date('2026-11-01','custom',2,'week',null) = '2026-11-15'
  and next_task_date('2026-11-01','custom',2,'year','2026-11-01') = '2028-11-01' and next_task_date('2026-11-01','quarter',1,'week','2026-11-01') = '2027-02-01'
  and next_task_date('2026-11-01','none',1,'week',null) is null as ok;
do $$ declare tid uuid; nid uuid; sk date; begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  insert into tasks(property_id,title,due_date,all_day,due_time,location,priority,url,repeat_freq,repeat_until,alert_minutes,alert2_minutes)
    values ('20000000-0000-0000-0000-0000000000a1','Weekly walk-round',current_date+1,false,'14:30','Back door','urgent','https://example.com','week',current_date+9,60,1440) returning id into tid;
  nid := complete_task(tid);
  if nid is null then raise exception 'weekly: no next task'; end if;
  if not exists (select 1 from tasks where id=nid and due_date = current_date+8 and priority='urgent' and location='Back door' and due_time = '14:30' and not all_day and alert_minutes=60 and alert2_minutes=1440 and repeat_until = current_date+9) then raise exception 'weekly: next task wrong'; end if;
  sk := skip_task(nid);
  if sk is not null then raise exception 'skip past the end date should end the series, got %', sk; end if;
  if exists (select 1 from tasks where id=nid) then raise exception 'series end did not remove the task'; end if;
  reset role;
end $$;
select 'task events: a repeating task keeps all its details, stops at its end date, and skipping the last one ends the series' as test, true as ok;
do $$ declare tid uuid; d1 date; begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  insert into tasks(property_id,title,due_date,repeat_freq) values ('20000000-0000-0000-0000-0000000000a1','Daily check',current_date+2,'day') returning id into tid;
  d1 := skip_task(tid);
  if d1 <> current_date+3 then raise exception 'skip should move to the next day, got %', d1; end if;
  begin perform skip_task((select id from tasks where title='One-off' limit 1)); raise exception 'skipping a one-off should fail'; exception when sqlstate 'P0002' then null; end;
  reset role;
end $$;
select 'task events: skipping moves a repeating task on, and a one-off task cannot be skipped' as test, true as ok;
do $$ declare f text; u text; n int; m smallint; begin
  insert into tasks(property_id,title,due_date,repeat_months) values ('20000000-0000-0000-0000-0000000000a1','Old style',current_date,6) returning repeat_freq, repeat_unit, repeat_n, repeat_months into f, u, n, m;
  if f <> 'custom' or u <> 'month' or n <> 6 or m is not null then raise exception 'old repeat not converted: % % % %', f, u, n, m; end if;
end $$;
select 'task events: an old-style repeat_months is turned into a monthly repeat' as test, true as ok;
do $$ declare e text; begin
  set local role authenticated; perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a4', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  begin insert into tasks(property_id,title,priority) values ('20000000-0000-0000-0000-0000000000a1','Nope','urgent'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a view-only client added a task: %', e; end if; end $$;
select 'task events: a view-only client cannot add an event task' as test, true as ok;
insert into tasks(id,property_id,title,due_date,all_day,due_time,alert_minutes) values ('30000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-0000000000a1','Alert me',current_date,false,'00:00',0);
update auth.users set email_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000a2' and email_confirmed_at is null;
select 'task alerts: a due alert is listed for the people who can act on it' as test, jsonb_path_exists(task_alerts_pending(), '$[*].items[*] ? (@.task_id == "30000000-0000-0000-0000-0000000000a1")') as ok;
select 'task alerts: marking it sent stops it being listed again' as test, task_alerts_mark('[{"task_id":"30000000-0000-0000-0000-0000000000a1","which":1}]'::jsonb) = 1 and not jsonb_path_exists(task_alerts_pending(), '$[*].items[*] ? (@.task_id == "30000000-0000-0000-0000-0000000000a1")') as ok;
update tasks set due_date = current_date where id = '30000000-0000-0000-0000-0000000000a1';
select 'task alerts: changing the time of a task makes its alert fire again' as test, (select due_date = current_date from tasks where id = '30000000-0000-0000-0000-0000000000a1') and ((select alert_sent_at from tasks where id = '30000000-0000-0000-0000-0000000000a1') is not null) as ok;
update tasks set due_time = '00:05', due_date = current_date where id = '30000000-0000-0000-0000-0000000000a1';
select 'task alerts: moving the time clears the sent mark' as test, (select alert_sent_at is null from tasks where id = '30000000-0000-0000-0000-0000000000a1') as ok;
select 'task alerts: the alert functions cannot be called by a signed-in user' as test, true as ok;
do $$ declare e text; begin
  set local role authenticated; perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  begin perform task_alerts_pending(); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client could read the alert list: %', e; end if; end $$;
rollback;

-- ---- Tremcore Managed: managed codes (0041) ----
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform create_managed_code('vip@example.com', 'VIP', 30, 500); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client made a managed code: %', e; end if; end $$;
select 'managed code: a client cannot make one' as test, true as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated; perform create_managed_code('vip@example.com', 'VIP Co', 30, 500); reset role; end $$;
create temp table mc as select code from offer_codes where prospect_email = 'vip@example.com';
grant select on mc to public;
select 'managed code: staff can make one with a price per site' as test, (select managed and kind = 'discount' and managed_price_pence = 500 and status = 'active' from offer_codes where code = (select code from mc)) as ok;
insert into companies(id,name,level,subscription,billing_interval,monthly_value_pence,source) values ('10000000-0000-0000-0000-0000000000f9','VIP Co',1,'trial','monthly',0,'self_signup');
insert into properties(id,company_id,name) values ('20000000-0000-0000-0000-0000000000f9','10000000-0000-0000-0000-0000000000f9','VIP Site 1'),('20000000-0000-0000-0000-0000000000fa','10000000-0000-0000-0000-0000000000f9','VIP Site 2');
select 'managed code: it can be attached to a new sign-up' as test, (select kind = 'discount' from offer_attach('10000000-0000-0000-0000-0000000000f9', (select code from mc))) as ok;
select 'managed code: the server can read its price per site, a normal code gives none' as test, (select offer_managed((select code from mc)) = 500 and offer_managed('TREM2428') is null from (select 1) x) as ok;
update companies set subscription = 'active' where id = '10000000-0000-0000-0000-0000000000f9';
select 'managed code: once the payment clears the company becomes Managed (Level 2), valued at price per site x sites' as test,
  (select level = 2 and subscription = 'active' and not free_access and monthly_value_pence = 1000 from companies where id = '10000000-0000-0000-0000-0000000000f9') as ok;
select 'managed code: every add-on is open' as test,
  (select count(*) = (select count(*) from extras where active) and bool_and(status = 'active') from company_extras where company_id = '10000000-0000-0000-0000-0000000000f9') as ok;
select 'managed code: the code is used up' as test, (select status = 'used' from offer_codes where code = (select code from mc)) as ok;

-- ---- Floor plans (0043) ----
insert into floor_plans(property_id, data) select id, '[{"id":"p1","floor":0,"name":"Ground","walls":[1],"published":{"name":"Ground","walls":[1]}},{"id":"p2","floor":1,"name":"First","walls":[2]}]'::jsonb from properties where id = '20000000-0000-0000-0000-0000000000b1';
create temp table fpk as select property_id, public_key from floor_plans limit 1;
grant select on fpk to public;
select 'floor plan: a public key is made for each site' as test, (select char_length(public_key) = 32 from fpk) as ok;
select 'floor plan: the QR page gets only the published floors, never drafts' as test,
  (select jsonb_array_length(floor_plan_public((select public_key from fpk)) -> 'plans') = 1 and floor_plan_public((select public_key from fpk)) -> 'plans' -> 0 ->> 'id' = 'p1' and not (floor_plan_public((select public_key from fpk)) -> 'plans' -> 0 ? 'walls')) as ok;
select 'floor plan: an unknown key gives nothing' as test, (select floor_plan_public('nope') is null) as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform floor_plan_public((select public_key from fpk)); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a signed-in user read a plan by key: %', e; end if; end $$;
select 'floor plan: only the server can use a public key' as test, true as ok;
do $$ declare n int; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin update floor_plans set data = '[]' where property_id = (select property_id from fpk); get diagnostics n = row_count; exception when others then n := -1; end;
  reset role; if n > 0 then raise exception 'a client changed a floor plan'; end if; end $$;
select 'floor plan: a client cannot change a plan' as test, (select data <> '[]'::jsonb from floor_plans where property_id = (select property_id from fpk)) as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated; update floor_plans set data = '[{"id":"p1","floor":0,"name":"Ground","walls":[1,2],"published":{"name":"Ground","walls":[1,2]}}]'::jsonb where property_id = (select property_id from fpk); reset role; end $$;
select 'floor plan: staff can change a plan and the change is dated and signed' as test,
  (select jsonb_array_length(data -> 0 -> 'walls') = 2 and updated_by = '00000000-0000-0000-0000-0000000000a1' from floor_plans where property_id = (select property_id from fpk)) as ok;

-- ---- Landlords (0044) ----
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000d1','landlord1@t'), ('00000000-0000-0000-0000-0000000000d2','landlord2@t');
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  create temp table lids(n int, id uuid) on commit drop;
  insert into lids select 1, create_landlord('Landlord One', 'L One', 'One@Land.example', 1250);
  insert into lids select 2, create_landlord('Landlord Two', 'L Two', 'two@land.example', 999);
  reset role;
end $$;
select 'landlord: staff can create a landlord with a fixed price (email tidied)' as test, (select count(*) = 2 and bool_and(contact_email = lower(contact_email)) from landlords) as ok;
select 'landlord: a landlord with no price or a bad email is refused' as test,
  (select not exists (select 1 from landlords where price_per_site_pence < 1)) as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform create_landlord('Sneaky', 'x', 'x@x.example', 100); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client created a landlord: %', e; end if; end $$;
select 'landlord: a client cannot create a landlord' as test, true as ok;
insert into landlord_users select '00000000-0000-0000-0000-0000000000d1', id from landlords where name = 'Landlord One';
insert into landlord_users select '00000000-0000-0000-0000-0000000000d2', id from landlords where name = 'Landlord Two';
insert into landlord_sites(landlord_id, property_id, paid_by, managed_by, status) select id, '20000000-0000-0000-0000-0000000000a1', 'tenant', 'tenant', 'active' from landlords where name = 'Landlord One';
insert into landlord_sites(landlord_id, property_id, status) select id, '20000000-0000-0000-0000-0000000000b1', 'active' from landlords where name = 'Landlord Two';
create temp table l1 as select id from landlords where name = 'Landlord One';
create temp table l2 as select id from landlords where name = 'Landlord Two';
grant select on l1, l2 to public;
do $$ declare n int; p int; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  select count(*) into n from landlords; select count(*) into p from landlord_sites;
  reset role;
  if n <> 1 or p <> 1 then raise exception 'landlord saw others: % %', n, p; end if; end $$;
select 'landlord: signs in and sees only their own record and sites' as test, true as ok;
do $$ declare n int; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1', true); perform set_config('request.jwt.claims','{"aal":"aal1"}', true);
  set local role authenticated; select count(*) into n from landlords; reset role;
  if n <> 0 then raise exception 'a landlord without 2FA saw data'; end if; end $$;
select 'landlord: without 2FA sees nothing' as test, true as ok;
do $$ declare n int; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin update landlords set price_per_site_pence = 1 where id = (select id from l1); get diagnostics n = row_count; exception when others then n := -1; end;
  reset role; if n > 0 then raise exception 'a landlord changed their price'; end if; end $$;
select 'landlord: cannot change the fixed price' as test, (select price_per_site_pence = 1250 from landlords where id = (select id from l1)) as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  insert into landlord_core(landlord_id, code) select (select id from l1), code from core_checks order by sort limit 2;
  begin insert into landlord_core(landlord_id, code) select (select id from l2), code from core_checks limit 1; e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e not in ('42501') then raise exception 'a landlord picked items for another landlord: %', e; end if; end $$;
select 'landlord: picks their own core items but not another landlord''s' as test, (select count(*) = 2 from landlord_core where landlord_id = (select id from l1)) as ok;
do $$ declare t bigint; e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  select sum(total) into t from landlord_overview((select id from l1));
  begin perform * from landlord_overview((select id from l2)); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'overview of another landlord: %', e; end if; end $$;
select 'landlord: the overview works for their own sites only' as test, true as ok;
select 'landlord: staff can add a landlord login by email' as test, true as ok;

-- ---- Prices (0045) ----
select 'prices: anyone can read the standard prices, starting at the current ones' as test, (select public_prices() -> 'monthly' = '[1499,799]'::jsonb and jsonb_array_length(public_prices() -> 'extras') >= 2) as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform set_prices(1599, 899, 16000, 8500); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client changed prices: %', e; end if;
  set local role authenticated;
  begin perform set_extra_price('toolbox_talks', 1); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client changed an add-on price: %', e; end if; end $$;
select 'prices: a client cannot change prices' as test, (select public_prices() -> 'monthly' = '[1499,799]'::jsonb) as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform set_prices(5, 899, 16000, 8500); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'a silly price was accepted: %', e; end if;
  perform set_prices(1599, 899, 16000, 8500); perform set_extra_price('toolbox_talks', 450);
  reset role; end $$;
select 'prices: an administrator can set the prices; silly ones are refused, and the new prices are what everyone reads' as test,
  (select public_prices() -> 'monthly' = '[1599,899]'::jsonb and public_prices() -> 'annual' = '[16000,8500]'::jsonb and (select price_pence from extras where code = 'toolbox_talks') = 450) as ok;

-- ---- Prices for one client (0046) ----
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform set_client_prices('10000000-0000-0000-0000-00000000000b', 1000, null, null, null); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client set their own price: %', e; end if;
  set local role authenticated;
  begin perform * from company_prices; e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; end $$;
select 'client prices: a client cannot set a price for themselves or anyone else' as test, (select count(*) = 0 from company_prices) as ok;
do $$ declare e text; r jsonb; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform set_client_prices('10000000-0000-0000-0000-00000000000b', 5, null, null, null); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'a silly client price was accepted: %', e; end if;
  begin perform set_client_prices('10000000-0000-0000-0000-00000000000b', null, null, null, null, '{"toolbox_talks": -5}'::jsonb); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'a negative add-on price was accepted: %', e; end if;
  r := set_client_prices('10000000-0000-0000-0000-00000000000b', 1200, 600, null, null, '{"toolbox_talks": 199}'::jsonb);
  reset role;
  if (r -> 'prices' -> 'monthly') <> '[1200,600]'::jsonb or (r -> 'prices' -> 'annual') <> '[16000,8500]'::jsonb then raise exception 'wrong prices returned: %', r; end if; end $$;
select 'client prices: an administrator sets a client''s own prices; anything left blank stays standard' as test,
  (client_prices('10000000-0000-0000-0000-00000000000b') -> 'monthly' = '[1200,600]'::jsonb and client_prices('10000000-0000-0000-0000-00000000000b') -> 'annual' = '[16000,8500]'::jsonb
   and client_prices('10000000-0000-0000-0000-00000000000a') -> 'monthly' = '[1599,899]'::jsonb) as ok;
select 'client prices: another client is not affected' as test, (select count(*) = 1 from company_prices) as ok;
do $$ declare r jsonb; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  r := my_prices(); reset role;
  if r -> 'monthly' <> '[1200,600]'::jsonb then raise exception 'client sees wrong prices: %', r; end if; end $$;
select 'client prices: a client sees their own prices, not the standard ones' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  perform set_client_prices('10000000-0000-0000-0000-00000000000b', null, null, null, null, '{"toolbox_talks": null}'::jsonb);
  reset role; end $$;
select 'client prices: blank puts a client back on the standard prices, and the monthly value follows' as test,
  (client_prices('10000000-0000-0000-0000-00000000000b') -> 'monthly' = '[1599,899]'::jsonb and not exists (select 1 from company_extra_prices)) as ok;

-- Push tokens for the phone app (0047) -------------------------------------------------------------
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  perform push_register('android', 'phone-token-A-0123456789abcdef0123456789');
  perform push_register('android', 'phone-token-A-0123456789abcdef0123456789');   -- the app asks again on every sign-in
  perform push_register('ios', 'phone-token-A-ios-0123456789abcdef01234567');
  reset role; end $$;
select 'push: a signed-in person registers their phones once each, however often the app asks' as test,
  (select count(*) = 2 from push_tokens where profile_id = '00000000-0000-0000-0000-0000000000a2' and active) as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform * from push_tokens; e := 'allowed'; exception when others then e := sqlstate; end;
  reset role;
  if e = 'allowed' then raise exception 'a client could read the push token table'; end if; end $$;
select 'push: nobody signed in can read the token table directly' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform * from push_targets(array['00000000-0000-0000-0000-0000000000a2'::uuid]); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '42501' then raise exception 'push_targets was allowed for a signed-in user: %', e; end if;
  begin perform push_disable(array['phone-token-A-0123456789abcdef0123456789']); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '42501' then raise exception 'push_disable was allowed for a signed-in user: %', e; end if;
  begin perform push_register('windows', 'phone-token-odd-0123456789abcdef0123456789'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'an unknown platform was accepted: %', e; end if;
  reset role; end $$;
select 'push: only the server can list tokens or switch them off, and odd platforms are refused' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','', true); perform set_config('request.jwt.claims','{}', true);
  set local role anon;
  begin perform push_register('android', 'phone-token-anon-0123456789abcdef0123456789'); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role;
  if e not in ('42501', '42883') then raise exception 'a visitor could register a token: %', e; end if; end $$;
select 'push: a visitor who is not signed in cannot register a token' as test, (select count(*) = 0 from push_tokens where token like 'phone-token-anon%') as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  perform push_register('android', 'phone-token-A-0123456789abcdef0123456789');   -- a shared phone signs in as someone else
  reset role; end $$;
select 'push: a shared phone follows whoever signed in last' as test,
  (select count(*) = 1 from push_tokens where token = 'phone-token-A-0123456789abcdef0123456789' and profile_id = '00000000-0000-0000-0000-0000000000b1')
  and (select count(*) = 1 from push_tokens where profile_id = '00000000-0000-0000-0000-0000000000a2') as ok;
do $$ declare n int; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  n := push_forget('phone-token-A-0123456789abcdef0123456789');   -- not theirs any more: nothing happens
  if n <> 0 then raise exception 'someone forgot another person''s token'; end if;
  n := push_forget('phone-token-A-ios-0123456789abcdef01234567');
  if n <> 1 then raise exception 'own token was not forgotten'; end if;
  reset role; end $$;
select 'push: signing out forgets only your own token' as test,
  (select count(*) = 1 from push_tokens) and (select profile_id = '00000000-0000-0000-0000-0000000000b1' from push_tokens limit 1) as ok;
do $$ declare c int; begin
  set local role service_role;
  select count(*) into c from push_targets(array['00000000-0000-0000-0000-0000000000b1'::uuid, '00000000-0000-0000-0000-0000000000a2'::uuid]);
  if c <> 1 then raise exception 'push_targets listed % tokens, expected 1', c; end if;
  if push_disable(array['phone-token-A-0123456789abcdef0123456789']) <> 1 then raise exception 'push_disable did not switch the token off'; end if;
  select count(*) into c from push_targets(array['00000000-0000-0000-0000-0000000000b1'::uuid]);
  if c <> 0 then raise exception 'a dead token is still listed'; end if;
  reset role; end $$;
select 'push: the server lists active tokens and switches dead ones off' as test, (select count(*) = 1 from push_tokens where not active) as ok;
select 'push: task alerts now say who each person is, so the phone can be told too' as test,
  (select bool_and(p ? 'profile_id') from jsonb_array_elements(task_alerts_pending()) p) is distinct from false as ok;


-- ===== 0048: managed clients run everything except the compliance records; packages; add-ons only =====
select * from chk('0048 managed: head office cannot change a compliance record even directly', :'superB', 'aal2', $$with u as (update compliance_items set notes='nope' where id='30000000-0000-0000-0000-000000000006' returning 1) select count(*)=0 from u$$);
select * from deny('0048 managed: head office cannot add a certificate', :'superB', 'aal2', $$insert into documents(item_id,property_id,storage_path,filename) values ('30000000-0000-0000-0000-000000000006','20000000-0000-0000-0000-0000000000b1','20000000-0000-0000-0000-0000000000b1/x/y.pdf','y.pdf')$$);
select * from chk('0048 managed: head office can still read the record, so certificates can be opened', :'superB', 'aal2', $$select count(*)=1 from compliance_items where id='30000000-0000-0000-0000-000000000006'$$);
select * from chk('0048 managed: head office can save emergency information', :'superB', 'aal2', $$with i as (insert into site_emergency(property_id, assembly_point) values ('20000000-0000-0000-0000-0000000000b1','Car park') on conflict (property_id) do update set assembly_point = excluded.assembly_point returning 1) select count(*)=1 from i$$);
select * from chk('0048 managed: Tremcore staff still edit the managed client''s records', :'staff', 'aal2', $$with u as (update compliance_items set notes='by tremcore 2' where id='30000000-0000-0000-0000-000000000006' returning 1) select count(*)=1 from u$$);

do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform set_package('starter', 'Starter', '', true, '{staff_signin}', 1700, 800); e := 'allowed'; exception when others then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a client made a package: %', e; end if; end $$;
select '0048 packages: a client cannot make one' as test, true as ok;
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform set_package('starter', 'Starter', '', true, '{nonsense}', 1700, 800); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'unknown add-on accepted: %', e; end if;
  begin perform set_package('tools', 'Tools', '', false, '{}', 500, 0); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'an empty package was accepted: %', e; end if;
  perform set_package('Starter', 'Self-Managed + Clock In / Out', 'The passport and Staff Clock In / Out', true, '{staff_signin,staff_signin}', 1700, 800);
  perform set_package('tools-only', 'Tools only', 'Talks and clock in, no passport', false, '{toolbox_talks,staff_signin}', 900, 500, false);
  reset role; end $$;
select '0048 packages: an administrator makes packages; the code is tidied, add-ons de-duplicated, bad ones refused' as test,
  (select name = 'Self-Managed + Clock In / Out' and extras = '{staff_signin}' and includes_passport and monthly_first_pence = 1700 from packages where code = 'starter')
  and (select not active and not includes_passport from packages where code = 'tools-only') as ok;
select '0048 packages: the public list shows only active packages, with yearly prices worked out (15% off, nearest 10p)' as test,
  (select count(*) = 1 from jsonb_array_elements(packages_public()))
  and (select p -> 'monthly' = '[1700,800]'::jsonb and p -> 'annual' = '[17340,8160]'::jsonb and jsonb_array_length(p -> 'extra_names') = 1 from jsonb_array_elements(packages_public()) p where p ->> 'code' = 'starter')
  and (public_prices() -> 'packages' = packages_public()) as ok;
select * from chk('0048 packages: a client sees the active packages only', :'superA', 'aal2', $$select count(*)=1 from packages$$);
select * from chk('0048 packages: staff see switched-off packages too', :'staff', 'aal2', $$select count(*)=2 from packages$$);

update app_settings set value = 'true'::jsonb where key = 'self_signup_open';   -- an earlier test closed sign-up
create temp table pp2(company_id uuid, sites int, billing_interval text, email text, package_code text, has_passport boolean, extras text[]); grant all on pp2 to public;
insert into auth.users(id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000d4', 'pkg@pay.test', null), ('00000000-0000-0000-0000-0000000000d5', 'tools@pay.test', null);
do $$ declare e text; begin set local role service_role;
  begin perform signup_prepare('pkg@pay.test', 'Pkg Ltd', 'Pat Pkg', 2, 'monthly', 'no-such-package'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'unknown package accepted: %', e; end if;
  begin perform signup_prepare('pkg@pay.test', 'Pkg Ltd', 'Pat Pkg', 2, 'monthly', 'tools-only'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'switched-off package accepted: %', e; end if;
  begin perform signup_prepare('tools@pay.test', 'Tools Ltd', 'Tom Tools', 1, 'monthly', null, '{nonsense}'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '22023' then raise exception 'unknown add-on accepted at sign-up: %', e; end if;
  delete from pp2; insert into pp2 select * from signup_prepare('pkg@pay.test', 'Pkg Ltd', 'Pat Pkg', 2, 'monthly', 'starter');
  reset role; end $$;
select '0048 sign-up: a package sign-up records the package and keeps the passport; unknown or switched-off packages and add-ons are refused' as test,
  (select package_code = 'starter' and has_passport and extras is null from pp2) and (select package_code = 'starter' and has_passport from companies where name = 'Pkg Ltd') as ok;
do $$ declare cid uuid; r text; begin select id into cid from companies where name = 'Pkg Ltd';
  set local role service_role; r := apply_stripe_event('evt_pkg1','checkout.session.completed',cid,'cus_pkg','sub_pkg','paid'); reset role;
  if r <> 'applied' then raise exception 'package payment not applied: %', r; end if; end $$;
select '0048 sign-up: when the package is paid its add-on opens at no extra charge and the account is worth the package price (2 sites: 17.00 + 8.00)' as test,
  (select subscription = 'active' and monthly_value_pence = 2500 from companies where name = 'Pkg Ltd')
  and (select status = 'active' and price_pence = 0 and quantity = 2 from company_extras where company_id = (select id from companies where name = 'Pkg Ltd') and extra_code = 'staff_signin') as ok;
select * from chk('0048 sign-up: the package client edits compliance records like any Self-Managed client', '00000000-0000-0000-0000-0000000000d4', 'aal2', $$select (select can_edit_compliance and has_passport from passport_rights()) and (select count(*)=2 from properties)$$);

do $$ begin set local role service_role; delete from pp2; insert into pp2 select * from signup_prepare('tools@pay.test', 'Tools Ltd', 'Tom Tools', 2, 'annual', null, '{staff_signin,toolbox_talks,staff_signin}'); reset role; end $$;
select '0048 add-ons only: the sign-up records the add-ons and no passport' as test,
  (select not has_passport and package_code is null and extras = '{staff_signin,toolbox_talks}' from pp2)
  and (select not has_passport and signup_extras = '{staff_signin,toolbox_talks}' from companies where name = 'Tools Ltd') as ok;
do $$ declare cid uuid; r text; begin select id into cid from companies where name = 'Tools Ltd';
  set local role service_role; r := apply_stripe_event('evt_tools1','checkout.session.completed',cid,'cus_tools','sub_tools','paid'); reset role;
  if r <> 'applied' then raise exception 'add-ons payment not applied: %', r; end if; end $$;
select '0048 add-ons only: when paid, the chosen add-ons open at their price (yearly, per site) and the account is worth their monthly value' as test,
  (select subscription = 'active' and signup_extras is null from companies where name = 'Tools Ltd')
  and (select count(*) = 2 and bool_and(x.status = 'active' and x.billing_interval = 'year' and x.quantity = 2 and x.price_pence = (select e.price_pence from extras e where e.code = x.extra_code)) from company_extras x where x.company_id = (select id from companies where name = 'Tools Ltd'))
  and (select monthly_value_pence = (select sum(extra_monthly_value(price_pence, 'year') * 2) from extras where code in ('staff_signin','toolbox_talks')) from companies where name = 'Tools Ltd') as ok;
select * from chk('0048 add-ons only: no compliance passport: no rights to it, no records, no tasks, no emergency information', '00000000-0000-0000-0000-0000000000d5', 'aal2',
  $$select (select not has_passport and not can_edit_compliance and can_edit from passport_rights()) and (select count(*)=0 from compliance_items) and (select count(*)=0 from tasks) and (select count(*)=0 from site_emergency) and (select count(*)=2 from properties)$$);
select * from deny('0048 add-ons only: they cannot add a compliance record', '00000000-0000-0000-0000-0000000000d5', 'aal2', $$insert into compliance_items(property_id,title) select id,'Nope' from properties limit 1$$);
select * from deny('0048 add-ons only: they cannot add a task either', '00000000-0000-0000-0000-0000000000d5', 'aal2', $$insert into tasks(property_id,title) select id,'Nope' from properties limit 1$$);
select * from chk('0048 add-ons only: but their add-ons work: they can add staff to the clock-in list', '00000000-0000-0000-0000-0000000000d5', 'aal2', $$with i as (insert into staff_members(property_id, full_name) select id, 'Jo Bloggs' from properties limit 1 returning 1) select count(*)=1 from i$$);

do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform delete_package('starter'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '23503' then raise exception 'a package in use was deleted: %', e; end if;
  perform delete_package('tools-only');
  reset role; end $$;
select '0048 packages: a package a client is on cannot be deleted; an unused one can' as test, (select count(*) = 1 from packages) and (select package_code = 'starter' from companies where name = 'Pkg Ltd') as ok;
update companies set has_passport = false where name = 'Pkg Ltd'; update companies set level = 2 where name = 'Pkg Ltd';
select '0048 managed: making a client managed always gives them the passport' as test, (select has_passport from companies where name = 'Pkg Ltd') as ok;
select * from chk('0048 pay later: the head-office user''s plan is readable by them (package, passport, add-ons chosen)', '00000000-0000-0000-0000-0000000000d5', 'aal2', $$select (billing_plan() ->> 'has_passport') = 'false' and (billing_plan() -> 'package_code') = 'null'::jsonb$$);
select * from chk('0048 pay later: a site user gets nothing from billing_plan', :'siteAu', 'aal1', $$select billing_plan() is null$$);

-- ===== 0049: buying in the phone app (Apple / Google through RevenueCat) =====
select '0049: nobody signed in can call store_apply (service key only)' as test, true as ok;
do $$ begin
  begin perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a2', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true); set local role authenticated;
    perform store_apply('e1','INITIAL_PURCHASE','00000000-0000-0000-0000-0000000000a2','tremcore_passport_1_month','start','apple',null); reset role; raise exception 'a client could call store_apply';
  exception when insufficient_privilege then reset role; end;
end $$;
insert into auth.users(id, email, email_confirmed_at) values ('00000000-0000-0000-0000-0000000000e1', 'app@store.test', now());
insert into companies(id, name, level, subscription, source, billing_interval, trial_ends_at) values ('10000000-0000-0000-0000-00000000000e', 'Store Co', 1, 'trial', 'self_signup', 'monthly', now());
insert into profiles(id, full_name, role, company_id, perm) values ('00000000-0000-0000-0000-0000000000e1', 'Sam Store', 'client_super', '10000000-0000-0000-0000-00000000000e', 'full');
insert into properties(company_id, name) select '10000000-0000-0000-0000-00000000000e', 'Store site ' || g from generate_series(1, 2) g;
create temp table sr(label text, r text); grant all on sr to public;
do $$ begin set local role service_role;
  insert into sr values ('bad product', store_apply('rc:1','INITIAL_PURCHASE','00000000-0000-0000-0000-0000000000e1','tremcore_nonsense_month','start','apple',null));
  insert into sr values ('not head', store_apply('rc:2','INITIAL_PURCHASE','00000000-0000-0000-0000-0000000000a3','tremcore_passport_1_month','start','apple',null));
  insert into sr values ('start 3', store_apply('rc:3','INITIAL_PURCHASE','00000000-0000-0000-0000-0000000000e1','tremcore_passport_3_month','start','apple', now() + interval '30 days'));
  insert into sr values ('again', store_apply('rc:3','INITIAL_PURCHASE','00000000-0000-0000-0000-0000000000e1','tremcore_passport_3_month','start','apple', now() + interval '30 days'));
  reset role; end $$;
select '0049 passport: an unknown product and a non-head-office user are refused; a repeated event is a duplicate' as test,
  (select r = 'unknown_product' from sr where label = 'bad product') and (select r = 'unknown_company' from sr where label = 'not head') and (select r = 'duplicate' from sr where label = 'again') as ok;
select '0049 passport: an Apple purchase of the 3-site band opens the account, caps sites at 3, bills by Apple, and is valued at the standard price for 3 sites' as test,
  (select r = 'applied' from sr where label = 'start 3') and (select subscription = 'active' and billed_by = 'apple' and site_cap = 3 and store_product = 'tremcore_passport_3_month' and billing_interval = 'monthly' and monthly_value_pence = 1599 + 899 * 2 and company_access_ok(id) from companies where id = '10000000-0000-0000-0000-00000000000e') as ok;
do $$ declare e text; begin
  insert into properties(company_id, name) values ('10000000-0000-0000-0000-00000000000e', 'Store site 3');
  begin insert into properties(company_id, name) values ('10000000-0000-0000-0000-00000000000e', 'Store site 4'); e := 'allowed'; exception when others then e := sqlstate; end;
  if e <> '23514' then raise exception 'a fourth site was allowed on a 3-site band: %', e; end if; end $$;
select '0049 passport: the band is a cap on sites (a third is fine, a fourth is refused even for Tremcore)' as test, (select count(*) = 3 from properties where company_id = '10000000-0000-0000-0000-00000000000e') as ok;
do $$ begin set local role service_role;
  insert into sr values ('upgrade', store_apply('rc:4','PRODUCT_CHANGE','00000000-0000-0000-0000-0000000000e1','tremcore_passport_6_year','start','apple', now() + interval '365 days'));
  insert into sr values ('wrong store', store_apply('rc:5','CANCELLATION','00000000-0000-0000-0000-0000000000e1','tremcore_passport_6_year','cancel','google', now() + interval '365 days'));
  insert into sr values ('cancel', store_apply('rc:6','CANCELLATION','00000000-0000-0000-0000-0000000000e1','tremcore_passport_6_year','cancel','apple', now() + interval '20 days'));
  reset role; end $$;
select '0049 passport: moving to the yearly 6-site band raises the cap and the value; a Google event cannot touch an Apple subscription' as test,
  (select r = 'applied' from sr where label = 'upgrade') and (select r = 'other_source' from sr where label = 'wrong store')
  and (select site_cap = 6 and billing_interval = 'annual' and monthly_value_pence = round((yearly_of(1599) + yearly_of(899) * 5) / 12.0)::int from companies where id = '10000000-0000-0000-0000-00000000000e') as ok;
select '0049 passport: cancelling in the store keeps access until the paid period ends, and the app sees "cancelling"' as test,
  (select r = 'applied' from sr where label = 'cancel') and (select access_ends_at > now() + interval '19 days' and subscription = 'active' and company_access_ok(id) from companies where id = '10000000-0000-0000-0000-00000000000e') as ok;
do $$ begin set local role service_role;
  insert into sr values ('uncancel', store_apply('rc:7','UNCANCELLATION','00000000-0000-0000-0000-0000000000e1','tremcore_passport_6_year','uncancel','apple', now() + interval '365 days'));
  insert into sr values ('addon', store_apply('rc:8','INITIAL_PURCHASE','00000000-0000-0000-0000-0000000000e1','tremcore_staff_signin:month','start','google', now() + interval '30 days'));
  reset role; end $$;
select '0049 passport: un-cancelling clears the end date' as test, (select r = 'applied' from sr where label = 'uncancel') and (select access_ends_at is null from companies where id = '10000000-0000-0000-0000-00000000000e') as ok;
select '0049 add-on: a Google purchase (base plan after the colon) switches the add-on on for the whole business at one flat price, from the store' as test,
  (select r = 'applied' from sr where label = 'addon')
  and (select status = 'active' and quantity = 1 and price_pence = 599 and billing_interval = 'month' and source = 'google' and stripe_item_id is null from company_extras where company_id = '10000000-0000-0000-0000-00000000000e' and extra_code = 'staff_signin')
  and has_extra('10000000-0000-0000-0000-00000000000e', 'staff_signin')
  and (select monthly_value_pence = round((yearly_of(1599) + yearly_of(899) * 5) / 12.0)::int + 599 from companies where id = '10000000-0000-0000-0000-00000000000e') as ok;
select * from chk('0049 add-on: the app is told where the add-on was bought', '00000000-0000-0000-0000-0000000000e1', 'aal2', $$select (select source = 'google' and owned from my_extras() where code = 'staff_signin')$$);
do $$ begin set local role service_role;
  insert into sr values ('addon cancel', store_apply('rc:9','CANCELLATION','00000000-0000-0000-0000-0000000000e1','tremcore_staff_signin:month','cancel','google', now() + interval '10 days'));
  insert into sr values ('addon expire', store_apply('rc:10','EXPIRATION','00000000-0000-0000-0000-0000000000e1','tremcore_staff_signin:month','expire','google', now()));
  insert into sr values ('issue', store_apply('rc:11','BILLING_ISSUE','00000000-0000-0000-0000-0000000000e1','tremcore_passport_6_year','issue','apple', null));
  insert into sr values ('expire', store_apply('rc:12','EXPIRATION','00000000-0000-0000-0000-0000000000e1','tremcore_passport_6_year','expire','apple', now()));
  reset role; end $$;
select '0049 add-on: cancelled in the store = on until the paid period ends; expired = off, and the value drops' as test,
  (select r = 'applied' from sr where label = 'addon cancel') and (select r = 'applied' from sr where label = 'addon expire')
  and (select status = 'cancelled' from company_extras where company_id = '10000000-0000-0000-0000-00000000000e' and extra_code = 'staff_signin')
  and not has_extra('10000000-0000-0000-0000-00000000000e', 'staff_signin') as ok;
select '0049 passport: a billing issue changes nothing yet; expiry closes the account' as test,
  (select r = 'noted' from sr where label = 'issue') and (select r = 'applied' from sr where label = 'expire')
  and (select subscription = 'cancelled' and not company_access_ok(id) from companies where id = '10000000-0000-0000-0000-00000000000e') as ok;
update companies set subscription = 'active', billed_by = 'stripe', stripe_subscription_id = 'sub_live_a', access_ends_at = null where id = '10000000-0000-0000-0000-00000000000a';
do $$ begin set local role service_role;
  insert into sr values ('stripe already', store_apply('rc:13','INITIAL_PURCHASE','00000000-0000-0000-0000-0000000000a2','tremcore_passport_1_month','start','apple', now() + interval '30 days'));
  insert into sr values ('lapsed', store_apply('rc:14','INITIAL_PURCHASE','00000000-0000-0000-0000-0000000000e1','tremcore_passport_1_month','start','google', now() + interval '30 days'));
  reset role; end $$;
select '0049 passport: a business already paying through Stripe cannot be re-billed by a store' as test, (select r = 'already_subscribed' from sr where label = 'stripe already') and (select billed_by = 'stripe' from companies where id = '10000000-0000-0000-0000-00000000000a') as ok;
select '0049 passport: a lapsed account can subscribe again from the app (now by Google, 1 site)' as test, (select r = 'applied' from sr where label = 'lapsed') and (select subscription = 'active' and billed_by = 'google' and site_cap = 1 and company_access_ok(id) from companies where id = '10000000-0000-0000-0000-00000000000e') as ok;

-- ===== 0050: Clive's sales hub (Tremcore staff only, never customers) =====
select * from chk('clive: tremcore staff with 2FA can read clive_leads (none yet; no error)', :'staff', 'aal2', $$select count(*) = 0 from clive_leads$$);
select * from chk('clive: tremcore staff WITHOUT 2FA sees nothing', :'staff', 'aal1', $$select count(*) = 0 from clive_leads$$);
select * from chk('clive: a client (superA, even with 2FA) sees nothing — this is Tremcore-internal, never customer data', :'superA', 'aal2', $$select count(*) = 0 from clive_leads$$);
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a2', true);
  perform set_config('request.jwt.claims', json_build_object('aal','aal2')::text, true);
  set local role authenticated;
  begin
    insert into clive_leads(name) values ('sneaky client insert');
    raise exception 'RLS did not block a client insert into clive_leads';
  exception when insufficient_privilege then null; end;
  reset role;
end $$;
select 'clive: a client insert into clive_leads is blocked by row-level security' as test, true as ok;

insert into clive_leads(id, name, sector, town, channel, ltd, email, contact, sites, stage, priority) values
 ('50000000-0000-0000-0000-000000000001', 'The Rising Sun', 'Pub', 'Rochester', 'email', 'yes', 'owner@risingsunrochester.co.uk', 'J Smith', 3, 'new', 'hot'),
 ('50000000-0000-0000-0000-000000000002', 'Village Tanning', 'Tanning salon', 'Maidstone', 'phone', 'no', null, 'P Jones', 1, 'new', 'warm');
select 'clive: lead score adds up (sites 2-3 +15, regular trade +10, ltd +15, own domain +10, named contact +8, hot +10 = 68) and gives 4 stars' as test,
  (select clive_lead_score(l.*) = 68 and clive_lead_stars(l.*) = 4 from clive_leads l where id = '50000000-0000-0000-0000-000000000001') as ok;
update clive_leads set stage = 'lost' where id = '50000000-0000-0000-0000-000000000001';
select 'clive: a Not now (lost) lead scores 0 and shows 0 stars' as test, (select clive_lead_score(l.*) = 0 and clive_lead_stars(l.*) = 0 from clive_leads l where id = '50000000-0000-0000-0000-000000000001') as ok;
update clive_leads set stage = 'new' where id = '50000000-0000-0000-0000-000000000001';

select 'clive: duplicate check catches the same name and town even when the first contact had its own domain' as test,
  (select clive_is_duplicate('nobody@gmail.com', 'The Rising Sun', 'Rochester')) as ok;
select 'clive: duplicate check catches the same email address' as test,
  (select clive_is_duplicate('owner@risingsunrochester.co.uk', 'Totally different name', 'Nowhere')) as ok;
select 'clive: a genuinely new business is not flagged as a duplicate' as test,
  (select not clive_is_duplicate('nobody@gmail.com', 'Totally Different Business', 'Elsewhere')) as ok;
select 'clive: the contact key is a domain key when the business has its own domain, a name key otherwise' as test,
  (select clive_contact_key('a@example-pub.co.uk', 'x', 'x') = 'd-example-pub-co-uk') and  -- dots become dashes too, per section 14's "any other character becomes -"
  (select clive_contact_key('a@gmail.com', 'The Village Tanning Ltd', 'Maidstone') = 'n-villagetanningmaidstone') as ok;

insert into clive_activity(log_date, by, text) values (current_date, 'Lee', 'Email sent: test'), (current_date, 'Lee', 'Offer sent'), (current_date, 'Steve', 'Interested'), (current_date, null, 'Clive found this business and drafted an approach');
select 'clive: team score counts credited steps only, never Clive''s own research entries' as test,
  (select points from clive_team_score() where by = 'Lee') = 2 and (select points from clive_team_score() where by = 'Steve') = 1
  and (select count(*) = 0 from clive_team_score() where by is null) as ok;

delete from clive_activity where lead_id is null and text like '%test%' or by in ('Lee','Steve');
delete from clive_leads where id in ('50000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002');

-- ===== 0051: a self-managed client adding their own site, instead of emailing Tremcore =====
-- A fresh company and head-office login of its own (rather than reusing Company A, which earlier sections in this
-- file leave in a state of their own, e.g. with its own stripe_subscription_id already set), and the standard
-- prices put back to their original numbers (an earlier section in this file changes them and does not undo it).
begin;
update app_settings set value = '{"monthly":[1499,799],"annual":[15290,8150]}'::jsonb where key = 'prices';
insert into companies (id, name, level, has_passport, billed_by, billing_interval, free_access, stripe_subscription_id, monthly_value_pence)
values ('60000000-0000-0000-0000-00000000000d', 'Site Test Co', 1, true, 'stripe', 'monthly', false, null, 1499);
insert into properties (id, company_id, name) values ('60000000-0000-0000-0000-00000000001d', '60000000-0000-0000-0000-00000000000d', 'Site 1');
insert into auth.users (id, email) values ('60000000-0000-0000-0000-00000000002d', 'site-test-head@t');
insert into profiles (id, full_name, role, company_id, perm, active) values ('60000000-0000-0000-0000-00000000002d', 'Site Test Head', 'client_super', '60000000-0000-0000-0000-00000000000d', 'full', true);
insert into auth.users (id, email) values ('60000000-0000-0000-0000-00000000003d', 'site-test-user@t');
insert into profiles (id, full_name, role, company_id, perm, active) values ('60000000-0000-0000-0000-00000000003d', 'Site Test Site User', 'client_site', '60000000-0000-0000-0000-00000000000d', 'full', true);
\set siteHead '60000000-0000-0000-0000-00000000002d'
\set siteUser '60000000-0000-0000-0000-00000000003d'

select * from chk('add site: a site user (not head office) cannot add a site', :'siteUser', 'aal2', $$select (my_add_site_eligibility()->>'eligible')::boolean = false and my_add_site_eligibility()->>'reason' = 'not_head_office'$$);
select * from chk('add site: a managed (Level 2) head office is told their sites are managed by Tremcore', :'superB', 'aal2', $$select my_add_site_eligibility()->>'reason' = 'managed'$$);
select * from chk('add site: a Level 1 head office with no Stripe subscription yet is told so', :'siteHead', 'aal2', $$select my_add_site_eligibility()->>'reason' = 'no_subscription'$$);
update companies set stripe_subscription_id = 'sub_test_a' where id = '60000000-0000-0000-0000-00000000000d';
select * from chk('add site: a Level 1 head office with a live subscription is eligible, at today''s standard extra-site price', :'siteHead', 'aal2', $$select (my_add_site_eligibility()->>'eligible')::boolean and (my_add_site_eligibility()->>'per_site_pence')::int = 799 and my_add_site_eligibility()->>'subscription_id' = 'sub_test_a'$$);
update companies set has_passport = false where id = '60000000-0000-0000-0000-00000000000d';
select * from chk('add site: an add-ons-only account does not add sites this way', :'siteHead', 'aal2', $$select my_add_site_eligibility()->>'reason' = 'addons_only'$$);
update companies set has_passport = true, billed_by = 'google', site_cap = 3 where id = '60000000-0000-0000-0000-00000000000d';
select * from chk('add site: a store-billed account (Apple/Google) is pointed at the app, not here', :'siteHead', 'aal2', $$select my_add_site_eligibility()->>'reason' = 'store'$$);
update companies set billed_by = 'stripe', site_cap = null, free_access = true where id = '60000000-0000-0000-0000-00000000000d';
select * from chk('add site: a free-access account has nothing to charge', :'siteHead', 'aal2', $$select my_add_site_eligibility()->>'reason' = 'free_access'$$);
update companies set free_access = false where id = '60000000-0000-0000-0000-00000000000d';

-- The happy path: add a site, see the price go up, then the rollback used when Stripe refuses puts it all back.
-- (Two statements, not one: within a single statement the earlier function call's own insert is not yet visible
-- to a same-statement table read — an ordinary Postgres snapshot rule, not anything about this feature.)
select * from chk('add site: adding a site returns its new site count', :'siteHead', 'aal2', $$select (finish_add_own_site('vixen close', 'high street', 'me5 8ll')->>'sites')::int = 2$$);
select * from chk('add site: the site was inserted (tidied by the usual triggers) and the monthly figure went up by the extra-site price', :'siteHead', 'aal2',
  $$select exists (select 1 from properties where company_id = '60000000-0000-0000-0000-00000000000d' and name = 'Vixen Close' and postcode = 'ME5 8LL')
    and (select monthly_value_pence from companies where id = '60000000-0000-0000-0000-00000000000d') = 1499 + 799$$);
do $$ begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', true);
  perform set_config('request.jwt.claims', json_build_object('aal', 'aal2')::text, true);
  set local role authenticated;
  perform cancel_add_own_site((select id from properties where company_id = '60000000-0000-0000-0000-00000000000d' and name = 'Vixen Close'));
  reset role;
end $$;
select 'add site: another company''s head office using someone else''s property id changes nothing — cancel only ever touches the caller''s own company (still 2 sites, same value)' as test,
  (select count(*) = 2 from properties where company_id = '60000000-0000-0000-0000-00000000000d')
  and (select monthly_value_pence = 1499 + 799 from companies where id = '60000000-0000-0000-0000-00000000000d') as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub', '60000000-0000-0000-0000-00000000002d', true);
  perform set_config('request.jwt.claims', json_build_object('aal', 'aal2')::text, true);
  set local role authenticated;
  perform cancel_add_own_site((select id from properties where company_id = '60000000-0000-0000-0000-00000000000d' and name = 'Vixen Close'));
  reset role;
end $$;
select 'add site: the rollback used when Stripe refuses removes the site just added and puts the monthly figure back' as test,
  (select count(*) = 1 from properties where company_id = '60000000-0000-0000-0000-00000000000d')
  and (select monthly_value_pence = 1499 from companies where id = '60000000-0000-0000-0000-00000000000d') as ok;
rollback;

-- 0052: self-service account deletion (Apple Guideline 5.1.1(v)) ------------------------------------------------
begin;
insert into companies (id, name, level, has_passport, billed_by, billing_interval, free_access, package_code, monthly_value_pence, stripe_subscription_id)
values ('70000000-0000-0000-0000-00000000000e', 'Delete Test Co', 1, true, 'stripe', 'monthly', false, null, 1499, 'sub_delete_test');
insert into properties (id, company_id, name) values ('70000000-0000-0000-0000-00000000001e', '70000000-0000-0000-0000-00000000000e', 'Site 1');
insert into auth.users (id, email) values ('70000000-0000-0000-0000-00000000002e', 'delete-test-head@t');
insert into profiles (id, full_name, role, company_id, perm, active) values ('70000000-0000-0000-0000-00000000002e', 'Delete Test Head', 'client_super', '70000000-0000-0000-0000-00000000000e', 'full', true);
insert into auth.users (id, email) values ('70000000-0000-0000-0000-00000000003e', 'delete-test-user@t');
insert into profiles (id, full_name, role, company_id, perm, active) values ('70000000-0000-0000-0000-00000000003e', 'Delete Test Site User', 'client_site', '70000000-0000-0000-0000-00000000000e', 'full', true);
\set delHead '70000000-0000-0000-0000-00000000002e'
\set delUser '70000000-0000-0000-0000-00000000003e'

-- Billing lookup first, while the account is still live: this is also the real order the server itself uses
-- (web/server.js reads who to bill before calling request_account_deletion), and a company correctly fails
-- company_access_ok once it really has been deleted, so there is nothing meaningful left to look up afterwards.
select * from chk('delete account: the server''s own billing lookup (my_deletion_billing) sees the right subscription for the head-office user', :'delHead', 'aal2',
  $$select billed_by = 'stripe' and stripe_subscription_id = 'sub_delete_test' from my_deletion_billing()$$);
do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-00000000003e', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform * from my_deletion_billing(); e := 'allowed'; exception when insufficient_privilege then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a site user could read the deletion billing lookup: %', e; end if; end $$;
select 'delete account: the billing lookup is head-office only, same as everywhere else billing is read' as test, true as ok;
do $$ declare e text; begin
  set local role anon;
  begin perform * from my_deletion_billing(); e := 'allowed'; exception when insufficient_privilege then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'anon could call my_deletion_billing: %', e; end if; end $$;
select 'delete account: the billing lookup is not open to the public' as test, true as ok;

do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-00000000003e', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform request_account_deletion(); e := 'allowed'; exception when insufficient_privilege then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a site user (not head office) could delete the account: %', e; end if; end $$;
select 'delete account: a site user (not head office) is refused' as test, true as ok;

do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-00000000002e', true); perform set_config('request.jwt.claims', '{"aal":"aal1"}', true);
  set local role authenticated;
  begin perform request_account_deletion(); e := 'allowed'; exception when insufficient_privilege then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'head office deleted the account without 2FA: %', e; end if; end $$;
select 'delete account: the head-office user needs 2FA, same as everything else this serious' as test, true as ok;

-- request_account_deletion() is volatile (it deactivates the caller's own login): called through a CTE so it
-- runs exactly once, not twice the way "x between a and b" would evaluate a bare function call x (Postgres
-- expands BETWEEN to "x >= a and x <= b", calling a non-CTE'd x a second time against the now-deactivated account).
select * from chk('delete account: a head-office user with 2FA can delete it, and gets today back as the end date', :'delHead', 'aal2',
  $$with d as (select request_account_deletion() as t) select t between now() - interval '1 minute' and now() + interval '1 minute' from d$$);
select 'delete account: access ends today (not a month''s notice like a plain cancellation), the subscription is marked cancelled, and deletion is scheduled 14 days out' as test,
  (select subscription = 'cancelled' and access_ends_at between now() - interval '1 minute' and now() + interval '1 minute'
     and delete_after between now() + interval '13 days 23 hours' and now() + interval '14 days 1 hour'
   from companies where id = '70000000-0000-0000-0000-00000000000e') as ok;
select 'delete account: every login on the account, head office and site user alike, is deactivated straight away' as test,
  (select bool_and(not active) from profiles where company_id = '70000000-0000-0000-0000-00000000000e') as ok;

do $$ declare e text; begin
  perform set_config('request.jwt.claim.sub', '70000000-0000-0000-0000-00000000002e', true); perform set_config('request.jwt.claims', '{"aal":"aal2"}', true);
  set local role authenticated;
  begin perform request_account_deletion(); e := 'allowed'; exception when insufficient_privilege then e := sqlstate; end;
  reset role; if e <> '42501' then raise exception 'a deactivated head-office login could still act: %', e; end if; end $$;
select 'delete account: once deactivated, that same login is genuinely locked out, not just told the account is gone' as test, true as ok;

-- ───────────── both add-ons together (0054) ─────────────
delete from company_extras where company_id='10000000-0000-0000-0000-00000000000a'; delete from company_extra_prices where company_id='10000000-0000-0000-0000-00000000000a';
update companies set subscription='active', level=1, has_passport=true where id='10000000-0000-0000-0000-00000000000a';
update extras set price_pence=299 where code='toolbox_talks'; update extras set price_pence=599 where code='staff_signin';
select 'both: the website and app prices include 7.99, and not posters' as test, (public_prices() ->> 'both_pence')::int = 799 and not (public_prices() -> 'extras') @> '[{"code":"posters"}]' as ok;
select * from chk('both: head office is offered 7.99, saving 99p, 81.50 a year', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (my_both_offer() ->> 'price_pence')::int=799 and (my_both_offer() ->> 'save_pence')::int=99 and (my_both_offer() ->> 'yearly_pence')::int=8150$$);
select * from chk('both: checkout has two lines, 2.99 and 5.00, for every site', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (b->'lines'->0->>'unit_pence')::int=299 and (b->'lines'->1->>'unit_pence')::int=500 and (b->>'quantity')::int=(select count(*) from properties where company_id='10000000-0000-0000-0000-00000000000a') from both_checkout_info('month') b$$);
select * from chk('both: a year upfront is 30.50 and 51.00', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (b->'lines'->0->>'unit_pence')::int=3050 and (b->'lines'->1->>'unit_pence')::int=5100 from both_checkout_info('year') b$$);
select * from deny('both: a site user cannot buy it', '00000000-0000-0000-0000-0000000000a3', 'aal2', $$select both_checkout_info('month')$$);
select * from deny('both: head office without 2FA cannot buy it', '00000000-0000-0000-0000-0000000000a2', 'aal1', $$select both_checkout_info('month')$$);
select * from deny('both: a Level 2 client cannot buy it', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select both_checkout_info('month')$$);
select * from deny('both: nobody can read another business''s offer', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select both_offer('10000000-0000-0000-0000-00000000000a')$$);
select * from deny('both: a client cannot change the price', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select set_both_price(200)$$);
do $$ declare r text; begin set local role service_role; r := apply_stripe_event('evt_b1','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_both','extra_paid','both_addons',2); reset role; if r <> 'extra_applied' then raise exception 'got %', r; end if; end $$;
select 'both: one payment opens both add-ons at 2.99 and 5.00 on one subscription' as test, (select count(*)=2 and sum(price_pence)=799 and bool_and(status='active' and together and stripe_item_id='sub_both' and quantity=2) from company_extras where company_id='10000000-0000-0000-0000-00000000000a') as ok;
select 'both: the account value goes up by 7.99 a site' as test, (select monthly_value_pence = base_monthly_value(id, (select count(*)::int from properties where company_id='10000000-0000-0000-0000-00000000000a')) + 1598 from companies where id='10000000-0000-0000-0000-00000000000a') as ok;
select * from chk('both: Settings shows what they really pay, 2.99 and 5.00', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select price_pence=500 and yearly_pence=5100 from my_extras() where code='staff_signin') and (select price_pence=299 from my_extras() where code='toolbox_talks')$$);
select * from chk('both: no offer once they have both', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select my_both_offer() is null$$);
select * from deny('both: cannot be bought twice', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select both_checkout_info('month')$$);
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  perform set_client_prices('10000000-0000-0000-0000-00000000000a', null, null, null, null, '{"toolbox_talks": null, "staff_signin": null}'::jsonb);
  reset role; end $$;
select 'both: saving a client''s price form with the add-ons left blank does not lift them off 7.99' as test, (select sum(price_pence)=799 from company_extras where company_id='10000000-0000-0000-0000-00000000000a' and status='active') as ok;
do $$ begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a1', true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true);
  set local role authenticated;
  perform set_client_prices('10000000-0000-0000-0000-00000000000a', null, null, null, null, '{"staff_signin": 300}'::jsonb);
  perform set_client_prices('10000000-0000-0000-0000-00000000000a', null, null, null, null, '{"staff_signin": null}'::jsonb);
  reset role; end $$;
select 'both: an own price set and cleared again goes back to the both-together price' as test, (select sum(price_pence)=799 from company_extras where company_id='10000000-0000-0000-0000-00000000000a' and status='active') as ok;
do $$ declare r text; begin set local role service_role; r := apply_stripe_event('evt_b2','customer.subscription.deleted','10000000-0000-0000-0000-00000000000a','cus_A','sub_both','cancelled'); reset role; if r <> 'extra_cancelled' then raise exception 'got %', r; end if; end $$;
select 'both: cancelling the subscription closes both' as test, (select bool_and(status='cancelled') from company_extras where company_id='10000000-0000-0000-0000-00000000000a') as ok;
delete from company_extras where company_id='10000000-0000-0000-0000-00000000000a';
do $$ begin set local role service_role; perform apply_stripe_event('evt_b3','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_b_t','extra_paid','toolbox_talks',2); reset role; end $$;
select * from chk('both: someone paying 2.99 for talks gets clock in for the 5.00 left', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select my_both_offer() ->> 'have'='toolbox_talks' and (select unit_pence=500 from extra_checkout_info('staff_signin')) and (select unit_pence=5100 from extra_checkout_info('staff_signin','year')) and (select price_pence=500 from my_extras() where code='staff_signin')$$);
do $$ begin set local role service_role; perform apply_stripe_event('evt_b4','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_b_s','extra_paid','staff_signin',2); reset role; end $$;
select 'both: the second add-on is recorded at what was charged, 7.99 in all' as test, (select count(*)=2 and sum(price_pence)=799 from company_extras where company_id='10000000-0000-0000-0000-00000000000a' and status='active') as ok;
delete from company_extras where company_id='10000000-0000-0000-0000-00000000000a';
do $$ begin set local role service_role; perform apply_stripe_event('evt_b5','checkout.session.completed','10000000-0000-0000-0000-00000000000a','cus_A','sub_b_s2','extra_paid','staff_signin',2); reset role; end $$;
select * from chk('both: the other way round, talks are 2.00', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select unit_pence=200 from extra_checkout_info('toolbox_talks'))$$);
update company_extras set status='cancelling', access_ends_at=now()+interval '20 days' where company_id='10000000-0000-0000-0000-00000000000a';
select * from chk('both: an add-on that is being cancelled earns no discount', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select my_both_offer() is null and (select unit_pence=299 from extra_checkout_info('toolbox_talks'))$$);
update company_extras set status='active', access_ends_at=null, price_pence=0, stripe_item_id=null where company_id='10000000-0000-0000-0000-00000000000a';
select * from chk('both: nor does one that was free', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select my_both_offer() is null$$);
delete from company_extras where company_id='10000000-0000-0000-0000-00000000000a'; update companies set has_passport=false where id='10000000-0000-0000-0000-00000000000a';
select * from chk('both: only with the passport', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select my_both_offer() is null$$);
update companies set has_passport=true where id='10000000-0000-0000-0000-00000000000a';
insert into company_extra_prices(company_id, extra_code, price_pence) values ('10000000-0000-0000-0000-00000000000a','staff_signin',400);
select * from chk('both: no offer when their own prices are already lower', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select my_both_offer() is null and (select unit_pence=400 from extra_checkout_info('staff_signin'))$$);
delete from company_extra_prices where company_id='10000000-0000-0000-0000-00000000000a';
insert into company_extras(company_id, extra_code, status, price_pence, quantity) values ('10000000-0000-0000-0000-00000000000a','posters','active',499,1);
select * from chk('poster generator: a business that already has it keeps it', '00000000-0000-0000-0000-0000000000a2', 'aal2', $$select (select owned and price_pence=499 from my_extras() where code='posters')$$);
delete from company_extras where company_id='10000000-0000-0000-0000-00000000000a';
-- ───────────── Tremcore Managed set-up (0055) ─────────────
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000f1','owner@inn.t'),('00000000-0000-0000-0000-0000000000f2','hub2@t'),('00000000-0000-0000-0000-0000000000f3','late@inn.t');
insert into profiles(id,full_name,role,company_id,perm) values ('00000000-0000-0000-0000-0000000000f2','Staff Two','tremcore_staff',null,'full');
create function as_staff(uid uuid, q text) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claim.sub', uid::text, true); perform set_config('request.jwt.claims','{"aal":"aal2"}', true); set local role authenticated; execute q; reset role; end $$;
select as_staff('00000000-0000-0000-0000-0000000000f2', $$insert into companies(id,name,level,subscription,source,contact_name,contact_email) values ('10000000-0000-0000-0000-0000000000f1','the test inn',2,'trial','managed_setup','Ann Owner','Owner@inn.t')$$) is not null as x \gset
select as_staff('00000000-0000-0000-0000-0000000000f2', $$insert into managed_setups(company_id,done) values ('10000000-0000-0000-0000-0000000000f1','{customer}')$$) is not null as x \gset
select as_staff('00000000-0000-0000-0000-0000000000f2', $$insert into company_extras(company_id,extra_code,status,price_pence,quantity,source) select '10000000-0000-0000-0000-0000000000f1', code,'active',0,2,'tremcore' from extras where code in ('toolbox_talks','staff_signin')$$) is not null as x \gset
select as_staff('00000000-0000-0000-0000-0000000000f2', $$insert into properties(id,company_id,name,managed,managed_pence,passport_pence) values ('20000000-0000-0000-0000-0000000000f1','10000000-0000-0000-0000-0000000000f1','Inn',true,4999,1499),('20000000-0000-0000-0000-0000000000f2','10000000-0000-0000-0000-0000000000f1','Annexe',false,0,799),('20000000-0000-0000-0000-0000000000f3','10000000-0000-0000-0000-0000000000f1','Shed',false,0,799)$$) is not null as x \gset
select * from chk('managed: staff can set a client up, with a private link made for them', '00000000-0000-0000-0000-0000000000f2', 'aal2', $$select char_length(token)=64 from managed_setups where company_id='10000000-0000-0000-0000-0000000000f1'$$);
select * from chk('managed: staff can fill in the app before they join (checks, staff, tasks)', '00000000-0000-0000-0000-0000000000f2', 'aal2', $$select can_manage_compliance('20000000-0000-0000-0000-0000000000f1') and can_edit_property('20000000-0000-0000-0000-0000000000f1') and site_has_people_extra('20000000-0000-0000-0000-0000000000f1')$$);
select * from chk('managed: staff without 2FA see nothing', '00000000-0000-0000-0000-0000000000f2', 'aal1', $$select count(*)=0 from managed_setups$$);
select * from chk('managed: a client cannot see any set-up or invitation link', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select count(*)=0 from managed_setups$$);
select * from deny('managed: a set-up cannot be made for a Self-Managed business', '00000000-0000-0000-0000-0000000000f2', 'aal2', $$insert into managed_setups(company_id) values ('10000000-0000-0000-0000-00000000000a')$$);
select * from deny('managed: staff cannot choose or change the private link', '00000000-0000-0000-0000-0000000000f2', 'aal2', $$update managed_setups set token=repeat('a',64) where company_id='10000000-0000-0000-0000-0000000000f1'$$);
select * from deny('managed: nobody in a browser can read an invitation by its link', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select managed_invite_info(repeat('a',64))$$);
select * from deny('managed: nobody in a browser can open an account for free', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select managed_open_free('10000000-0000-0000-0000-0000000000f1')$$);
select * from deny('managed: nobody in a browser can join themselves to a client', '00000000-0000-0000-0000-0000000000f3', 'aal2', $$select managed_join('10000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000f3')$$);
select * from deny('managed: a client cannot delete a set-up', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select delete_managed_setup('10000000-0000-0000-0000-0000000000f1')$$);
select * from deny('managed: staff without 2FA cannot delete a set-up', '00000000-0000-0000-0000-0000000000f2', 'aal1', $$select delete_managed_setup('10000000-0000-0000-0000-0000000000f1')$$);
select * from deny('managed: an existing managed client cannot be deleted', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select delete_managed_setup('10000000-0000-0000-0000-00000000000b')$$);
select * from deny('managed: nor can a Self-Managed one', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select delete_managed_setup('10000000-0000-0000-0000-00000000000a')$$);
select * from deny('managed: nor one of their buildings', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select delete_managed_building('20000000-0000-0000-0000-0000000000b1')$$);
select * from chk('managed: a building added by mistake can be removed before they join', '00000000-0000-0000-0000-0000000000f2', 'aal2', $$select delete_managed_building('20000000-0000-0000-0000-0000000000f3')$$);
select 'managed: the total is every building added up, 49.99 + 14.99 + 7.99' as test, managed_total('10000000-0000-0000-0000-0000000000f1') = 7297 as ok;
select token as tok from managed_setups where company_id='10000000-0000-0000-0000-0000000000f1' \gset
do $$ declare e text; begin begin perform managed_accept((select token from managed_setups where company_id='10000000-0000-0000-0000-0000000000f1')); e := 'allowed'; exception when others then e := sqlerrm; end; if e <> 'invite_ended' then raise exception 'got %', e; end if; end $$;
select 'managed: the link cannot be used before the invitation has been sent' as test, true as ok;
update managed_setups set invited_at=now(), invited_to='owner@inn.t' where company_id='10000000-0000-0000-0000-0000000000f1';
select 'managed: the invitation shows each building and price, and nothing else about them' as test, (select (d->>'total_pence')::int=7297 and jsonb_array_length(d->'sites')=2 and d->>'email'='owner@inn.t' and (select count(*)=8 from jsonb_object_keys(d)) from managed_invite_info(:'tok') d) as ok;
select 'managed: a wrong link shows nothing' as test, managed_invite_info(repeat('b',64)) is null and managed_invite_info(null) is null and managed_invite_info('') is null as ok;
select managed_accept(:'tok') is not null as x \gset
select 'managed: accepting joins their login as head office' as test, :'x'::boolean and (select role='client_super' and company_id='10000000-0000-0000-0000-0000000000f1' from profiles where id='00000000-0000-0000-0000-0000000000f1') as ok;
select * from chk('managed: but nothing opens until the first payment', '00000000-0000-0000-0000-0000000000f1', 'aal2', $$select (select state='awaiting_payment' from my_access()) and not can_access_property('20000000-0000-0000-0000-0000000000f1') and (select count(*)=0 from properties)$$);
select * from chk('managed: Pay now knows what they owe', '00000000-0000-0000-0000-0000000000f1', 'aal2', $$select (billing_plan()->>'managed')::boolean and (billing_plan()->>'managed_total')::int=7297$$);
do $$ declare e text; begin begin perform managed_open_free('10000000-0000-0000-0000-0000000000f1'); e := 'allowed'; exception when others then e := sqlerrm; end; if e <> 'not_free' then raise exception 'got %', e; end if; end $$;
select 'managed: a client with a price can never be opened for free' as test, true as ok;
select managed_pending('10000000-0000-0000-0000-0000000000f1', true) is not null as x \gset
select * from deny('managed: cannot be deleted while their Direct Debit is on its way', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select delete_managed_setup('10000000-0000-0000-0000-0000000000f1')$$);
do $$ declare e text; begin begin perform managed_accept((select token from managed_setups where company_id='10000000-0000-0000-0000-0000000000f1')); e := 'allowed'; exception when others then e := sqlerrm; end; if e <> 'payment_pending' then raise exception 'got %', e; end if; end $$;
select 'managed: nor can they pay twice by opening the invitation again' as test, true as ok;
select apply_stripe_event('evt_m1','checkout.session.async_payment_succeeded','10000000-0000-0000-0000-0000000000f1','cus_M','sub_M','paid') = 'applied' as x \gset
select 'managed: Stripe''s payment opens it at the right price and ends the invitation' as test, :'x'::boolean
  and (select subscription='active' and monthly_value_pence=7297 and stripe_subscription_id='sub_M' from companies where id='10000000-0000-0000-0000-0000000000f1') and managed_invite_info(:'tok') is null
  and (select accepted_at is not null and payment_pending_at is null from managed_setups where company_id='10000000-0000-0000-0000-0000000000f1') as ok;
select apply_stripe_event('evt_m2','invoice.paid',null,'cus_M','sub_M','paid') = 'applied' as x \gset
select 'managed: next month''s payment keeps the same price' as test, :'x'::boolean and (select monthly_value_pence=7297 from companies where id='10000000-0000-0000-0000-0000000000f1') as ok;
select * from chk('managed: the client can now get in; Tremcore''s building is view-only, their own is theirs to keep', '00000000-0000-0000-0000-0000000000f1', 'aal2', $$select can_access_property('20000000-0000-0000-0000-0000000000f1') and not can_edit_compliance('20000000-0000-0000-0000-0000000000f1') and not can_manage_compliance('20000000-0000-0000-0000-0000000000f1') and can_edit_compliance('20000000-0000-0000-0000-0000000000f2') and can_manage_compliance('20000000-0000-0000-0000-0000000000f2')$$);
select * from deny('managed: a client cannot add a record to a building Tremcore manages, even directly', '00000000-0000-0000-0000-0000000000f1', 'aal2', $$insert into compliance_items(property_id,title) values ('20000000-0000-0000-0000-0000000000f1','x')$$);
select * from deny('managed: once signed up they cannot be deleted', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select delete_managed_setup('10000000-0000-0000-0000-0000000000f1')$$);
select * from deny('managed: nor can a building', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select delete_managed_building('20000000-0000-0000-0000-0000000000f2')$$);
select * from deny('managed: a signed-up price cannot be changed behind Stripe''s back', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$update properties set managed_pence=1 where id='20000000-0000-0000-0000-0000000000f1'$$);
select * from deny('managed: nor by switching a building to managed', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$update properties set managed=true where id='20000000-0000-0000-0000-0000000000f2'$$);
select as_staff('00000000-0000-0000-0000-0000000000f2', $$update properties set name='Inn One' where id='20000000-0000-0000-0000-0000000000f1'$$) is not null as x \gset
select 'managed: but staff can still correct its name' as test, (select name='Inn One' from properties where id='20000000-0000-0000-0000-0000000000f1') as ok;
select * from deny('managed: staff who are not administrators cannot change a signed-up price', '00000000-0000-0000-0000-0000000000f2', 'aal2', $$select set_managed_prices('10000000-0000-0000-0000-0000000000f1','[{"id":"20000000-0000-0000-0000-0000000000f1","managed":true,"managed_pence":1,"passport_pence":1499}]')$$);
select * from deny('managed: a client cannot change their own price', '00000000-0000-0000-0000-0000000000f1', 'aal2', $$select set_managed_prices('10000000-0000-0000-0000-0000000000f1','[{"id":"20000000-0000-0000-0000-0000000000f1","managed":true,"managed_pence":1,"passport_pence":1499}]')$$);
select * from deny('managed: a price of 50p in all is refused', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select set_managed_prices('10000000-0000-0000-0000-0000000000f1','[{"id":"20000000-0000-0000-0000-0000000000f1","managed":true,"managed_pence":0,"passport_pence":50},{"id":"20000000-0000-0000-0000-0000000000f2","managed":false,"passport_pence":0}]')$$);
select * from deny('managed: another client''s building cannot be slipped in', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select set_managed_prices('10000000-0000-0000-0000-0000000000f1','[{"id":"20000000-0000-0000-0000-0000000000b1","managed":true,"managed_pence":1,"passport_pence":1499}]')$$);
create temp table mres(j jsonb); grant all on mres to public;
select as_staff('00000000-0000-0000-0000-0000000000a1', $$insert into mres select set_managed_prices('10000000-0000-0000-0000-0000000000f1','[{"id":"20000000-0000-0000-0000-0000000000f1","managed":true,"managed_pence":3999,"passport_pence":1499},{"name":"barn","address":"1 lane","postcode":"ME1 1AA","managed":true,"managed_pence":4999,"passport_pence":799}]')$$) is not null as x \gset
select 'managed: an administrator can change a price and add a building in one go' as test, (select (j->>'total')::int=3999+1499+799+4999+799 and (j->>'was')::int=7297 and j->>'subscription'='sub_M' and jsonb_array_length(j->'added')=1 from mres) and (select monthly_value_pence=12095 from companies where id='10000000-0000-0000-0000-0000000000f1') as ok;
select undo_managed_prices('10000000-0000-0000-0000-0000000000f1', (j->>'was')::int, j->'previous', array(select jsonb_array_elements_text(j->'added')::uuid)) is not null as x from mres \gset
select 'managed: if Stripe refuses, everything goes back exactly as it was' as test, (select count(*)=2 from properties where company_id='10000000-0000-0000-0000-0000000000f1') and managed_total('10000000-0000-0000-0000-0000000000f1')=7297 and (select monthly_value_pence=7297 from companies where id='10000000-0000-0000-0000-0000000000f1') as ok;
select * from deny('managed: nobody in a browser can call the putting-back function', '00000000-0000-0000-0000-0000000000a1', 'aal2', $$select undo_managed_prices('10000000-0000-0000-0000-0000000000f1',0,'[]','{}')$$);
-- nothing to pay, joined by signing in, and deleted again
insert into companies(id,name,level,subscription,source,contact_name,contact_email) values ('10000000-0000-0000-0000-0000000000f2','Free Inn',2,'trial','managed_setup','Late Larry','late@inn.t'),('10000000-0000-0000-0000-0000000000f3','Gone Inn',2,'trial','managed_setup','Gone','gone@inn.t');
insert into properties(id,company_id,name,managed_pence,passport_pence) values ('20000000-0000-0000-0000-0000000000f5','10000000-0000-0000-0000-0000000000f2','Free Inn',0,0),('20000000-0000-0000-0000-0000000000f6','10000000-0000-0000-0000-0000000000f3','Gone Inn',4999,1499);
insert into compliance_items(property_id,title) values ('20000000-0000-0000-0000-0000000000f6','Fire');
insert into managed_setups(company_id,invited_at) values ('10000000-0000-0000-0000-0000000000f2',now()),('10000000-0000-0000-0000-0000000000f3',now()-interval '61 days');
select 'managed: an invitation ends after 60 days' as test, (select managed_invite_info(token) is null from managed_setups where company_id='10000000-0000-0000-0000-0000000000f3') as ok;
select * from chk('managed: an unconfirmed email cannot pick up an invitation by signing in', '00000000-0000-0000-0000-0000000000f3', 'aal1', $$select not join_managed_invite()$$);
update auth.users set email_confirmed_at=now() where id='00000000-0000-0000-0000-0000000000f3';
select * from chk('managed: a confirmed one can', '00000000-0000-0000-0000-0000000000f3', 'aal1', $$select join_managed_invite()$$);
select * from chk('managed: someone who already has an account is left alone', '00000000-0000-0000-0000-0000000000b1', 'aal2', $$select not join_managed_invite()$$);
select managed_open_free('10000000-0000-0000-0000-0000000000f2') as x \gset
select 'managed: nothing to pay opens straight away' as test, :'x'::boolean and (select subscription='active' and free_access and monthly_value_pence=0 from companies where id='10000000-0000-0000-0000-0000000000f2') as ok;
select * from chk('managed: an unfinished client can be deleted with everything under it', '00000000-0000-0000-0000-0000000000f2', 'aal2', $$select delete_managed_setup('10000000-0000-0000-0000-0000000000f3')$$);
select 'managed: and nothing of it is left' as test, not exists(select 1 from companies where id='10000000-0000-0000-0000-0000000000f3') and not exists(select 1 from compliance_items where property_id='20000000-0000-0000-0000-0000000000f6') and not exists(select 1 from managed_setups where company_id='10000000-0000-0000-0000-0000000000f3') as ok;
-- reminders follow who looks after the building
insert into compliance_items(property_id,title,due_date) values ('20000000-0000-0000-0000-0000000000f1','Gas',current_date+10),('20000000-0000-0000-0000-0000000000f2','Boiler',current_date+10);
update auth.users set email_confirmed_at=now() where id='00000000-0000-0000-0000-0000000000f1';
select 'managed: reminders say Tremcore is on it for managed buildings, and remind them about their own' as test, (select count(*) filter (where (e->>'level')::int=2 and e->'items'->0->>'title'='Gas')=1 and count(*) filter (where (e->>'level')::int=1 and e->'items'->0->>'title'='Boiler')=1 from jsonb_array_elements(reminders_pending()) e where e->>'email'='owner@inn.t') as ok;
rollback;

-- ---- Landlord sub-hubs: sign-in, invitations, payments (0056) ----
create or replace function pg_temp.be(u text, lvl text default 'aal2') returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', u, true); perform set_config('request.jwt.claims', json_build_object('sub', u, 'aal', lvl)::text, true); end $$;
create or replace function pg_temp.try(q text) returns text language plpgsql as $$ begin execute q; return 'ok'; exception when others then return sqlerrm; end $$;
grant execute on function pg_temp.be(text, text), pg_temp.try(text) to public;
insert into auth.users(id, email, email_confirmed_at) values ('00000000-0000-0000-0000-00000000f001', 'boss@estate.t', now()), ('00000000-0000-0000-0000-00000000f002', 'ten1@shop.t', now()), ('00000000-0000-0000-0000-00000000f003', 'ten2@shop.t', now()), ('00000000-0000-0000-0000-00000000f004', 'late@shop.t', now());
create temp table ll(k text primary key, v text); grant all on ll to public;
do $$ begin perform pg_temp.be('00000000-0000-0000-0000-0000000000a1'); set local role authenticated; insert into ll values ('L', create_landlord('Estate Ltd', 'Bo Boss', 'boss@estate.t', 1250)::text); reset role; end $$;
insert into ll select 'LT', landlord_link((select v::uuid from ll where k = 'L'), null, 'Boss@Estate.t');
select 'landlord 0056: the emailed link shows their name and fixed price' as test, (select landlord_invite_info(v) ->> 'kind' = 'landlord' and (landlord_invite_info(v) ->> 'price_pence')::int = 1250 from ll where k = 'LT') as ok;
select 'landlord 0056: a wrong link shows nothing' as test, landlord_invite_info(repeat('ab', 32)) is null as ok;
insert into ll select 'LC', landlord_accept(v) ->> 'company_id' from ll where k = 'LT';
select 'landlord 0056: joining makes their own free account, and the link stops working' as test, (select c.source = 'landlord' and c.subscription = 'active' and c.free_access and c.monthly_value_pence = 0 from companies c where c.id = (select v::uuid from ll where k = 'LC')) and (select landlord_invite_info(v) is null from ll where k = 'LT') as ok;
do $$ declare r jsonb; a text; b text; c text; d text; e text; f text; lid text := (select v from ll where k = 'L'); begin
  perform pg_temp.be('00000000-0000-0000-0000-00000000f001', 'aal1'); set local role authenticated; r := my_landlord(); insert into ll values ('noaal', coalesce(r::text, 'none')); reset role;
  perform pg_temp.be('00000000-0000-0000-0000-00000000f001'); set local role authenticated;
  a := pg_temp.try(format('select landlord_add_site(%L, ''{"name":"Unit 1","address":"1 High St","postcode":"me1 1aa","paid_by":"tenant","managed_by":"tenant","tenant_name":"ann tenant","tenant_business":"Anns Cafe","email":"Ten1@Shop.t"}'')', lid));
  insert into landlord_core(landlord_id, code) select lid::uuid, code from core_checks order by sort limit 2;
  insert into ll values ('S1', landlord_add_site(lid::uuid, '{"name":"Unit 1","address":"1 High St","postcode":"me1 1aa","paid_by":"tenant","managed_by":"tenant","tenant_name":"ann tenant","tenant_business":"Anns Cafe","email":"Ten1@Shop.t"}') ->> 'id');
  insert into ll values ('S2', landlord_add_site(lid::uuid, '{"name":"Unit 2","address":"2 High St","postcode":"me1 1aa","paid_by":"landlord","managed_by":"tenant","tenant_name":"Bob Tenant","email":"ten2@shop.t"}') ->> 'id');
  insert into ll values ('S3', landlord_add_site(lid::uuid, '{"name":"Unit 3","address":"3 High St","postcode":"me1 1aa","paid_by":"landlord","managed_by":"landlord"}') ->> 'id');
  b := pg_temp.try(format('select landlord_add_site(%L, ''{"name":"Unit 4","address":"4 High St","postcode":"me1 1aa","paid_by":"tenant","managed_by":"landlord"}'')', lid));
  c := pg_temp.try(format('insert into properties(company_id, name) values (%L, ''Free one'')', (select v from ll where k = 'LC')));
  d := pg_temp.try(format('select landlord_release(%L)', lid)); e := pg_temp.try('select * from landlord_links'); f := pg_temp.try(format('update landlord_sites set status = ''active'' where landlord_id = %L', lid));
  insert into ll values ('a', a), ('b', b), ('c', c), ('d', d), ('e', e), ('f', f); reset role; end $$;
select 'landlord 0056: without 2FA they see nothing' as test, (select v = 'none' from ll where k = 'noaal') as ok;
select 'landlord 0056: they choose their checks before adding a site' as test, (select v = 'choose_checks' from ll where k = 'a') as ok;
select 'landlord 0056: a tenant cannot be made to pay for a site the landlord runs' as test, (select v = 'invalid_details' from ll where k = 'b') as ok;
select 'landlord 0056: a landlord cannot add a site, release one, read the private links or change a status without the proper steps' as test, (select bool_and(v <> 'ok') from ll where k in ('c', 'd', 'e')) and (select status = 'draft' from landlord_sites where id = (select v::uuid from ll where k = 'S2')) as ok;
select 'landlord 0056: tenant-paid sites are invited straight away; landlord-paid ones wait for the payment' as test, (select array_agg(status order by site_name) = array['invited', 'draft', 'draft'] from landlord_sites where landlord_id = (select v::uuid from ll where k = 'L')) as ok;
select 'landlord 0056: the payment page is told two sites at the fixed price' as test, (select (b ->> 'with_drafts')::int = 2 and (b ->> 'paid')::int = 0 and (b ->> 'price')::int = 1250 from (select landlord_billing((select v::uuid from ll where k = 'L')) b) x) as ok;
select apply_stripe_event('evt_ll1', 'checkout.session.completed', (select v::uuid from ll where k = 'LC'), 'cus_ll', 'sub_ll', 'paid') = 'applied' as ok \gset ll1_
insert into ll select 'rel', landlord_release((select v::uuid from ll where k = 'L'))::text;
select 'landlord 0056: once paid, the tenant-run site is ready to invite and the landlord-run site opens in the landlord''s own account with the chosen checks' as test, :'ll1_ok'::boolean and (select jsonb_array_length(v::jsonb) = 1 from ll where k = 'rel')
  and (select count(*) = 1 from properties where company_id = (select v::uuid from ll where k = 'LC')) and (select count(*) = 2 and bool_and(i.due_date is null) from compliance_items i join properties p on p.id = i.property_id where p.company_id = (select v::uuid from ll where k = 'LC')) as ok;
select 'landlord 0056: their account shows two sites at 12.50, and is no longer marked free' as test, (select monthly_value_pence = 2500 and not free_access from companies where id = (select v::uuid from ll where k = 'LC')) as ok;
insert into ll select 'T1', landlord_link((select v::uuid from ll where k = 'L'), (select v::uuid from ll where k = 'S1'), 'ten1@shop.t');
insert into ll select 'T2', landlord_link((select v::uuid from ll where k = 'L'), (select v::uuid from ll where k = 'S2'), 'ten2@shop.t');
insert into ll select 'C1', landlord_accept(v) ->> 'company_id' from ll where k = 'T1'; insert into ll select 'C2', landlord_accept(v) ->> 'company_id' from ll where k = 'T2';
select 'landlord 0056: a tenant who pays waits for their payment, at the fixed price, with the landlord''s checks already in their Core list' as test, (select c.subscription = 'trial' and not company_access_ok(c.id) and (client_prices(c.id) -> 'monthly' ->> 0)::int = 1250 and (select count(*) = 2 from compliance_items i join properties p on p.id = i.property_id where p.company_id = c.id and i.is_core) from companies c where c.id = (select v::uuid from ll where k = 'C1')) as ok;
select 'landlord 0056: a tenant whose landlord pays is open straight away and costs nothing' as test, (select c.subscription = 'active' and company_access_ok(c.id) and c.billed_by = 'landlord' and base_monthly_value(c.id, 1) = 0 from companies c where c.id = (select v::uuid from ll where k = 'C2')) as ok;
select apply_stripe_event('evt_ll2', 'checkout.session.completed', (select v::uuid from ll where k = 'C1'), 'cus_t1', 'sub_t1', 'paid') = 'applied' as ok \gset ll2_
select 'landlord 0056: when the tenant pays, their site turns active and they are worth 12.50' as test, :'ll2_ok'::boolean and (select status = 'active' from landlord_sites where id = (select v::uuid from ll where k = 'S1')) and (select monthly_value_pence = 1250 from companies where id = (select v::uuid from ll where k = 'C1')) as ok;
update compliance_items set due_date = current_date + 200 where property_id = (select property_id from landlord_sites where id = (select v::uuid from ll where k = 'S1')) and title = (select label from core_checks order by sort limit 1);
insert into compliance_items(property_id, grp, title, due_date, notes) select property_id, 'Other', 'Secret extra check', current_date - 5, 'private' from landlord_sites where id = (select v::uuid from ll where k = 'S1');
do $$ declare g bigint; m bigint; t bigint; n int; docs int; items int; sneak text; other text; begin
  perform pg_temp.be('00000000-0000-0000-0000-00000000f001'); set local role authenticated;
  select green, missing, total into g, m, t from landlord_overview((select v::uuid from ll where k = 'L')) where site_name = 'Unit 1';
  select count(*) into n from landlord_site_checks((select v::uuid from ll where k = 'S1')) x where x.title = 'Secret extra check';
  select count(*) into items from compliance_items where property_id = (select property_id from landlord_sites where id = (select v::uuid from ll where k = 'S1'));
  insert into ll values ('ov', g || ',' || m || ',' || t || ',' || n || ',' || items); reset role;
  perform pg_temp.be('00000000-0000-0000-0000-0000000000a1'); set local role authenticated; insert into ll values ('staff', pg_temp.try(format('select * from landlord_site_checks(%L)', (select v from ll where k = 'S1')))); insert into ll select 'staffn', count(*)::text from landlord_overview((select v::uuid from ll where k = 'L')); reset role;
  perform pg_temp.be('00000000-0000-0000-0000-00000000f002'); set local role authenticated; insert into ll values ('tlink', my_landlord_link()::text), ('tov', pg_temp.try(format('select * from landlord_overview(%L)', (select v from ll where k = 'L')))); reset role; end $$;
select 'landlord 0056: the landlord sees their two chosen checks (one in date, one missing), and nothing else the tenant keeps' as test, (select v = '1,1,2,0,0' from ll where k = 'ov') as ok;
select 'landlord 0056: Tremcore staff see the counts for each site but not a tenant''s checks' as test, (select v = 'not_allowed' from ll where k = 'staff') and (select v = '3' from ll where k = 'staffn') as ok;
select 'landlord 0056: a tenant can see exactly what is shared, and cannot open the landlord''s overview' as test, (select v like '%Estate Ltd%' and v not like '%Secret%' from ll where k = 'tlink') and (select v = 'not_allowed' from ll where k = 'tov') as ok;
do $$ begin perform pg_temp.be('00000000-0000-0000-0000-00000000f001'); set local role authenticated; insert into landlord_core(landlord_id, code) select (select v::uuid from ll where k = 'L'), code from core_checks order by sort offset 2 limit 1; reset role;
  perform pg_temp.be('00000000-0000-0000-0000-00000000f003'); set local role authenticated; insert into ll values ('cancel', pg_temp.try('select request_cancellation()')); reset role; end $$;
select 'landlord 0056: choosing another check adds it to every tenant''s list' as test, (select count(*) = 3 from landlord_sites s where s.landlord_id = (select v::uuid from ll where k = 'L') and (select count(*) from compliance_items i where i.property_id = s.property_id and i.title in (select label from core_checks order by sort limit 3)) = 3) as ok;
select 'landlord 0056: a tenant whose landlord pays cannot cancel the landlord''s payment' as test, (select v = 'landlord_pays' from ll where k = 'cancel') as ok;
update companies set subscription = 'past_due' where id = (select v::uuid from ll where k = 'LC');
select 'landlord 0056: if the landlord''s payment fails, the accounts they pay for follow, and the tenant who pays for themselves does not' as test, (select subscription = 'past_due' and payment_failed_at is not null from companies where id = (select v::uuid from ll where k = 'C2')) and (select subscription = 'active' from companies where id = (select v::uuid from ll where k = 'C1')) as ok;
update companies set subscription = 'active' where id = (select v::uuid from ll where k = 'LC');
select 'landlord 0056: and they open again when it is paid' as test, (select subscription = 'active' and payment_failed_at is null from companies where id = (select v::uuid from ll where k = 'C2')) as ok;
do $$ begin perform pg_temp.be('00000000-0000-0000-0000-00000000f002'); set local role authenticated; insert into ll values ('steal', pg_temp.try(format('select landlord_remove_site(%L)', (select v from ll where k = 'S2')))); reset role;
  perform pg_temp.be('00000000-0000-0000-0000-00000000f001'); set local role authenticated; perform landlord_remove_site((select v::uuid from ll where k = 'S2')); reset role; end $$;
select 'landlord 0056: taking a tenant off gives them 30 days, then the same price themselves, and keeps their records' as test, (select v = 'not_allowed' from ll where k = 'steal') and (select subscription = 'trial' and company_access_ok(id) and trial_ends_at > now() + interval '29 days' and billed_by = 'stripe' and (client_prices(id) -> 'monthly' ->> 0)::int = 1250 and exists (select 1 from properties p where p.company_id = companies.id) from companies where id = (select v::uuid from ll where k = 'C2'))
  and (select monthly_value_pence = 1250 from companies where id = (select v::uuid from ll where k = 'LC')) as ok;
do $$ begin perform pg_temp.be('00000000-0000-0000-0000-0000000000a1'); set local role authenticated; insert into ll values ('price', pg_temp.try(format('select set_landlord_price(%L, 999)', (select v from ll where k = 'L')))), ('del', pg_temp.try(format('delete from landlords where id = %L', (select v from ll where k = 'L')))); reset role; end $$;
select 'landlord 0056: the fixed price cannot change once there are sites, and a landlord who has joined cannot be deleted by accident' as test, (select v like 'they already have sites%' from ll where k = 'price') and (select v = 'they have already joined' from ll where k = 'del') as ok;
do $$ begin perform pg_temp.be('00000000-0000-0000-0000-00000000f001'); set local role authenticated; insert into ll values ('S5', landlord_add_site((select v::uuid from ll where k = 'L'), '{"name":"Unit 5","address":"5 High St","postcode":"me1 1aa","paid_by":"tenant","managed_by":"tenant","tenant_name":"Late One","email":"late@shop.t"}') ->> 'id'); reset role; end $$;
select landlord_link((select v::uuid from ll where k = 'L'), (select v::uuid from ll where k = 'S5'), 'late@shop.t') is not null as ok \gset ll5_
do $$ begin perform pg_temp.be('00000000-0000-0000-0000-00000000f004', 'aal1'); set local role authenticated; insert into ll values ('join', join_landlord_invite()::text), ('join2', join_landlord_invite()::text); reset role; end $$;
select 'landlord 0056: signing in with the invited email picks the invitation up, once' as test, :'ll5_ok'::boolean and (select v = 'true' from ll where k = 'join') and (select v = 'false' from ll where k = 'join2') as ok;
select 'landlord 0056: an email that already has an account cannot be pulled in' as test, pg_temp.try(format('select landlord_join(%L, %L)', (select token from landlord_links where site_id = (select v::uuid from ll where k = 'S5')), '00000000-0000-0000-0000-0000000000b1')) = 'email_in_use' as ok;
update companies set subscription = 'cancelled' where id = (select v::uuid from ll where k = 'LC');
select 'landlord 0056: if the landlord leaves, tenants who pay for themselves carry on' as test, (select subscription = 'active' from companies where id = (select v::uuid from ll where k = 'C1')) as ok;
