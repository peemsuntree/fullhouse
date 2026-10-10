-- Grants, column privileges and row-level security. Idempotent.
--
-- DB role per app role:
--   fh_founder     everything (company-wide finance stays with founders)
--   fh_accountant  read-only finance (CSV exports)
--   fh_pic         roster (no ID/tax/bank), their venues' nights/shortlists/bookings/rates
--   fh_venue       own venue only — owner / manager (venue role in app.venue_role)
--   fh_door        own venue's door list only — front of house, no prices
--   fh_kol         own profile, payee details, bookings, pay
--
-- Venues never see net pay, margin or another venue's price: those columns are
-- simply not granted to fh_venue / fh_door. People data reaches venues only
-- through the venue_person_cards view (venues always see the IG handle — Peem, 10 Oct 2026).

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'fh_door') then create role fh_door nologin; end if;
end $$;
grant fh_door to fh_app;
grant usage on schema public to fh_door;

-- reset
do $$
declare r record;
begin
  for r in select schemaname, tablename, policyname from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('revoke all on %I from fh_founder, fh_pic, fh_venue, fh_door, fh_kol, fh_accountant, fh_app', r.tablename);
    execute format('alter table %I enable row level security', r.tablename);
    execute format('grant select, insert, update, delete on %I to fh_system', r.tablename);
  end loop;
end $$;

grant usage, select on all sequences in schema public to fh_founder, fh_pic, fh_venue, fh_door, fh_kol, fh_accountant, fh_system;

-- drizzle bookkeeping table is not app data
alter table if exists __drizzle_migrations disable row level security;

/* ───────────── founder: everything, no hard deletes ───────────── */
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' and tablename not like '\_\_%' loop
    execute format('grant select, insert, update on %I to fh_founder', r.tablename);
    execute format('create policy founder_all on %I to fh_founder using (true) with check (true)', r.tablename);
  end loop;
end $$;
revoke insert, update on change_log from fh_founder;
grant delete on holidays, group_guests, venue_slot_patterns to fh_founder;

/* ───────────── shared: settings, holidays, notifications, access log ───────────── */
grant select on settings, holidays to fh_pic, fh_venue, fh_door, fh_kol, fh_accountant;
create policy all_read on settings for select to fh_pic, fh_venue, fh_door, fh_kol, fh_accountant using (true);
create policy all_read on holidays for select to fh_pic, fh_venue, fh_door, fh_kol, fh_accountant using (true);

grant select, update (read_at) on notifications to fh_pic, fh_venue, fh_door, fh_kol, fh_accountant;
create policy own_rows on notifications to fh_pic, fh_venue, fh_door, fh_kol, fh_accountant
  using (user_id = app.uid()) with check (user_id = app.uid());

grant insert on access_log to fh_pic, fh_venue, fh_door, fh_kol, fh_accountant;
create policy own_insert on access_log for insert to fh_pic, fh_venue, fh_door, fh_kol, fh_accountant
  with check (user_id = app.uid());

/* ───────────── accountant: read-only finance ───────────── */
grant select on invoices, invoice_lines, receipts, venue_wht_certs, venue_credits, payouts, payout_lines, payments,
  wht_certificates, expenses, venues to fh_accountant;
grant select (id, nickname, ig_handle) on people to fh_accountant;
do $$
declare t text;
begin
  foreach t in array array['invoices','invoice_lines','receipts','venue_wht_certs','venue_credits','payouts','payout_lines',
                           'payments','wht_certificates','expenses','venues','people'] loop
    execute format('create policy accountant_read on %I for select to fh_accountant using (true)', t);
  end loop;
end $$;

/* ───────────── PIC ───────────── */
grant select (id, email, name, role, also_pic, status, venue_id, venue_role, person_id, phone, line_user_id, last_sign_in_at, created_at, deleted_at)
  on users to fh_pic;
create policy pic_read on users for select to fh_pic using (true);
grant update (name, phone, locale) on users to fh_pic;
create policy pic_self on users for update to fh_pic using (id = app.uid()) with check (id = app.uid());

