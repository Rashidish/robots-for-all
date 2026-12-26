-- Open designs OD-b2 (docs/specs/open-designs.md OD-19, OD-20; private): maker notes through the
-- Outbox and the recheck of the library.
--
-- OD-19 maker notes. Both are drafts in the Outbox (outbox.md); a person reviews and sends each one
-- and the Outbox files the maker's replies against it (OB-5).
--   * The courtesy note, for a design under a CC licence, drafted once AFTER its lesson is
--     published: what we made, links to the lesson and the public register, the credit and licence,
--     our promise that it is free and never sold, and how to ask for changes or a takedown. No ask
--     for money, no tracking (the Outbox flags any). Published comes from the repository (the
--     lesson's status), so the back office passes the published lesson ids it read; a wrong id only
--     makes a draft early, which a person still reads before anything is sent.
--   * The permission request, for a design without a CC licence (permission only), drafted by a
--     person BEFORE adapting (a candidate or accepted find), once.
--   The address is the e-mail address in the maker's public contact; without one nothing is drafted
--   and the register says so.
--
-- OD-20 the recheck. Each finder run reads every library item's source again (robots rules kept,
-- our own name) and flags, for a person, a source that is gone, one that no longer shows its
-- licence, or one whose licence changed. One open flag per design and problem; a person marks it
-- seen with a note. Behind the same switch and open run as the finder (open_designs_finder).

alter table public.open_design_finds
  add column note_item_id uuid references public.ob_items (id) on delete set null,
  add column note_drafted_at timestamptz,
  add column permission_item_id uuid references public.ob_items (id) on delete set null,
  add column permission_drafted_at timestamptz;

-- The e-mail address in a maker's public contact, or null.
create function public.od_maker_email(p_contact text) returns text
language sql immutable
set search_path = ''
as $$
  select lower(substring(coalesce(p_contact, '')
    from '[A-Za-z0-9._%+''-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}'))
$$;
revoke all on function public.od_maker_email(text) from public, anon, authenticated;

-- --- The courtesy note (OD-19) -----------------------------------------------------------------

create function public.od_note_body(f public.open_design_finds) returns text
language sql immutable
set search_path = ''
as $$
  select 'Dear ' || f.maker || E',\n\n'
    || 'Thank you for sharing "' || f.title || '" under ' || f.licence || E'.\n\n'
    || 'Robots For All is a free robotics and STEM learning platform for South African learners, '
    || 'teachers and families. We adapted your design as a lesson, keeping your credit and your '
    || E'licence:\n\n'
    || 'The lesson: https://robotsforall.org.za/open-designs/' || f.lesson_id || E'/\n'
    || E'Our public register of adapted designs: https://robotsforall.org.za/open-designs/register/\n\n'
    || 'Every page of the lesson says: Based on "' || f.title || '" by ' || f.maker || ' ('
    || f.licence || '), with a link to your original. What we changed: '
    || coalesce(f.changes, 'we rebuilt it to our safety rules and our boards') || E'\n\n'
    || 'The lesson is free to use and is never sold, and it is never part of a kit or a paid '
    || E'package.\n\n'
    || 'If you would like us to change the credit or anything in the lesson, or to take it down, '
    || 'reply to this email. We act on every request within 7 days and record it in the register.'
    || E'\n\nWith thanks,\nRobots For All'
$$;
revoke all on function public.od_note_body(public.open_design_finds)
  from public, anon, authenticated;

/**
 * Drafts the courtesy note for each published CC design that has none yet and a maker's e-mail
 * address (OD-19). p_published: the open design lesson ids the back office read as published.
 * Returns how many were drafted. Never sends: the Outbox waits for a person.
 */
create function public.od_notes_draft(p_published text[]) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  f public.open_design_finds;
  v_item uuid;
  v_count integer := 0;
