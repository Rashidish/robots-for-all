-- Open designs OD-b2a (docs/specs/open-designs.md OD-19, OD-20; private): the recheck and the
-- courtesy notes to makers.
--   * The recheck (OD-20): each finder run reads every library design's source page again (the same
--     polite read: robots rules, our own name, never a login) and records whether it is still up
--     and its licence unchanged. Anything else is flagged for a person, who marks it seen with a
--     note (audited). Only during an open run of the caller's, so only while the legal switch
--     open_designs_finder is on.
--   * The courtesy note (OD-19): once a CC-licensed design's lesson is published (the repository
--     says so; the back office passes the published ids), a note to the maker is drafted into the
--     Outbox, once, to the public email in the find's maker contact. It says what we made, links
--     the lesson and the public register, gives the credit and licence, promises it is free and
--     never sold, and says how to ask for changes or a takedown. No ask for money, no tracking. A
--     person checks and sends it; replies are filed against it in the Outbox (OB-5) and shown on
--     the find. A discarded note is never drafted again on its own; a person can draft it again.
-- Nothing here stores anything about a child: makers' contacts are their public ones.

/** A library design's source as the last run found it (OD-20). */
create table public.open_design_rechecks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.open_design_finder_runs (id) on delete set null,
  design_id text not null check (design_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  url text not null check (url ~ '^https://[^\s]+$' and char_length(url) <= 500),
  licence_expected text check (char_length(licence_expected) <= 40),
  result text not null
    check (result in ('ok', 'gone', 'blocked', 'no_licence', 'licence_changed', 'unreadable')),
  licence_found text check (char_length(licence_found) <= 40),
  checked_at timestamptz not null default now(),
  seen_by uuid references auth.users (id) on delete set null,
  seen_at timestamptz,
  seen_note text check (char_length(seen_note) between 2 and 300),
  check ((seen_at is null) = (seen_note is null))
);
create index open_design_rechecks_design on public.open_design_rechecks (design_id, checked_at desc);
alter table public.open_design_rechecks enable row level security;
revoke all on public.open_design_rechecks from public, anon, authenticated;

