-- Event builder EV-k2a (docs/specs/event-builder.md EV-58): the first new blocks, each with its
-- own module (EV-50) and price item (EV-47).
--
-- programme (module event_programme): rooms with a capacity, and sessions with a start and end
--   time, a room and up to six speakers. Anyone who can see the event sees the agenda; only the
--   event's organiser changes it. A room can't hold two sessions at once. Speakers are adults, or
--   a team's nickname for learners presenting (no child's own name: the screen says so, and
--   blocked words are refused as everywhere).
-- stream_link (module event_stream): the address of the organiser's own live stream (https),
--   shown as a link that opens the stream's own site; never embedded on our pages (§2.2, low data).
-- Both are on for every kind of organiser by default and switch off in the back office's modules.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_programme', 'competitions', 'addon', null, '{competitions}', null, null, false, null),
  ('event_stream', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select m, k, true
  from unnest(array['event_programme', 'event_stream']) as m
 cross join unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_programme'), ('event_stream');

insert into public.event_services (id, kind, module) values
  ('programme', 'block', 'event_programme'),
  ('stream_link', 'block', 'event_stream');

-- --- The programme ------------------------------------------------------------------------------

create table public.event_rooms (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  capacity integer check (capacity between 1 and 100000),
  created_at timestamptz not null default now(),
  unique (competition_id, name)
);
alter table public.event_rooms enable row level security;
revoke all on public.event_rooms from public, anon, authenticated;

create table public.event_sessions (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 100),
  about text check (char_length(about) <= 500),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  room_id uuid references public.event_rooms (id) on delete set null,
  capacity integer check (capacity between 1 and 100000),
  speakers text[] not null default '{}' check (cardinality(speakers) <= 6),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at <= starts_at + interval '24 hours')
);
create index event_sessions_competition on public.event_sessions (competition_id, starts_at);
alter table public.event_sessions enable row level security;
revoke all on public.event_sessions from public, anon, authenticated;

-- The organiser's own live stream (stream_link block).
alter table public.competitions
  add column stream_url text check (stream_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^\s]*)?$'
                                    and char_length(stream_url) <= 300);

/** Only the event's organiser changes its programme, and only while the module is on. */
create function public.programme_guard(p_comp uuid, p_module text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser changes its programme' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, p_module) then
    raise exception '% is switched off for this event', replace(p_module, '_', ' ')
      using errcode = '42501';
  end if;
end
$$;

/**
 * The event's programme for anyone who can see the event: its rooms, sessions in time order and
 * the stream link (each only while its module is on), and whether the caller may change it.
 * Null when the event can't be seen.
 */
create function public.event_programme(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_prog boolean;
  v_stream boolean;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  v_prog := public.event_module_on(p_comp, 'event_programme');
  v_stream := public.event_module_on(p_comp, 'event_stream');
  return jsonb_build_object(
    'id', p_comp,
    'name', (select c.name from public.competitions c where c.id = p_comp),
    'can_edit', public.confirms_results(p_comp),
    'programme_on', v_prog,
    'stream_on', v_stream,
    'stream_url', case when v_stream then
                    (select c.stream_url from public.competitions c where c.id = p_comp) end,
    'rooms', case when v_prog then (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', r.id, 'name', r.name, 'capacity', r.capacity) order by r.name), '[]')
                    from public.event_rooms r where r.competition_id = p_comp)
                  else '[]'::jsonb end,
    'sessions', case when v_prog then (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', s.id, 'title', s.title, 'about', s.about, 'starts_at', s.starts_at,
                    'ends_at', s.ends_at, 'room_id', s.room_id, 'room', r.name,
                    'capacity', coalesce(s.capacity, r.capacity), 'speakers', s.speakers)
                    order by s.starts_at, s.title), '[]')
                    from public.event_sessions s
                    left join public.event_rooms r on r.id = s.room_id
                   where s.competition_id = p_comp)
                  else '[]'::jsonb end);
end
$$;

/** The events the caller can see that have a programme (for the Programme link on their cards). */
create function public.events_with_programme() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct s.competition_id), '{}')
    from public.event_sessions s
   where public.can_see_competition(s.competition_id)
     and public.event_module_on(s.competition_id, 'event_programme')
$$;

/** Adds (p_id null) or changes a room. Returns its id. */
create function public.save_event_room(p_comp uuid, p_id uuid, p_name text, p_capacity integer)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.programme_guard(p_comp, 'event_programme');
  if public.words_flagged(p_name) then
    raise exception 'the room''s name has a word that isn''t allowed' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.event_rooms r where r.competition_id = p_comp) >= 30 then
      raise exception 'at most 30 rooms per event' using errcode = '22023';
    end if;
    insert into public.event_rooms (competition_id, name, capacity)
    values (p_comp, btrim(p_name), p_capacity)
    returning id into v_id;
  else
    update public.event_rooms r set name = btrim(p_name), capacity = p_capacity
     where r.id = p_id and r.competition_id = p_comp
    returning r.id into v_id;
    if v_id is null then raise exception 'no such room' using errcode = '22023'; end if;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'this event has a room with that name already' using errcode = '22023';
