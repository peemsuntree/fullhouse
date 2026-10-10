-- Change log: every insert/update/delete on a business table is written to
-- change_log with who (app.user_id), when, before/after per field, and the
-- reason (app.reason) when the action requires one. Entries are never edited
-- or deleted: no role but the owner has UPDATE/DELETE on change_log.

create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rid text;
  k text;
  o jsonb;
  n jsonb;
  who uuid := app.uid();
  why text := nullif(current_setting('app.reason', true), '');
  redact constant text[] := array['password_hash'];
begin
  if tg_op = 'DELETE' then
    o := to_jsonb(old);
    rid := coalesce(o->>'id', o->>'person_id', o->>'key', o->>'date', '');
    insert into change_log(table_name, record_id, op, before, by_user_id, reason)
      values (tg_table_name, rid, 'delete', o, who, why);
    return old;
  end if;

  n := to_jsonb(new);
  rid := coalesce(n->>'id', n->>'person_id', n->>'key', n->>'date', concat_ws(':', n->>'venue_id', n->>'dow'), '');

  -- never store secrets or cipher text in the log
  foreach k in array redact loop n := n - k; end loop;
  for k in select jsonb_object_keys(n) loop
    if k like '%\_enc' then n := jsonb_set(n, array[k], to_jsonb(case when n->>k is null then null else '•••' end)); end if;
  end loop;

  if tg_op = 'INSERT' then
    insert into change_log(table_name, record_id, op, after, by_user_id, reason)
      values (tg_table_name, rid, 'insert', n, who, why);
    return new;
  end if;

  o := to_jsonb(old);
  foreach k in array redact loop o := o - k; end loop;
  for k in select jsonb_object_keys(n) loop
    continue when k in ('updated_at');
    if (o->k) is distinct from (n->k) then
      insert into change_log(table_name, record_id, op, field, before, after, by_user_id, reason)
        values (tg_table_name, rid, 'update', k,
                case when k like '%\_enc' then to_jsonb('•••'::text) else o->k end,
                n->k, who, why);
    end if;
  end loop;
  return new;
end $$;

create or replace function app.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array[
    'users','invites','people','person_photos','payees','consents','join_applications',
    'venues','venue_contacts','venue_slot_patterns','venue_blocks','tiers','rates',
    'venue_nights','shortlists','shortlist_items','night_applications','group_guests','bookings',
    'content_posts','incidents','invoices','invoice_lines','receipts','venue_wht_certs','venue_credits',
    'payouts','payout_lines','payments','wht_certificates','expenses','settings','holidays','files'
  ] loop
    execute format('drop trigger if exists audit_%1$s on %1$I', t);
    execute format('create trigger audit_%1$s after insert or update or delete on %1$I for each row execute function app.audit_row()', t);
  end loop;

  foreach t in array array[
    'users','people','payees','join_applications','venues','venue_slot_patterns','tiers',
    'venue_nights','shortlists','shortlist_items','night_applications','bookings',
    'invoices','venue_credits','payouts','settings'
  ] loop
    execute format('drop trigger if exists touch_%1$s on %1$I', t);
    execute format('create trigger touch_%1$s before update on %1$I for each row execute function app.touch_updated_at()', t);
  end loop;
end $$;