/** Records one design's recheck in the caller's open run (OD-20). */
create function public.od_recheck_save(p_run uuid, p_design text, p_url text, p_expected text,
  p_result text, p_found text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  perform public.od_finder_open_run(p_run);
  insert into public.open_design_rechecks (run_id, design_id, url, licence_expected, result,
    licence_found)
  values (p_run, p_design, trim(p_url), nullif(trim(coalesce(p_expected, '')), ''), p_result,
    nullif(trim(coalesce(p_found, '')), ''));
  if p_result <> 'ok' then
    perform public.write_audit('opendesigns.recheck_flag', 'open_design:' || p_design, null,
      jsonb_build_object('run', p_run, 'result', p_result, 'expected', p_expected,
        'found', p_found), null);
  end if;
end
$$;
revoke all on function public.od_recheck_save(uuid, text, text, text, text, text)
  from public, anon;
grant execute on function public.od_recheck_save(uuid, text, text, text, text, text)
  to authenticated;

/** Each design's latest recheck, flagged ones a person hasn't seen first. */
create function public.od_rechecks() returns setof public.open_design_rechecks
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query
    select r.* from (
      select distinct on (k.design_id) k.* from public.open_design_rechecks k
       order by k.design_id, k.checked_at desc) r
     order by (r.result <> 'ok' and r.seen_at is null) desc, r.design_id;
end
$$;
revoke all on function public.od_rechecks() from public, anon;
grant execute on function public.od_rechecks() to authenticated;

/** A person has looked at a flagged recheck and says what they did (audited). */
create function public.od_recheck_seen(p_id uuid, p_note text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := public.od_register_require();
  k public.open_design_rechecks;
begin
  if char_length(trim(coalesce(p_note, ''))) < 2 then
    raise exception 'say what you did about it' using errcode = '22023';
  end if;
  update public.open_design_rechecks set seen_by = me, seen_at = now(),
    seen_note = left(trim(p_note), 300)
   where id = p_id and result <> 'ok' and seen_at is null
  returning * into k;
  if k.id is null then
    raise exception 'no flagged recheck waiting' using errcode = 'P0002';
  end if;
  perform public.write_audit('opendesigns.recheck_seen', 'open_design:' || k.design_id, null,
    jsonb_build_object('result', k.result, 'note', k.seen_note), null);
end
$$;
revoke all on function public.od_recheck_seen(uuid, text) from public, anon;
grant execute on function public.od_recheck_seen(uuid, text) to authenticated;

-- --- The courtesy note (OD-19) -----------------------------------------------------------------

alter table public.open_design_finds
  add column note_item uuid references public.ob_items (id) on delete set null,
  -- Drafted on its own once: never again on its own.
  add column note_drafted_at timestamptz;

/** The first email address in a maker's public contact, else null. */
create function public.od_contact_email(p_contact text) returns text
language sql immutable
set search_path = ''
as $$
  select lower((regexp_match(coalesce(p_contact, ''),
    '([a-z0-9._%+''-]+@[a-z0-9.-]+\.[a-z]{2,})', 'i'))[1])
$$;

/** The courtesy note's subject (OD-19). */
create function public.od_note_subject(p_title text) returns text
language sql immutable
set search_path = ''
as $$ select left('Your design "' || btrim(p_title) || '" is now a free lesson', 200) $$;

/** The courtesy note's body (OD-19): plain text, no ask for money, no tracking. */
create function public.od_note_body(p_title text, p_maker text, p_licence text, p_lesson_url text,
  p_changes text, p_sender text) returns text
language sql immutable
set search_path = ''
as $$
  select concat_ws(E'\n\n',
    'Dear ' || btrim(p_maker) || ',',
    'Thank you for sharing "' || btrim(p_title) || '" under ' || p_licence || '. We have adapted '
      || 'it as a free lesson for children and teachers in South Africa, rebuilt with cardboard, '
      || 'our safety rules and the boards our learners use:',
    p_lesson_url,
    'What we changed: ' || btrim(coalesce(p_changes, '')),
    'Every page of the lesson says "Based on ' || btrim(p_title) || ' by ' || btrim(p_maker)
      || ' (' || p_licence || ')", links to your original and keeps your licence. The lesson is '
      || 'free to use and is never sold: no kit, store item or paid package comes with it.',
    'It is listed in our public register of open designs, with your original link, the licence '
      || 'and what we changed: https://robotsforall.org.za/open-designs/register/',
    'If you would like the credit worded differently, anything changed, or the lesson taken '
      || 'down, just reply to this email. We act on a takedown request within 7 days.',
    concat_ws(E'\n', 'Kind regards,', p_sender, 'Robots For All', 'robotsforall.org.za'))
$$;

/**
 * Drafts the courtesy note for one find (internal): a CC-licensed find adapted into a lesson, a
 * public email in its maker contact, and no note waiting or sent. Returns the Outbox item.
 */
create function public.od_note_draft_one(p_find uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  f public.open_design_finds;
  v_to text;
  v_sender text;
  v_item uuid;
begin
  select * into f from public.open_design_finds where id = p_find for update;
  if f.id is null then raise exception 'no such find' using errcode = 'P0002'; end if;
  if f.status <> 'adapted' or f.lesson_id is null then
    raise exception 'the courtesy note goes once the design''s lesson is published'
      using errcode = '22023';
  end if;
  if f.licence is null then
    raise exception 'a permission-only design gets a permission request, not a courtesy note'
      using errcode = '22023';
  end if;
  if f.note_item is not null and exists (select 1 from public.ob_items i
       where i.id = f.note_item and i.status <> 'discarded') then
    raise exception 'a courtesy note to this maker is in the Outbox already' using errcode = '22023';
  end if;
  v_to := public.od_contact_email(f.maker_contact);
  if v_to is null then
    raise exception 'add the maker''s public email to Maker contact first' using errcode = '22023';
  end if;
  v_sender := coalesce((select case when k.from_name = 'Robots For All'
                                    then 'The Robots For All team' else k.from_name end
                          from public.ob_kinds k where k.kind = 'designer_note'),
                       'The Robots For All team');
  v_item := public.ob_item_add('designer_note', v_to, f.maker, public.od_note_subject(f.title),
    public.od_note_body(f.title, f.maker, f.licence,
      'https://robotsforall.org.za/open-designs/' || f.lesson_id || '/', f.changes, v_sender),
    'open_design', f.id, f.title, 'platform', null, null, '[]'::jsonb);
  update public.open_design_finds set note_item = v_item,
    note_drafted_at = coalesce(note_drafted_at, now()), updated_at = now()
   where id = f.id;
  return v_item;
end
$$;
revoke all on function public.od_note_draft_one(uuid) from public, anon, authenticated;

/**
 * The courtesy notes due (OD-19), called by the back office with the published lesson ids from
 * the repository: one note per adapted CC find whose lesson is published, drafted on its own once.
 * A find without a public email waits (shown in the register) until one is added. Quiet: gives
 * back how many it drafted.
 */
create function public.od_notes_due(p_published text[]) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  f record;
  n integer := 0;
begin
  perform public.od_register_require();
  for f in
    select d.id from public.open_design_finds d
     where d.status = 'adapted' and d.licence is not null and d.note_drafted_at is null
       and d.note_item is null and d.lesson_id = any (coalesce(p_published, '{}'))
       and public.od_contact_email(d.maker_contact) is not null
  loop
    begin
      perform public.od_note_draft_one(f.id);
      n := n + 1;
    exception when others then
      raise warning 'courtesy note not drafted: %', sqlerrm;
      update public.open_design_finds set note_drafted_at = now() where id = f.id;
    end;
  end loop;
  if n > 0 then
    perform public.write_audit('opendesigns.notes_due', 'open_design_finds', null,
      jsonb_build_object('drafted', n), null);
  end if;
  return n;
end
$$;
revoke all on function public.od_notes_due(text[]) from public, anon;
grant execute on function public.od_notes_due(text[]) to authenticated;

/** *Draft the courtesy note* on a find: a person drafts it (again), for a published lesson. */
create function public.od_note_draft(p_find uuid, p_published text[]) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_item uuid;
begin
  perform public.od_register_require();
  if not exists (select 1 from public.open_design_finds d where d.id = p_find
                   and d.lesson_id = any (coalesce(p_published, '{}'))) then
    raise exception 'the courtesy note goes once the design''s lesson is published'
      using errcode = '22023';
  end if;
  v_item := public.od_note_draft_one(p_find);
  perform public.write_audit('opendesigns.note_draft', 'open_design_find:' || p_find, null,
    jsonb_build_object('outbox_item', v_item), null);
  return v_item;
end
$$;
revoke all on function public.od_note_draft(uuid, text[]) from public, anon;
grant execute on function public.od_note_draft(uuid, text[]) to authenticated;

/** Each find's courtesy note in the Outbox: its status and how many replies were filed (OB-5). */
create function public.od_notes() returns table (find_id uuid, item_id uuid, status text,
  sent_at timestamptz, replies bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query
    select d.id, i.id, i.status, i.sent_at,
           (select count(*) from public.ob_messages m where m.item_id = i.id)
      from public.open_design_finds d join public.ob_items i on i.id = d.note_item;
end
$$;
revoke all on function public.od_notes() from public, anon;
grant execute on function public.od_notes() to authenticated;