grant select on people to fh_pic;
grant insert (id, ig_handle, nickname, lists, type, subtype, gender, followers, followers_checked_at, tiktok, area,
              phone, email, birth_year, status, pic_user_id, remarks, created_by) on people to fh_pic;
grant update (ig_handle, nickname, lists, type, subtype, gender, followers, followers_checked_at, tiktok, area,
              phone, email, birth_year, status, pic_user_id, remarks) on people to fh_pic;
create policy pic_read on people for select to fh_pic using (true);
create policy pic_insert on people for insert to fh_pic with check (status <> 'blacklisted');
-- PICs never write blacklist status directly: blacklisting goes through the domain (founders + PICs), lifting is founders only
create policy pic_update on people for update to fh_pic using (status <> 'blacklisted') with check (status <> 'blacklisted');

grant select, insert, update on person_photos to fh_pic;
create policy pic_all on person_photos to fh_pic using (true) with check (true);
grant select on consents to fh_pic;
create policy pic_read on consents for select to fh_pic using (true);

grant select on venues, venue_contacts, venue_slot_patterns, venue_blocks, tiers to fh_pic;
create policy pic_read on venues for select to fh_pic using (true);
create policy pic_read on venue_contacts for select to fh_pic using (true);
create policy pic_read on venue_slot_patterns for select to fh_pic using (true);
create policy pic_read on venue_blocks for select to fh_pic using (true);
create policy pic_read on tiers for select to fh_pic using (true);

grant select, insert on rates to fh_pic;
create policy pic_own_venues on rates to fh_pic
  using (venue_id in (select app.pic_venues())) with check (venue_id in (select app.pic_venues()));

grant select, insert, update on venue_nights to fh_pic;
create policy pic_read on venue_nights for select to fh_pic using (true);
create policy pic_write on venue_nights for insert to fh_pic with check (venue_id in (select app.pic_venues()));
create policy pic_update on venue_nights for update to fh_pic using (venue_id in (select app.pic_venues()));

grant select, insert, update on shortlists, shortlist_items, night_applications to fh_pic;
create policy pic_own_venues on shortlists to fh_pic
  using (venue_night_id in (select id from venue_nights where venue_id in (select app.pic_venues())))
  with check (venue_night_id in (select id from venue_nights where venue_id in (select app.pic_venues())));
create policy pic_own_venues on shortlist_items to fh_pic
  using (shortlist_id in (select s.id from shortlists s join venue_nights n on n.id = s.venue_night_id where n.venue_id in (select app.pic_venues())))
  with check (shortlist_id in (select s.id from shortlists s join venue_nights n on n.id = s.venue_night_id where n.venue_id in (select app.pic_venues())));
create policy pic_own_venues on night_applications to fh_pic
  using (venue_night_id in (select id from venue_nights where venue_id in (select app.pic_venues())))
  with check (venue_night_id in (select id from venue_nights where venue_id in (select app.pic_venues())));

grant select, insert, update on group_guests to fh_pic;
create policy pic_all on group_guests to fh_pic using (true) with check (true);

grant select, insert, update on bookings to fh_pic;
create policy pic_own_venues on bookings to fh_pic
  using (venue_id in (select app.pic_venues()) or pic_user_id = app.uid())
  with check (venue_id in (select app.pic_venues()) or pic_user_id = app.uid());
-- rotation history ("last here", rest days) needs every venue's attended dates
create policy pic_history on bookings for select to fh_pic using (status in ('attended','requested','confirmed'));

grant select on content_posts to fh_pic;
create policy pic_read on content_posts for select to fh_pic using (true);

grant select, insert on incidents to fh_pic;
create policy pic_read on incidents for select to fh_pic using (true);
create policy pic_insert on incidents for insert to fh_pic with check (created_by = app.uid());

grant select on change_log to fh_pic;
create policy pic_history on change_log for select to fh_pic
  using (table_name in ('people','person_photos','bookings','rates','shortlist_items','venue_nights','incidents','night_applications'));

