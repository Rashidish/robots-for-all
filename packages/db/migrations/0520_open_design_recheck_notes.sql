-- Open designs OD-b2 (docs/specs/open-designs.md OD-19, OD-20, OD-21; private): the recheck and
-- the maker notes.
--   * Recheck (OD-20): each finder run reads every library design's source page again (robots
--     rules kept, our own name) and records whether it is still up and still shows the same
--     licence. Anything else (gone, a different licence, no licence, robots rules now asking us
--     not to read it) is flagged for a person, who marks it seen once they have looked (audited).
--     Rechecks are written only inside the caller's own open run, so only while the legal switch
--     open_designs_finder is on.
--   * Maker notes (OD-19), drafted into the Outbox (outbox spec), never sent by the platform: a
--     courtesy note after a CC design's lesson is published (published comes from the repository,
--     so the back office asks for it when it sees the lesson published), once per find; and a
--     permission request before any adapting of a design whose licence we can't use, once per link.
--     The words are fixed here: what we made, links to the lesson and the register, the credit
--     and licence, free and never sold, how to ask for changes or a takedown; no ask for money and
--     no tracking. A person reviews, edits and sends each one in the Outbox, and replies are filed
--     against it there; the register lists each find's notes and their replies.
-- Makers' names and public business contacts only; nothing about a child.

create table public.open_design_rechecks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.open_design_finder_runs (id) on delete cascade,
  lesson_id text not null check (lesson_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  url text not null check (url ~ '^https://[^\s]+$' and char_length(url) <= 500),
  -- The licence the lesson's source block names ('permission' for a permission-only design).
  licence text not null check (char_length(licence) between 3 and 40),
  outcome text not null check (outcome in ('same', 'gone', 'licence_changed', 'no_licence',
    'robots')),
  found text check (char_length(found) <= 300),
  checked_at timestamptz not null default now(),
  seen_by uuid references auth.users (id) on delete set null,
  seen_at timestamptz,
  unique (run_id, lesson_id),
  check (seen_at is null or outcome <> 'same')
);
create index open_design_rechecks_lesson on public.open_design_rechecks (lesson_id, checked_at);
alter table public.open_design_rechecks enable row level security;
revoke all on public.open_design_rechecks from public, anon, authenticated;

