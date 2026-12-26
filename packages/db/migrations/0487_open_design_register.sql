-- Open designs OD-a3a (docs/specs/open-designs.md OD-13, OD-21; private): the register in the back
-- office. Every find is one row: the source (title, maker, link, licence or the maker's written
-- permission, the licence evidence, the date checked), what we changed, the maker's public contact
-- and the replies we had. Content editors and owners add finds and move them on:
--   candidate   found (by a person now; the finder adds them later, OD-15 to OD-18),
--   accepted    a person accepted it for adapting (the AI draft, OD-14, needs this, OD-a3c),
--   cant_adapt  rejected with a reason (material, controller, safety, too complex, cost, licence
--               doubt) and a note; the reason stays in the register (OD-13),
--   adapted     its lesson was started (a pull request with content/open-designs/<lesson>/index.md).
-- Published and withdrawn come from the repository (the lesson's status and the withdrawn list),
-- so the register can't disagree with the site. A find with a licence we don't allow (OD-3) and
-- no permission can't be saved, and the same link can't be saved twice. Every change is audited.

create table public.open_design_finds (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 120),
  maker text not null check (char_length(maker) between 2 and 120),
  url text not null unique check (url ~ '^https://[^\s]+$' and char_length(url) <= 500),
  -- Lengths and licences match the site's build check (apps/web/src/opendesigns/schema.ts).
  licence text check (licence ~ '^CC BY(-SA|-NC|-NC-SA)? (2\.0|2\.5|3\.0|4\.0)$'),
  permission text check (char_length(permission) between 3 and 200),
  licence_evidence text not null check (char_length(licence_evidence) between 10 and 300),
  checked_on date not null,
  status text not null default 'candidate'
    check (status in ('candidate', 'accepted', 'cant_adapt', 'adapted')),
  reason text check (reason in ('material', 'controller', 'safety', 'too_complex', 'cost',
    'licence_doubt')),
  reason_note text check (char_length(reason_note) <= 500),
  lesson_id text check (lesson_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  changes text check (char_length(changes) between 10 and 400),
  maker_contact text check (char_length(maker_contact) <= 300),
  replies text check (char_length(replies) <= 4000),
  found_by uuid references auth.users (id) on delete set null,
  found_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- OD-3: an allowed licence or the maker's written permission.
  check (licence is not null or permission is not null),
  check ((status = 'cant_adapt') = (reason is not null)),
  check (status <> 'adapted' or lesson_id is not null)
);
create unique index open_design_finds_lesson on public.open_design_finds (lesson_id)
  where lesson_id is not null;
alter table public.open_design_finds enable row level security;
revoke all on public.open_design_finds from public, anon, authenticated;

create function public.od_register_require() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('content_editor') or public.has_role('owner')) then
    raise exception 'the register needs a content editor or owner' using errcode = '42501';
  end if;
  return auth.uid();
end
$$;
revoke all on function public.od_register_require() from public, anon;

/** Every find, newest first, for the back office. */
create function public.od_finds() returns setof public.open_design_finds
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  return query select * from public.open_design_finds order by found_at desc;
end
$$;
revoke all on function public.od_finds() from public, anon;
grant execute on function public.od_finds() to authenticated;

/** Adds a find as a candidate. */
create function public.od_find_add(p_title text, p_maker text, p_url text, p_licence text,
  p_permission text, p_evidence text, p_checked_on date, p_contact text) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  me uuid := public.od_register_require();
  new_id uuid;
begin
  if exists (select 1 from public.open_design_finds where url = trim(p_url)) then
    raise exception 'this design is already in the register' using errcode = '23505';
  end if;
  if p_checked_on is null or p_checked_on > current_date then
    raise exception 'the date checked is today or earlier' using errcode = '22023';
  end if;
  insert into public.open_design_finds (title, maker, url, licence, permission, licence_evidence,
    checked_on, maker_contact, found_by)
  values (trim(p_title), trim(p_maker), trim(p_url), nullif(trim(p_licence), ''),
    nullif(trim(p_permission), ''), trim(p_evidence), p_checked_on, nullif(trim(p_contact), ''),
    me)
  returning id into new_id;
  perform public.write_audit('opendesigns.find_add', 'open_design_find:' || new_id, null,
    jsonb_build_object('title', trim(p_title), 'url', trim(p_url),
      'licence', nullif(trim(p_licence), ''), 'permission', nullif(trim(p_permission), '') is not null),
    null);
  return new_id;
end
$$;
revoke all on function public.od_find_add(text, text, text, text, text, text, date, text)
  from public, anon;
grant execute on function public.od_find_add(text, text, text, text, text, text, date, text)
  to authenticated;

/**
 * Moves a find on: 'accepted' (from candidate), 'cant_adapt' with a reason and note (from
 * candidate or accepted), 'adapted' with its lesson id and what we changed (from accepted), or
 * back to 'candidate' (undoing an accept or a can't adapt).
 */
create function public.od_find_move(p_id uuid, p_status text, p_reason text, p_note text,
  p_lesson text, p_changes text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  f public.open_design_finds;
begin
  perform public.od_register_require();
  select * into f from public.open_design_finds where id = p_id for update;
  if not found then
    raise exception 'no such find' using errcode = 'P0002';
  end if;
  if not (
    (p_status = 'accepted' and f.status = 'candidate')
    or (p_status = 'cant_adapt' and f.status in ('candidate', 'accepted'))
    or (p_status = 'adapted' and f.status = 'accepted')
    or (p_status = 'candidate' and f.status in ('accepted', 'cant_adapt'))
  ) then
    raise exception 'a % find can''t become %', f.status, p_status using errcode = '22023';
  end if;
  if p_status = 'cant_adapt' and (p_reason is null or char_length(trim(coalesce(p_note, ''))) < 2)
  then
    raise exception 'say why it can''t be adapted' using errcode = '22023';
  end if;
  if p_status = 'adapted' and (p_lesson is null or char_length(trim(coalesce(p_changes, ''))) < 10)
  then
    raise exception 'an adapted find needs its lesson and what we changed' using errcode = '22023';
  end if;
  update public.open_design_finds set
    status = p_status,
    reason = case when p_status = 'cant_adapt' then p_reason end,
    reason_note = case when p_status = 'cant_adapt' then trim(p_note) end,
    lesson_id = case when p_status = 'adapted' then p_lesson else lesson_id end,
    changes = case when p_status = 'adapted' then trim(p_changes) else changes end,
    updated_at = now()
  where id = p_id;
  perform public.write_audit('opendesigns.find_' || p_status, 'open_design_find:' || p_id,
    jsonb_build_object('status', f.status),
    jsonb_build_object('status', p_status, 'reason', p_reason, 'lesson', p_lesson), null);
end
$$;
revoke all on function public.od_find_move(uuid, text, text, text, text, text) from public, anon;
grant execute on function public.od_find_move(uuid, text, text, text, text, text) to authenticated;

/** The maker's public contact and the replies we had (OD-19, OD-21). */
create function public.od_find_notes(p_id uuid, p_contact text, p_replies text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.od_register_require();
  update public.open_design_finds set maker_contact = nullif(trim(p_contact), ''),
    replies = nullif(trim(p_replies), ''), updated_at = now()
   where id = p_id;
  if not found then
    raise exception 'no such find' using errcode = 'P0002';
  end if;
  perform public.write_audit('opendesigns.find_notes', 'open_design_find:' || p_id, null, null,
    null);
end
$$;
revoke all on function public.od_find_notes(uuid, text, text) from public, anon;
grant execute on function public.od_find_notes(uuid, text, text) to authenticated;