/* ───────────── venue (owner / manager) ───────────── */
grant select (id, email, name, role, status, venue_id, venue_role, last_sign_in_at, created_at, deleted_at) on users to fh_venue, fh_door;
create policy venue_team on users for select to fh_venue using (venue_id = app.vid() or id = app.uid());
create policy door_self on users for select to fh_door using (id = app.uid());
grant update (name, status, venue_role, deleted_at) on users to fh_venue;
create policy venue_owner_manage on users for update to fh_venue
  using (venue_id = app.vid() and app.vrole() = 'owner') with check (venue_id = app.vid());
grant update (name, phone, locale) on users to fh_door;
create policy door_self_update on users for update to fh_door using (id = app.uid()) with check (id = app.uid());

grant select, insert, update (revoked_at) on invites to fh_venue;
create policy venue_owner_invites on invites to fh_venue
  using (venue_id = app.vid() and app.vrole() = 'owner')
  with check (venue_id = app.vid() and app.vrole() = 'owner' and role = 'venue');

grant select (id, name, legal_name, legal_name_th, address, tax_id, branch, area, type, capacity, open_nights,
              default_check_in, default_check_out, pic_user_id, line_group, maps_url, ig_handle, weekly_budget,
              unspent_policy, billing_mode, terms_days, withholds_wht)
  on venues to fh_venue;
grant select (id, name, area, address, default_check_in, default_check_out, pic_user_id) on venues to fh_door;
create policy own_venue on venues for select to fh_venue, fh_door using (id = app.vid());

-- PIC contact on venue screens
create policy venue_pic on users for select to fh_venue, fh_door
  using (id in (select pic_user_id from venues where id = app.vid()) or id in (select pic_user_id from bookings where venue_id = app.vid()));
grant select (phone) on users to fh_venue, fh_door;

grant select, insert, update, delete on venue_slot_patterns to fh_venue;
create policy own_venue_read on venue_slot_patterns for select to fh_venue using (venue_id = app.vid());
create policy own_venue_write on venue_slot_patterns for all to fh_venue
  using (venue_id = app.vid() and app.vrole() in ('owner','manager'))
  with check (venue_id = app.vid() and app.vrole() in ('owner','manager'));

grant select on venue_nights to fh_venue, fh_door;
grant insert (venue_id, night, open_slots, closed, manual, set_by, set_at, check_in, check_out, dress_code, notes, tag_handles)
  on venue_nights to fh_venue;
grant update (open_slots, closed, manual, set_by, set_at, check_in, check_out, dress_code, notes, tag_handles)
  on venue_nights to fh_venue;
create policy own_venue_read on venue_nights for select to fh_venue, fh_door using (venue_id = app.vid());
create policy own_venue_insert on venue_nights for insert to fh_venue
  with check (venue_id = app.vid() and app.vrole() in ('owner','manager'));
create policy own_venue_update on venue_nights for update to fh_venue
  using (venue_id = app.vid() and app.vrole() in ('owner','manager'));

grant select (id, venue_night_id, status, published_at, venue_confirmed_at) on shortlists to fh_venue;
create policy own_published on shortlists for select to fh_venue using (id in (select app.venue_shortlists()));

grant select (id, shortlist_id, person_id, venue_price, sort_position, note, pax, source, decision, pass_reason,
              pass_note, decided_at, removed_at, created_at)
  on shortlist_items to fh_venue;
grant update (decision, pass_reason, pass_note, decided_by, decided_at) on shortlist_items to fh_venue;
create policy own_published on shortlist_items for select to fh_venue
  using (shortlist_id in (select app.venue_shortlists()));
create policy own_decide on shortlist_items for update to fh_venue
  using (shortlist_id in (select app.venue_shortlists()) and app.vrole() in ('owner','manager') and decision is distinct from 'sent')
  with check (decision is distinct from 'sent');