end
$$;

/** Removes a room; its sessions stay, with no room. */
create function public.delete_event_room(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.programme_guard(p_comp, 'event_programme');
  delete from public.event_rooms r where r.id = p_id and r.competition_id = p_comp;
end
$$;

/**
 * Adds (p_id null) or changes a session: p holds title, about, starts_at, ends_at, room (a room
 * of this event, or null), capacity (null: the room's) and speakers (up to six names).
 */
create function public.save_event_session(p_comp uuid, p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_about text := nullif(btrim(coalesce(p ->> 'about', '')), '');
  v_starts timestamptz := (p ->> 'starts_at')::timestamptz;
  v_ends timestamptz := (p ->> 'ends_at')::timestamptz;
  v_room uuid := nullif(p ->> 'room', '')::uuid;
  v_capacity int := nullif(p ->> 'capacity', '')::int;
  v_speakers text[];
begin
  perform public.programme_guard(p_comp, 'event_programme');
  select coalesce(array_agg(btrim(x) order by n), '{}') into v_speakers
    from jsonb_array_elements_text(coalesce(p -> 'speakers', '[]'::jsonb)) with ordinality as e(x, n)
   where btrim(x) <> '';
  if cardinality(v_speakers) > 6 then
    raise exception 'at most six speakers per session' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_speakers) x where char_length(x) not between 2 and 80) then
    raise exception 'each speaker''s name is 2 to 80 letters' using errcode = '22023';
  end if;
  if public.words_flagged(v_title) or public.words_flagged(v_about)
     or public.words_flagged(array_to_string(v_speakers, ' ')) then
    raise exception 'the session has a word that isn''t allowed' using errcode = '22023';
  end if;
  if v_starts is null or v_ends is null or v_ends <= v_starts then
    raise exception 'a session ends after it starts' using errcode = '22023';
  end if;
  if v_room is not null and not exists (select 1 from public.event_rooms r
                                         where r.id = v_room and r.competition_id = p_comp) then
    raise exception 'no such room' using errcode = '22023';
  end if;
  if v_room is not null and exists (
       select 1 from public.event_sessions s
        where s.room_id = v_room and s.id is distinct from p_id
          and s.starts_at < v_ends and v_starts < s.ends_at) then
    raise exception 'this room has another session then' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.event_sessions s where s.competition_id = p_comp) >= 200 then
      raise exception 'at most 200 sessions per event' using errcode = '22023';
    end if;
    insert into public.event_sessions (competition_id, title, about, starts_at, ends_at, room_id,
      capacity, speakers)
    values (p_comp, v_title, v_about, v_starts, v_ends, v_room, v_capacity, v_speakers)
    returning id into v_id;
  else
    update public.event_sessions s set title = v_title, about = v_about, starts_at = v_starts,
      ends_at = v_ends, room_id = v_room, capacity = v_capacity, speakers = v_speakers
     where s.id = p_id and s.competition_id = p_comp
    returning s.id into v_id;
    if v_id is null then raise exception 'no such session' using errcode = '22023'; end if;
  end if;
  return v_id;
end
$$;

create function public.delete_event_session(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.programme_guard(p_comp, 'event_programme');
  delete from public.event_sessions s where s.id = p_id and s.competition_id = p_comp;
end
$$;

/** Sets (or, with null, clears) the event's stream link. */
create function public.set_event_stream(p_comp uuid, p_url text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_url text := nullif(btrim(coalesce(p_url, '')), '');
begin
  perform public.programme_guard(p_comp, 'event_stream');
  if v_url is not null and (v_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^\s]*)?$'
                            or char_length(v_url) > 300) then
    raise exception 'the stream''s address starts with https:// (at most 300 letters)'
      using errcode = '22023';
  end if;
  update public.competitions c set stream_url = v_url where c.id = p_comp;
  perform public.write_audit('events.stream_set', 'competition:' || p_comp, null,
    jsonb_build_object('url', v_url), null);
end
$$;

revoke all on function public.programme_guard(uuid, text), public.event_programme(uuid),
  public.events_with_programme(), public.save_event_room(uuid, uuid, text, integer),
  public.delete_event_room(uuid, uuid), public.save_event_session(uuid, uuid, jsonb),
  public.delete_event_session(uuid, uuid), public.set_event_stream(uuid, text)
  from public, anon, authenticated;
grant execute on function public.event_programme(uuid), public.events_with_programme()
  to anon, authenticated;
grant execute on function public.save_event_room(uuid, uuid, text, integer),
  public.delete_event_room(uuid, uuid), public.save_event_session(uuid, uuid, jsonb),
  public.delete_event_session(uuid, uuid), public.set_event_stream(uuid, text)
  to authenticated;