begin
  perform public.od_register_require();
  for f in
    select * from public.open_design_finds d
     where d.status = 'adapted' and d.lesson_id = any (coalesce(p_published, '{}'))
       and d.licence is not null and d.note_drafted_at is null
       and public.od_maker_email(d.maker_contact) is not null
     order by d.found_at
     for update
  loop
    begin
      v_item := public.ob_item_add('designer_note', public.od_maker_email(f.maker_contact),
        f.maker, 'Your design "' || left(f.title, 120) || '" is now a free lesson',
        public.od_note_body(f), 'open_design', f.id, left(f.title, 200), 'platform', null, null,
        '[]'::jsonb);
    exception when sqlstate '22023' then
      -- A parent's address on the platform (OB-4): never written to; the register says so.
      continue;
    end;
    update public.open_design_finds set note_item_id = v_item, note_drafted_at = now(),
      updated_at = now() where id = f.id;
    perform public.write_audit('opendesigns.note_drafted', 'open_design_find:' || f.id, null,
      jsonb_build_object('lesson', f.lesson_id, 'outbox', v_item), null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;
revoke all on function public.od_notes_draft(text[]) from public, anon;
grant execute on function public.od_notes_draft(text[]) to authenticated;

-- --- The permission request (OD-19) ------------------------------------------------------------

create function public.od_permission_body(f public.open_design_finds) returns text
language sql immutable
set search_path = ''
as $$
  select 'Dear ' || f.maker || E',\n\n'
    || 'We found your design "' || f.title || '" (' || f.url || E') and would like to ask your '
    || E'permission to adapt it.\n\n'
    || 'Robots For All is a free robotics and STEM learning platform for South African learners, '
    || 'teachers and families. We would rebuild your design as a free lesson to our safety rules '
    || 'and with the boards our learners use, credit you on every page with a link to your '
    || E'original, and list it in our public register of adapted designs:\n'
    || E'https://robotsforall.org.za/open-designs/register/\n\n'
    || 'The lesson would be free to use and never sold, and never part of a kit or a paid '
    || E'package. We would not start until you say yes.\n\n'
    || 'If you agree, please reply to this email saying so, and how you would like to be credited. '
    || 'If you would rather we did not, a short no is fine and we will not ask again. You can ask us '
    || E'to change or take down the lesson at any time.\n\nWith thanks,\nRobots For All'
$$;
revoke all on function public.od_permission_body(public.open_design_finds)
  from public, anon, authenticated;

/**
 * Drafts the permission request for a design without a CC licence, before it is adapted (OD-19),
 * once. Needs the maker's e-mail address in the public contact. Returns the Outbox item.
 */
create function public.od_permission_draft(p_id uuid) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  f public.open_design_finds;
  v_to text;
  v_item uuid;
begin
  perform public.od_register_require();
  select * into f from public.open_design_finds where id = p_id for update;
  if not found then
    raise exception 'no such find' using errcode = 'P0002';
  end if;
  if f.licence is not null then
    raise exception 'a design under a CC licence gets the courtesy note after publishing, not a permission request'
      using errcode = '22023';
  end if;
  if f.status not in ('candidate', 'accepted') then
    raise exception 'the permission request comes before adapting (a candidate or accepted find)'
      using errcode = '22023';
  end if;
  if f.permission_drafted_at is not null then
    raise exception 'a permission request was already drafted for this find' using errcode = '23505';
  end if;
  v_to := public.od_maker_email(f.maker_contact);
  if v_to is null then
    raise exception 'add the maker''s public e-mail address to the contact first'
      using errcode = '22023';
  end if;
  v_item := public.ob_item_add('permission_request', v_to, f.maker,
    'May we adapt your design "' || left(f.title, 120) || '" as a free lesson?',
    public.od_permission_body(f), 'open_design', f.id, left(f.title, 200), 'platform', null, null,
    '[]'::jsonb);
  update public.open_design_finds set permission_item_id = v_item,
    permission_drafted_at = now(), updated_at = now() where id = f.id;
  perform public.write_audit('opendesigns.permission_drafted', 'open_design_find:' || f.id, null,
    jsonb_build_object('outbox', v_item), null);
  return v_item;
end
$$;
revoke all on function public.od_permission_draft(uuid) from public, anon;
grant execute on function public.od_permission_draft(uuid) to authenticated;

/** Each find's notes in the Outbox: the item, its status and how many replies it has. */
create function public.od_find_mail() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return coalesce((
    select jsonb_agg(jsonb_build_object('find_id', f.id, 'kind', i.kind, 'item_id', i.id,
             'status', i.status, 'replies',
             (select count(*) from public.ob_messages m where m.item_id = i.id))
           order by f.id, i.kind)
      from public.open_design_finds f
      join public.ob_items i on i.id in (f.note_item_id, f.permission_item_id)), '[]'::jsonb);
end
$$;
revoke all on function public.od_find_mail() from public, anon;
grant execute on function public.od_find_mail() to authenticated;

-- --- The recheck (OD-20) -----------------------------------------------------------------------

alter table public.open_design_finder_runs
  add column rechecked integer not null default 0,
  add column recheck_flags integer not null default 0;

create table public.open_design_rechecks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid references public.open_design_finder_runs (id) on delete set null,
  lesson_id text not null check (lesson_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  url text not null check (url ~ '^https://[^\s]+$' and char_length(url) <= 500),
  problem text not null check (problem in ('gone', 'no_licence', 'licence_changed')),
  licence_was text check (char_length(licence_was) <= 40),
  licence_now text check (char_length(licence_now) <= 40),
  detail text not null default '' check (char_length(detail) <= 300),
  flagged_at timestamptz not null default now(),
  seen_by uuid references auth.users (id) on delete set null,
  seen_at timestamptz,
  seen_note text check (char_length(seen_note) between 2 and 500),
  check ((seen_at is null) = (seen_note is null))
);
create unique index open_design_rechecks_open on public.open_design_rechecks (lesson_id, problem)
  where seen_at is null;
alter table public.open_design_rechecks enable row level security;
revoke all on public.open_design_rechecks from public, anon, authenticated;

/**
 * A change the recheck found in a library item's source, for a person (OD-20). Kept as one open
 * flag per design and problem: a later run refreshes it.
 */
create function public.od_recheck_flag(p_run uuid, p_lesson text, p_url text, p_problem text,
  p_licence_was text, p_licence_now text, p_detail text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  perform public.od_finder_open_run(p_run);
  insert into public.open_design_rechecks (run_id, lesson_id, url, problem, licence_was,
    licence_now, detail)
  values (p_run, p_lesson, p_url, p_problem, nullif(btrim(coalesce(p_licence_was, '')), ''),
    nullif(btrim(coalesce(p_licence_now, '')), ''), left(btrim(coalesce(p_detail, '')), 300))
  on conflict (lesson_id, problem) where seen_at is null do update
    set run_id = excluded.run_id, url = excluded.url, licence_was = excluded.licence_was,
        licence_now = excluded.licence_now, detail = excluded.detail, flagged_at = now();
  update public.open_design_finder_runs set recheck_flags = recheck_flags + 1 where id = p_run;
end
$$;
revoke all on function public.od_recheck_flag(uuid, text, text, text, text, text, text)
  from public, anon;
grant execute on function public.od_recheck_flag(uuid, text, text, text, text, text, text)
  to authenticated;

/** How many library items the run rechecked (before od_finder_finish closes it). */
create function public.od_recheck_done(p_run uuid, p_checked integer) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  perform public.od_finder_open_run(p_run);
  update public.open_design_finder_runs set rechecked = greatest(0, coalesce(p_checked, 0))
   where id = p_run;
end
$$;
revoke all on function public.od_recheck_done(uuid, integer) from public, anon;
grant execute on function public.od_recheck_done(uuid, integer) to authenticated;

/** The open flags first, then the last 50 seen, for the back office. */
create function public.od_rechecks() returns setof public.open_design_rechecks
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query
    (select * from public.open_design_rechecks where seen_at is null order by flagged_at)
    union all
    (select * from public.open_design_rechecks where seen_at is not null
      order by seen_at desc limit 50);
end
$$;
revoke all on function public.od_rechecks() from public, anon;
grant execute on function public.od_rechecks() to authenticated;

/** A person has looked at a flag and says what they did (withdrawn, licence updated, fine). */
create function public.od_recheck_seen(p_id uuid, p_note text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_who uuid := public.od_register_require();
begin
  if char_length(btrim(coalesce(p_note, ''))) < 2 then
    raise exception 'say what you did about it' using errcode = '22023';
  end if;
  update public.open_design_rechecks set seen_by = v_who, seen_at = now(),
    seen_note = left(btrim(p_note), 500)
   where id = p_id and seen_at is null;
  if not found then
    raise exception 'no open flag' using errcode = 'P0002';
  end if;
  perform public.write_audit('opendesigns.recheck_seen', 'open_design_recheck:' || p_id, null,
    jsonb_build_object('note', left(btrim(p_note), 500)), null);
end
$$;
revoke all on function public.od_recheck_seen(uuid, text) from public, anon;
grant execute on function public.od_recheck_seen(uuid, text) to authenticated;