grant select (id, night, venue_id, venue_night_id, person_id, shortlist_item_id, source, pax, status, status_reason,
              venue_price, requested_at, confirmed_at, cancelled_at, arrival_at, exit_at, late, left_early,
              venue_mark, no_entry_reason, no_entry_note, venue_rating, venue_comment, rated_at, created_at, updated_at,
              pic_user_id)
  on bookings to fh_venue;
grant update (venue_rating, venue_comment, rated_by, rated_at) on bookings to fh_venue;
create policy own_venue on bookings for select to fh_venue using (venue_id = app.vid());
create policy own_venue_rate on bookings for update to fh_venue
  using (venue_id = app.vid() and app.vrole() in ('owner','manager'))
  with check (venue_id = app.vid());

grant select (id, night, venue_id, venue_night_id, person_id, source, pax, status, arrival_at, exit_at, late,
              left_early, venue_mark, no_entry_reason, created_at, updated_at, pic_user_id)
  on bookings to fh_door;
create policy door_list on bookings for select to fh_door
  using (venue_id = app.vid() and status in ('confirmed','attended','no_show','no_entry','disputed')
         and night between current_date - 1 and current_date + 1);

create or replace function app.venue_visible_applications() returns setof uuid
language sql stable security definer set search_path = public as $$
  select i.night_application_id from shortlist_items i
  where i.night_application_id is not null and i.removed_at is null
    and i.shortlist_id in (select app.venue_shortlists())
$$;
grant select on group_guests to fh_venue, fh_door;
create policy own_venue on group_guests for select to fh_venue, fh_door using (
  booking_id in (select id from bookings where venue_id = app.vid())
  or night_application_id in (select app.venue_visible_applications()));

grant select on content_posts to fh_venue;
create policy own_venue on content_posts for select to fh_venue
  using (booking_id in (select id from bookings where venue_id = app.vid()));

grant select on invoices, invoice_lines, receipts to fh_venue;
create policy own_issued on invoices for select to fh_venue using (venue_id = app.vid() and status <> 'draft');
create policy own_issued on invoice_lines for select to fh_venue
  using (invoice_id in (select id from invoices where venue_id = app.vid() and status <> 'draft'));
create policy own_issued on receipts for select to fh_venue
  using (invoice_id in (select id from invoices where venue_id = app.vid()));

grant select, insert, update (file_id, received_at, uploaded_by) on venue_wht_certs to fh_venue;
create policy own_venue on venue_wht_certs to fh_venue using (venue_id = app.vid()) with check (venue_id = app.vid());

grant select on venue_credits to fh_venue;
create policy own_venue on venue_credits for select to fh_venue using (venue_id = app.vid());

grant select on venue_blocks to fh_venue;
grant insert (venue_id, person_id, source, note, shortlist_item_id, booking_id, created_by) on venue_blocks to fh_venue, fh_door;
create policy own_venue on venue_blocks for select to fh_venue using (venue_id = app.vid());
create policy own_venue_insert on venue_blocks for insert to fh_venue, fh_door with check (venue_id = app.vid());

/* ───────────── KOL ───────────── */
grant select (id, email, name, role, status, person_id, phone, locale, line_user_id) on users to fh_kol;
grant update (name, phone, locale) on users to fh_kol;
create policy kol_self on users for update to fh_kol using (id = app.uid()) with check (id = app.uid());
create policy kol_read on users for select to fh_kol using (
  id = app.uid()
  or id in (select pic_user_id from people where id = app.pid())
  or id in (select pic_user_id from bookings where person_id = app.pid()));

grant select (id, ig_handle, nickname, lists, type, subtype, gender, followers, followers_checked_at, tiktok, area,
              phone, email, birth_year, status, pic_user_id, verified_20, onboarding_status, onboarding_step, created_at)
  on people to fh_kol;
grant update (nickname, gender, tiktok, area, phone, email, birth_year, verified_20, onboarding_status, onboarding_step)
  on people to fh_kol;
create policy kol_self on people to fh_kol using (id = app.pid()) with check (id = app.pid() and status <> 'blacklisted');