/** Records one library design's recheck in the caller's open run (OD-20). */
create function public.od_recheck_save(p_run uuid, p_lesson text, p_url text, p_licence text,
  p_outcome text, p_found text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  perform public.od_finder_open_run(p_run);
  insert into public.open_design_rechecks (run_id, lesson_id, url, licence, outcome, found)
  values (p_run, p_lesson, trim(p_url), trim(p_licence), p_outcome,
    nullif(left(trim(coalesce(p_found, '')), 300), ''))
  on conflict (run_id, lesson_id) do update set outcome = excluded.outcome,
    found = excluded.found, checked_at = now();
  if p_outcome <> 'same' then
    perform public.write_audit('opendesigns.recheck_flag', 'open_design:' || p_lesson, null,
      jsonb_build_object('run', p_run, 'outcome', p_outcome), null);
  end if;
end
$$;
revoke all on function public.od_recheck_save(uuid, text, text, text, text, text)
  from public, anon;
grant execute on function public.od_recheck_save(uuid, text, text, text, text, text)
  to authenticated;

/** Each library design's latest recheck, flagged ones a person has not seen first. */
create function public.od_rechecks() returns setof public.open_design_rechecks
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query
    select * from (
      select distinct on (r.lesson_id) r.* from public.open_design_rechecks r
       order by r.lesson_id, r.checked_at desc) latest
     order by (latest.outcome <> 'same' and latest.seen_at is null) desc, latest.lesson_id;
end
$$;
revoke all on function public.od_rechecks() from public, anon;
grant execute on function public.od_rechecks() to authenticated;

/** A person has looked at a flagged recheck (audited). */
create function public.od_recheck_seen(p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := public.od_register_require();
  r public.open_design_rechecks;
begin
  select * into r from public.open_design_rechecks where id = p_id for update;
  if not found then
    raise exception 'no such recheck' using errcode = 'P0002';
  end if;
  if r.outcome = 'same' then
    raise exception 'nothing was flagged in this recheck' using errcode = '22023';
  end if;
  update public.open_design_rechecks set seen_by = me, seen_at = now()
   where id = p_id and seen_at is null;
  perform public.write_audit('opendesigns.recheck_seen', 'open_design:' || r.lesson_id, null,
    jsonb_build_object('outcome', r.outcome), null);
end
$$;
revoke all on function public.od_recheck_seen(uuid) from public, anon;
grant execute on function public.od_recheck_seen(uuid) to authenticated;

-- --- Maker notes (OD-19) -----------------------------------------------------------------------

/** The first email address in a maker's public contact, if there is one. */
create function public.od_contact_email(p_contact text) returns text
language sql immutable
set search_path = ''
as $$
  select lower((regexp_match(coalesce(p_contact, ''),
    '([A-Za-z0-9._%+''-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})'))[1])
$$;
revoke all on function public.od_contact_email(text) from public, anon;

/**
 * The courtesy note for a CC-licensed find whose lesson is published (OD-19): drafted into the
 * Outbox to the maker's public email, once per find (a discarded one can be drafted again).
 * The back office calls it when the repository shows the lesson published. Gives back the
 * Outbox item, or null when there is no email to write to.
 */
create function public.od_note_draft(p_find uuid) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  f public.open_design_finds;
  v_to text;
  v_item uuid;
  v_lesson text;
begin
  perform public.od_register_require();
  select * into f from public.open_design_finds where id = p_find for update;
  if not found then
    raise exception 'no such find' using errcode = 'P0002';
  end if;
  if f.status <> 'adapted' or f.lesson_id is null then
    raise exception 'a courtesy note follows a published lesson' using errcode = '22023';
  end if;
  if f.licence is null then
    raise exception 'a permission-only design was asked before adapting, not after'
      using errcode = '22023';
  end if;
  select i.id into v_item from public.ob_items i
   where i.kind = 'designer_note' and i.about_type = 'open_design' and i.about_id = p_find
     and i.status <> 'discarded' limit 1;
  if found then
    return v_item;
  end if;
  v_to := public.od_contact_email(f.maker_contact);
  if v_to is null then
    return null;
  end if;
  v_lesson := 'https://robotsforall.org.za/open-designs/' || f.lesson_id || '/';
  v_item := public.ob_item_add('designer_note', v_to, f.maker,
    left('Your design “' || f.title || '” is now a free lesson on Robots For All', 200),
    'Hello ' || f.maker || E',\n\n'
    || 'Thank you for sharing “' || f.title || '” (' || f.url || ') under ' || f.licence
    || E'. We rebuilt it as a free lesson for learners in South Africa, adapted to our own rules: '
    || E'cheap cardboard and parts, battery power only, our safety notes and the school '
    || E'curriculum.\n\n'
    || 'The lesson: ' || v_lesson || E'\n'
    || E'Our register of adapted designs: https://robotsforall.org.za/open-designs/register/\n\n'
    || 'Every page of the lesson says it is based on your design, by ' || f.maker
    || ', under ' || f.licence || ', links to your original and lists what we changed: '
    || coalesce(f.changes, 'see the lesson') || E'\n\n'
    || E'The lesson is free to use and never sold, and we never use it in anything we charge for. '
    || E'We are not asking you for anything.\n\n'
    || E'If you would like the credit worded differently, something changed, or the lesson taken '
    || E'down, reply to this email and we will do it.\n\n'
    || E'With thanks,\nRobots For All\nhttps://robotsforall.org.za/',
    'open_design', p_find, left(f.title || ' (' || f.lesson_id || ')', 200), 'platform', null,
    null, '[]'::jsonb);
  perform public.write_audit('opendesigns.note_drafted', 'open_design_find:' || p_find, null,
    jsonb_build_object('item', v_item, 'kind', 'designer_note'), null);
  return v_item;
end
$$;
revoke all on function public.od_note_draft(uuid) from public, anon;
grant execute on function public.od_note_draft(uuid) to authenticated;

/**
 * A permission request before adapting a design whose licence we can't use (OD-3, OD-19):
 * drafted into the Outbox to the maker's public email, once per link while one is open. A link
 * already in the register (it has a licence or permission already) is refused.
 */
create function public.od_permission_draft(p_title text, p_maker text, p_url text,
  p_email text) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_url text := trim(coalesce(p_url, ''));
  v_title text := left(trim(coalesce(p_title, '')), 120);
  v_maker text := left(trim(coalesce(p_maker, '')), 120);
  v_to text := public.od_contact_email(p_email);
  v_item uuid;
begin
  perform public.od_register_require();
  if v_url !~ '^https://[^\s]+$' or char_length(v_url) > 500 then
    raise exception 'the original''s link must be an https address' using errcode = '22023';
  end if;
  if char_length(v_title) < 2 or char_length(v_maker) < 2 then
    raise exception 'give the design''s title and its maker' using errcode = '22023';
  end if;
  if v_to is null then
    raise exception 'give the maker''s public email' using errcode = '22023';
  end if;
  if exists (select 1 from public.od_finder_known(array[v_url])) then
    raise exception 'this design is already in the register' using errcode = '23505';
  end if;
  if exists (select 1 from public.ob_items i
              where i.kind = 'permission_request' and i.about_type = 'open_design'
                and lower(i.about_label) = lower(left(v_url, 200)) and i.status <> 'discarded') then
    raise exception 'a permission request for this design is already in the Outbox'
      using errcode = '23505';
  end if;
  v_item := public.ob_item_add('permission_request', v_to, v_maker,
    left('May we adapt “' || v_title || '” as a free lesson?', 200),
    'Hello ' || v_maker || E',\n\n'
    || 'We would like to adapt your design “' || v_title || '” (' || v_url
    || E') as a free lesson for learners in South Africa. We could not find a licence that lets '
    || E'us adapt it, so we are asking you first and will not start until you say yes.\n\n'
    || E'What we would do: rebuild it from cheap cardboard and parts, on battery power only, with '
    || E'our safety notes and the school curriculum, and publish it as a free lesson. Every page '
    || 'would say it is based on your design, by ' || v_maker
    || E', link to your original and list what we changed. It would be free to use and never sold, '
    || E'and you could ask us to change the credit or take it down at any time.\n\n'
    || E'If you agree, please reply to this email saying so, and tell us how you would like to be '
    || E'credited. If you would rather not, a short no is fine and we will not ask again. We are '
    || E'not asking you for anything else.\n\n'
    || E'Our register of adapted designs: https://robotsforall.org.za/open-designs/register/\n\n'
    || E'With thanks,\nRobots For All\nhttps://robotsforall.org.za/',
    'open_design', null, left(v_url, 200), 'platform', null, null, '[]'::jsonb);
  perform public.write_audit('opendesigns.note_drafted', 'ob_item:' || v_item, null,
    jsonb_build_object('item', v_item, 'kind', 'permission_request', 'url', v_url), null);
  return v_item;
end
$$;
revoke all on function public.od_permission_draft(text, text, text, text) from public, anon;
grant execute on function public.od_permission_draft(text, text, text, text) to authenticated;

/**
 * The maker notes in the Outbox (OD-19, OD-21): courtesy notes by find, permission requests by
 * link, each with its status and how many replies were filed against it.
 */
create function public.od_notes() returns table (item_id uuid, kind text, find_id uuid,
  link text, status text, recipient text, created_at timestamptz, sent_at timestamptz,
  replies bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query
    select i.id, i.kind, i.about_id, i.about_label, i.status, i.recipient, i.created_at,
      i.sent_at, (select count(*) from public.ob_messages m where m.item_id = i.id)
      from public.ob_items i
     where i.about_type = 'open_design' and i.kind in ('designer_note', 'permission_request')
     order by i.created_at desc;
end
$$;
revoke all on function public.od_notes() from public, anon;
grant execute on function public.od_notes() to authenticated;
