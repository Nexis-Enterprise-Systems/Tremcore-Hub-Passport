-- Self-service account deletion, required by Apple's App Review guidelines wherever an app lets someone create
-- an account (Guideline 5.1.1(v)). Head-office user only, same as requesting cancellation (migration 0007), which
-- this reuses: it ends access immediately (not the usual month's notice), stops Stripe from billing again if the
-- server's own follow-up call succeeds, and schedules the account for the same 14-day data removal cancellation
-- already uses. Every login on the account is switched off straight away, so the account is genuinely
-- inaccessible the moment this runs, not just "pending" until the data is actually removed later.
create or replace function request_account_deletion() returns timestamptz
language plpgsql security definer set search_path = public as $$
declare cid uuid := my_company(); c companies; endt timestamptz;
begin
  if cid is null or not is_client_super() then raise exception 'not_allowed' using errcode = '42501'; end if;
  if not mfa_ok() then raise exception 'mfa_required' using errcode = '42501'; end if;
  select * into c from companies where id = cid;
  if not company_access_ok(cid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  endt := now();
  update companies set cancel_requested_at = now(), access_ends_at = endt, subscription = 'cancelled',
         delete_after = endt + make_interval(days => setting_int('data_removal_days_after_end', 14))
   where id = cid;
  update profiles set active = false where company_id = cid;
  return endt;
end $$;
revoke all on function request_account_deletion() from public, anon;
grant execute on function request_account_deletion() to authenticated;

-- Who to charge, for the server's follow-up Stripe call — identical shape to my_billing_link (migration 0007),
-- kept separate so a future change to one does not silently change the other's permission check.
create or replace function my_deletion_billing() returns table (billed_by text, stripe_subscription_id text)
language plpgsql stable security definer set search_path = public as $$
declare cid uuid := my_company();
begin
  if cid is null or not is_client_super() or not mfa_ok() or not company_access_ok(cid) then raise exception 'not_allowed' using errcode = '42501'; end if;
  return query select c.billed_by, c.stripe_subscription_id from companies c where c.id = cid;
end $$;
revoke all on function my_deletion_billing() from public, anon;
grant execute on function my_deletion_billing() to authenticated;

comment on function request_account_deletion() is 'Apple Guideline 5.1.1(v): in-app account deletion. Ends access now, schedules deletion with delete_after (14 days), and deactivates every login on the account. The actual data purge once delete_after has passed is not yet built (pre-existing gap, same one the 14-day promise in the privacy page already describes) — flagged separately, not part of this migration.';