grant select, insert, update on person_photos to fh_kol;
create policy kol_self on person_photos to fh_kol using (person_id = app.pid()) with check (person_id = app.pid());

grant select, insert, update on payees to fh_kol;
revoke update (needs_review, reviewed_by, reviewed_at) on payees from fh_kol;
create policy kol_self on payees to fh_kol using (person_id = app.pid()) with check (person_id = app.pid());

grant select, insert on consents to fh_kol;
create policy kol_self on consents to fh_kol using (person_id = app.pid()) with check (person_id = app.pid());

grant select, insert, update on join_applications to fh_kol;
revoke update (status, match_flags, internal_note, decided_by, decided_at, person_id, pic_user_id, reapply_after) on join_applications from fh_kol;
revoke select (internal_note, match_flags, id_number_hash) on join_applications from fh_kol;
create policy kol_own on join_applications for select to fh_kol using (user_id = app.uid());
create policy kol_insert on join_applications for insert to fh_kol with check (user_id = app.uid() and status = 'pending');
create policy kol_edit on join_applications for update to fh_kol using (user_id = app.uid() and status in ('pending','held'));

grant select (id, name, area, address, type, maps_url, ig_handle, default_check_in, default_check_out, open_nights, pic_user_id)
  on venues to fh_kol;
create policy kol_read on venues for select to fh_kol using (deleted_at is null);

grant select (id, venue_id, night, open_slots, closed, check_in, check_out, dress_code, notes, tag_handles, locked_at)
  on venue_nights to fh_kol;
create policy kol_read on venue_nights for select to fh_kol using (night >= current_date - 120);

grant select (id, person_id, venue_night_id, pax, status, net_pay, decided_at, decline_reason, created_at, updated_at)
  on night_applications to fh_kol;
grant insert (person_id, venue_night_id, pax, status) on night_applications to fh_kol;
grant update (pax, status) on night_applications to fh_kol;
create policy kol_self on night_applications to fh_kol
  using (person_id = app.pid()) with check (person_id = app.pid() and status in ('pending','withdrawn'));

grant select, insert, update, delete on group_guests to fh_kol;
create policy kol_self on group_guests to fh_kol using (
  night_application_id in (select id from night_applications where person_id = app.pid())
  or booking_id in (select id from bookings where person_id = app.pid()))
  with check (
  night_application_id in (select id from night_applications where person_id = app.pid())
  or booking_id in (select id from bookings where person_id = app.pid()));

grant select (id, night, venue_id, venue_night_id, person_id, source, pax, status, status_reason, net_pay, pic_user_id,
              requested_at, kol_accepted_at, confirmed_at, cancelled_at, arrival_at, exit_at, late, left_early, created_at, updated_at)
  on bookings to fh_kol;
grant update (status, status_reason, kol_accepted_at) on bookings to fh_kol;
create policy kol_self on bookings for select to fh_kol using (person_id = app.pid());
create policy kol_respond on bookings for update to fh_kol
  using (person_id = app.pid() and status = 'requested')
  with check (person_id = app.pid() and status in ('requested','confirmed','declined'));

grant select, insert on content_posts to fh_kol;
create policy kol_self on content_posts to fh_kol using (person_id = app.pid()) with check (person_id = app.pid());

grant select on payouts, payout_lines, payments, wht_certificates to fh_kol;
create policy kol_self on payouts for select to fh_kol using (person_id = app.pid());
create policy kol_self on payout_lines for select to fh_kol using (payout_id in (select id from payouts where person_id = app.pid()));
create policy kol_self on payments for select to fh_kol using (payout_id in (select id from payouts where person_id = app.pid()));
create policy kol_self on wht_certificates for select to fh_kol using (person_id = app.pid());

