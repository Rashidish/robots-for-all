-- Event builder EV-k3b (docs/specs/event-builder.md EV-58): the volunteer shifts block, with its
-- own module (EV-50) and price item (EV-47).
--
-- Shifts: the organiser's list of jobs at set times ("Help desk", 08:00 to 10:00, 3 people,
--   "Main hall"). Only the organiser changes them; blocked words are refused.
-- Who works them: the event's staff (its judges and volunteers, competition_judges), all adults.
--   A staff member takes a shift or gives it up; the organiser puts staff on shifts and takes them
--   off. A shift never has more people than it needs, and nobody is on two shifts at once.
-- The roster: the organiser sees who is on each shift (display names, as on the staff list); a
--   staff member sees how many places are free and their own shifts, never the others' names.
--   Leaving the staff list takes the person off every shift. The organiser's changes are audited.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_shifts', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_shifts', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_shifts');
insert into public.event_services (id, kind, module) values ('volunteer_shifts', 'block', 'event_shifts');

create table public.event_shifts (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  place text check (char_length(place) <= 40),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  needed integer not null check (needed between 1 and 50),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '16 hours')
);
create index event_shifts_competition on public.event_shifts (competition_id, starts_at);
alter table public.event_shifts enable row level security;
revoke all on public.event_shifts from public, anon, authenticated;

create table public.event_shift_people (
  shift_id uuid not null references public.event_shifts (id) on delete cascade,
  competition_id uuid not null,
  user_id uuid not null,
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (shift_id, user_id),
  -- Off the staff list, off every shift.
  foreign key (competition_id, user_id)
    references public.competition_judges (competition_id, user_id) on delete cascade
);
create index event_shift_people_user on public.event_shift_people (competition_id, user_id);
alter table public.event_shift_people enable row level security;
revoke all on public.event_shift_people from public, anon, authenticated;

/** Only the event's organiser changes the shifts, and only while their module is on. */
create function public.shifts_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser changes its shifts' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_shifts') then
    raise exception 'volunteer shifts are switched off for this event' using errcode = '42501';
  end if;
end
$$;

/** Is the signed-in adult on this event's staff list? */
create function public.on_event_staff(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_adult() is not null
     and exists (select 1 from public.competition_judges j
                  where j.competition_id = p_comp and j.user_id = public.current_adult())
$$;

/**
 * The shifts for the organiser and the event's staff: each with its free places and whether the
 * caller is on it; the organiser also gets who is on each and the staff to choose from. Null for
 * anyone else, or while the module is off (then on = false).
 */
create function public.event_shifts(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_edit boolean := public.confirms_results(p_comp);
  v_on boolean := public.event_module_on(p_comp, 'event_shifts');
  v_me uuid := public.current_adult();
begin
  if v_me is null or not (v_edit or public.on_event_staff(p_comp)) then return null; end if;
  return jsonb_build_object(
    'id', p_comp,
    'name', (select c.name from public.competitions c where c.id = p_comp),
    'on', v_on,
    'can_edit', v_edit,
    'on_staff', public.on_event_staff(p_comp),
    'shifts', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'name', s.name, 'place', s.place,
                'starts_at', s.starts_at, 'ends_at', s.ends_at, 'needed', s.needed,
                'taken', (select count(*)::int from public.event_shift_people p
                           where p.shift_id = s.id),
                'mine', exists (select 1 from public.event_shift_people p
                                 where p.shift_id = s.id and p.user_id = v_me),
                'people', case when v_edit then (select coalesce(jsonb_agg(jsonb_build_object(
                            'user', p.user_id,
                            'name', coalesce(a.display_name, '?'))
                            order by lower(coalesce(a.display_name, ''))), '[]')
                            from public.event_shift_people p
                            left join public.adults a on a.user_id = p.user_id
                           where p.shift_id = s.id) end)
                order by s.starts_at, lower(s.name)), '[]')
                from public.event_shifts s where s.competition_id = p_comp)
              else '[]'::jsonb end,
    'staff', case when v_edit and v_on then (select coalesce(jsonb_agg(jsonb_build_object(
               'user', j.user_id, 'name', coalesce(a.display_name, '?'))
               order by lower(coalesce(a.display_name, ''))), '[]')
               from public.competition_judges j
               left join public.adults a on a.user_id = j.user_id
              where j.competition_id = p_comp)
             else '[]'::jsonb end);
end
$$;

/** The events whose shifts the caller runs or works (for the Shifts link on their cards). */
create function public.events_with_shifts() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct s.competition_id), '{}')
    from public.event_shifts s
   where public.current_adult() is not null
     and public.event_module_on(s.competition_id, 'event_shifts')
     and (public.on_event_staff(s.competition_id) or public.confirms_results(s.competition_id))
$$;

