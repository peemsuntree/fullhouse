-- Database roles and request-context helpers. Idempotent: re-run after every migration.
--
-- The app logs in as fh_app (no privileges of its own) and, inside every
-- transaction, does `SET LOCAL ROLE fh_<role>` plus set_config('app.*') — see
-- src/db/index.ts (withUser). Grants + row-level security on the fh_<role>
-- roles are what stop a venue user loading another venue's data, even through
-- a direct link. fh_system bypasses RLS and is used only by auth internals and
-- background jobs (night lock, payout build).

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'fh_founder') then create role fh_founder nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'fh_pic') then create role fh_pic nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'fh_venue') then create role fh_venue nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'fh_kol') then create role fh_kol nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'fh_accountant') then create role fh_accountant nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'fh_app') then
    create role fh_app login noinherit password 'fh_app_dev';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'fh_system') then
    create role fh_system login bypassrls password 'fh_system_dev';
  end if;
end $$;

grant fh_founder, fh_pic, fh_venue, fh_kol, fh_accountant to fh_app;
grant usage on schema public to fh_founder, fh_pic, fh_venue, fh_kol, fh_accountant, fh_system;

create schema if not exists app;
grant usage on schema app to public;

create or replace function app.uid() returns uuid language sql stable as
$$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
create or replace function app.vid() returns uuid language sql stable as
$$ select nullif(current_setting('app.venue_id', true), '')::uuid $$;
create or replace function app.pid() returns uuid language sql stable as
$$ select nullif(current_setting('app.person_id', true), '')::uuid $$;
create or replace function app.vrole() returns text language sql stable as
$$ select nullif(current_setting('app.venue_role', true), '') $$;

-- Venues a PIC runs. Founders acting as PIC see the same set.
create or replace function app.pic_venues() returns setof uuid language sql stable security definer set search_path = public as
$$ select id from venues where pic_user_id = app.uid() and deleted_at is null $$;

-- Shortlists the current venue may see (published, own venue).
create or replace function app.venue_shortlists() returns setof uuid language sql stable security definer set search_path = public as
$$ select s.id from shortlists s join venue_nights n on n.id = s.venue_night_id
   where n.venue_id = app.vid() and s.status <> 'draft' $$;

grant execute on all functions in schema app to public;

-- All dates in Asia/Bangkok (current_date, now()::date in policies and reports).
do $$ begin execute format('alter database %I set timezone to %L', current_database(), 'Asia/Bangkok'); end $$;