-- Editing bank details sends them back for founder review.
create or replace function app.payee_needs_review() returns trigger language plpgsql as $$
begin
  if current_user = 'fh_kol' and (
       new.bank is distinct from old.bank or new.account_no_enc is distinct from old.account_no_enc
    or new.account_name_enc is distinct from old.account_name_enc or new.prompt_pay_enc is distinct from old.prompt_pay_enc
    or new.legal_name_enc is distinct from old.legal_name_enc or new.tax_id_enc is distinct from old.tax_id_enc
    or new.payee_type is distinct from old.payee_type) then
    new.needs_review := true;
  end if;
  return new;
end $$;
drop trigger if exists payee_review on payees;
create trigger payee_review before update on payees for each row execute function app.payee_needs_review();

/* ───────────── views ───────────── */

-- What a venue (or its door) may know about a person on its shortlists / bookings.
drop view if exists venue_person_cards;
create view venue_person_cards with (security_barrier = true) as
select p.id as person_id,
       p.nickname,
       case when 'ff' = any(p.lists) and not ('kol' = any(p.lists) or 'main' = any(p.lists)) then 'F&F' else 'KOL' end as kind,
       p.type, p.subtype, p.followers,
       p.ig_handle,
       (select coalesce(array_agg(ph.file_id order by ph.position), '{}') from person_photos ph
         where ph.person_id = p.id and ph.deleted_at is null) as photo_file_ids,
       (select count(*)::int from bookings b where b.person_id = p.id and b.venue_id = app.vid() and b.status = 'attended') as nights_here,
       (select round(avg(b.venue_rating)::numeric, 1) from bookings b where b.person_id = p.id and b.venue_id = app.vid() and b.venue_rating is not null) as rating_here,
       (p.status = 'blacklisted') as not_allowed
from people p
where app.vid() is not null
  and (
    p.id in (select i.person_id from shortlist_items i where i.shortlist_id in (select app.venue_shortlists()) and i.removed_at is null)
    or p.id in (select b.person_id from bookings b where b.venue_id = app.vid())
  );
grant select on venue_person_cards to fh_venue, fh_door;

-- Door search for blacklisted names: shows "Not allowed", never the reason.
create or replace function app.door_check(q text)
returns table (person_id uuid, nickname text, ig_handle text, photo_file_id uuid)
language sql stable security definer set search_path = public as $$
  select p.id, p.nickname, p.ig_handle,
         (select ph.file_id from person_photos ph where ph.person_id = p.id and ph.deleted_at is null order by ph.position limit 1)
  from people p
  where p.status = 'blacklisted' and p.deleted_at is null
    and (app.vid() is not null or current_setting('role', true) in ('fh_pic','fh_founder'))
    and length(trim(q)) >= 2
    and (lower(p.nickname) like lower(trim(q)) || '%' or p.ig_handle like lower(trim(leading '@' from trim(q))) || '%')
  limit 5
$$;
revoke all on function app.door_check(text) from public;
grant execute on function app.door_check(text) to fh_venue, fh_door, fh_pic, fh_founder;

-- Payee readiness without exposing the details (PIC roster, pay run).
drop view if exists payee_readiness;
create view payee_readiness with (security_barrier = true) as
select p.id as person_id,
       (array_remove(array[
          case when y.legal_name_enc is null then 'legal_name' end,
          case when y.tax_id_enc is null then 'tax_id' end,
          case when y.address_enc is null then 'address' end,
          case when y.account_no_enc is null and y.prompt_pay_enc is null then 'bank_account' end,
          case when y.bank_book_file_id is null and y.prompt_pay_enc is null then 'bank_book' end,
          case when y.id_copy_file_id is null then 'id_copy' end,
          case when not p.verified_20 then 'verified_20' end,
          case when coalesce(y.needs_review, false) then 'needs_review' end
        ], null)) as missing,
       y.payee_type,
       y.bank,
       y.account_last4,
       y.prompt_pay_last4
from people p left join payees y on y.person_id = p.id
where current_user in ('fh_founder','fh_pic','fh_accountant','fh_system') or p.id = app.pid();
grant select on payee_readiness to fh_founder, fh_pic, fh_kol, fh_accountant, fh_system;

grant select on venue_person_cards to fh_founder, fh_system;