/** Adds (p_id null) or changes a shift. Returns its id. */
create function public.save_event_shift(p_comp uuid, p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text := btrim(coalesce(p ->> 'name', ''));
  v_place text := nullif(btrim(coalesce(p ->> 'place', '')), '');
  v_starts timestamptz := (p ->> 'starts_at')::timestamptz;
  v_ends timestamptz := (p ->> 'ends_at')::timestamptz;
  v_needed integer := (p ->> 'needed')::integer;
begin
  perform public.shifts_guard(p_comp);
  if char_length(v_name) not between 2 and 60 then
    raise exception 'a shift''s name is 2 to 60 letters' using errcode = '22023';
  end if;
  if char_length(coalesce(v_place, '')) > 40 then
    raise exception 'a shift''s place is at most 40 letters' using errcode = '22023';
  end if;
  if public.words_flagged(v_name) or public.words_flagged(v_place) then
    raise exception 'the shift has a word that isn''t allowed' using errcode = '22023';
  end if;
  if v_starts is null or v_ends is null or v_ends <= v_starts
     or v_ends - v_starts > interval '16 hours' then
    raise exception 'a shift ends after it starts, at most 16 hours later' using errcode = '22023';
  end if;
  if v_needed is null or v_needed not between 1 and 50 then
    raise exception 'a shift needs 1 to 50 people' using errcode = '22023';
  end if;
  if p_id is null then
    if (select count(*) from public.event_shifts s where s.competition_id = p_comp) >= 100 then
      raise exception 'at most 100 shifts per event' using errcode = '22023';
    end if;
    insert into public.event_shifts (competition_id, name, place, starts_at, ends_at, needed)
    values (p_comp, v_name, v_place, v_starts, v_ends, v_needed) returning id into v_id;
  else
    if v_needed < (select count(*) from public.event_shift_people x where x.shift_id = p_id) then
      raise exception 'more people are on this shift than that' using errcode = '22023';
    end if;
    if exists (select 1 from public.event_shift_people x
                join public.event_shift_people y
                  on y.user_id = x.user_id and y.competition_id = x.competition_id
                 and y.shift_id <> x.shift_id
                join public.event_shifts o on o.id = y.shift_id
               where x.shift_id = p_id and o.starts_at < v_ends and v_starts < o.ends_at) then
      raise exception 'someone on this shift has another shift then' using errcode = '22023';
    end if;
    update public.event_shifts s set name = v_name, place = v_place, starts_at = v_starts,
      ends_at = v_ends, needed = v_needed
     where s.id = p_id and s.competition_id = p_comp returning s.id into v_id;
    if v_id is null then raise exception 'no such shift' using errcode = '22023'; end if;
  end if;
  return v_id;
end
$$;

create function public.delete_event_shift(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.shifts_guard(p_comp);
  delete from public.event_shifts s where s.id = p_id and s.competition_id = p_comp;
end
$$;

/** Puts a staff member on a shift: places left, no other shift at the same time. */
create function public.put_on_shift(p_shift uuid, p_user uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s public.event_shifts;
begin
  select * into s from public.event_shifts where id = p_shift for update;
  if s.id is null then raise exception 'no such shift' using errcode = '22023'; end if;
  if exists (select 1 from public.event_shift_people p
              where p.shift_id = p_shift and p.user_id = p_user) then
    return;
  end if;
  if not exists (select 1 from public.competition_judges j
                  where j.competition_id = s.competition_id and j.user_id = p_user) then
    raise exception 'only the event''s staff work its shifts' using errcode = '22023';
  end if;
  if s.ends_at <= now() then
    raise exception 'this shift is over' using errcode = '22023';
  end if;
  if (select count(*) from public.event_shift_people p where p.shift_id = p_shift) >= s.needed then
    raise exception 'this shift has all the people it needs' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_shift_people p
               join public.event_shifts o on o.id = p.shift_id
              where p.competition_id = s.competition_id and p.user_id = p_user
                and o.starts_at < s.ends_at and s.starts_at < o.ends_at) then
    raise exception 'that person has another shift then' using errcode = '22023';
  end if;
  insert into public.event_shift_people (shift_id, competition_id, user_id, added_by)
  values (p_shift, s.competition_id, p_user, public.current_adult());
end
$$;

/** A staff member takes a shift. */
create function public.take_shift(p_shift uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
  v_comp uuid := (select s.competition_id from public.event_shifts s where s.id = p_shift);
begin
  if v_comp is null then raise exception 'no such shift' using errcode = '22023'; end if;
  if not public.event_module_on(v_comp, 'event_shifts') then
    raise exception 'volunteer shifts are switched off for this event' using errcode = '42501';
  end if;
  if not public.on_event_staff(v_comp) then
    raise exception 'only the event''s staff take its shifts' using errcode = '42501';
  end if;
  perform public.put_on_shift(p_shift, v_me);
end
$$;

/** A staff member gives up a shift (before it starts). */
create function public.give_up_shift(p_shift uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  if exists (select 1 from public.event_shifts s where s.id = p_shift and s.starts_at <= now()) then
    raise exception 'this shift has started: ask the organiser' using errcode = '22023';
  end if;
  delete from public.event_shift_people p where p.shift_id = p_shift and p.user_id = v_me;
end
$$;

/** The organiser puts a staff member on a shift (p_on) or takes them off. Audited. */
create function public.set_shift_person(p_shift uuid, p_user uuid, p_on boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_comp uuid := (select s.competition_id from public.event_shifts s where s.id = p_shift);
begin
  if v_comp is null then raise exception 'no such shift' using errcode = '22023'; end if;
  perform public.shifts_guard(v_comp);
  if p_on then
    perform public.put_on_shift(p_shift, p_user);
  else
    delete from public.event_shift_people p where p.shift_id = p_shift and p.user_id = p_user;
  end if;
  perform public.write_audit(case when p_on then 'events.shift_on' else 'events.shift_off' end,
    'competition:' || v_comp, null, jsonb_build_object('shift', p_shift, 'user', p_user), null);
end
$$;

revoke all on function public.shifts_guard(uuid), public.on_event_staff(uuid),
  public.event_shifts(uuid), public.events_with_shifts(),
  public.save_event_shift(uuid, uuid, jsonb), public.delete_event_shift(uuid, uuid),
  public.put_on_shift(uuid, uuid), public.take_shift(uuid), public.give_up_shift(uuid),
  public.set_shift_person(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.event_shifts(uuid), public.events_with_shifts(),
  public.save_event_shift(uuid, uuid, jsonb), public.delete_event_shift(uuid, uuid),
  public.take_shift(uuid), public.give_up_shift(uuid), public.set_shift_person(uuid, uuid, boolean)
  to authenticated;
