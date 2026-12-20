-- Event builder EV-k3f (docs/specs/event-builder.md EV-58): the hackathon block's demo slots, part
-- of the hackathon module (migration 0300).
--
-- Slots: the organiser makes a run of demo slots (a first time, minutes each, a gap, how many, and
--   a place such as "Main hall"), inside the event's dates, at most 200 per event; and deletes one.
-- Booking: one slot per team. The organiser puts any of the event's teams in a slot; a teacher
--   books a free slot for one of their own class's teams, and gives it back, until the slot starts.
-- Who sees the slots: anyone the hackathon page shows (the organiser, teachers of classes that may
--   enter, learners who can see the event): times, places and team names only, as on the big
--   screen. Never a learner's name.

create table public.event_demo_slots (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  starts_at timestamptz not null,
  minutes integer not null check (minutes between 2 and 60),
  place text check (char_length(place) <= 40),
  team_id uuid unique references public.competition_teams (id) on delete set null,
  booked_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index event_demo_slots_competition on public.event_demo_slots (competition_id, starts_at);
alter table public.event_demo_slots enable row level security;
revoke all on public.event_demo_slots from public, anon, authenticated;

/** Does the caller see this event's hackathon page (and so its demo slots)? */
create function public.sees_hackathon(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.event_module_on(p_comp, 'event_hackathon')
     and (public.confirms_results(p_comp)
          or cardinality(public.hackathon_my_classes(p_comp)) > 0
          or (public.current_learner() is not null and public.can_see_competition(p_comp)))
$$;

/**
 * The demo slots in time order, each with its team's name; for the organiser and teachers, the
 * teams they may book (the organiser: every team; a teacher: their classes' teams) and whether
 * each slot's team is one of theirs; for a learner, which slot is their team's. Null for anyone
 * the hackathon page doesn't show.
 */
create function public.event_demo_slots(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_edit boolean := public.confirms_results(p_comp);
  v_classes uuid[] := public.hackathon_my_classes(p_comp);
  v_learner uuid := public.current_learner();
  v_my_team uuid;
begin
  if not public.sees_hackathon(p_comp) then return null; end if;
  if v_learner is not null then
    select m.team_id into v_my_team from public.competition_team_members m
     where m.competition_id = p_comp and m.learner_id = v_learner;
  end if;
  return jsonb_build_object(
    'can_edit', v_edit,
    'slots', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'starts_at', s.starts_at, 'minutes', s.minutes, 'place', s.place,
        'team', t.name,
        'mine', s.team_id is not null
                and (s.team_id = v_my_team or v_edit or t.class_id = any (v_classes)),
        'team_id', case when v_edit or t.class_id = any (v_classes) then s.team_id end)
        order by s.starts_at, s.place nulls first), '[]')
        from public.event_demo_slots s
        left join public.competition_teams t on t.id = s.team_id
       where s.competition_id = p_comp),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name,
        'booked', exists (select 1 from public.event_demo_slots s where s.team_id = t.id))
        order by lower(t.name)), '[]')
        from public.competition_teams t
       where t.competition_id = p_comp and (v_edit or t.class_id = any (v_classes))));
end
$$;

/** The organiser makes a run of slots; returns how many. */
create function public.make_demo_slots(p_comp uuid, p_first timestamptz, p_minutes int, p_gap int,
  p_count int, p_place text) returns int
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_place text := nullif(btrim(coalesce(p_place, '')), '');
  v_step interval;
  v_last timestamptz;
begin
  perform public.hackathon_guard(p_comp);
  select * into c from public.competitions where id = p_comp;
  if p_minutes is null or p_minutes not between 2 and 60 then
    raise exception 'a demo slot is 2 to 60 minutes' using errcode = '22023';
  end if;
  if p_gap is null or p_gap not between 0 and 60 then
    raise exception 'the gap is 0 to 60 minutes' using errcode = '22023';
  end if;
  if p_count is null or p_count not between 1 and 60 then
    raise exception 'make 1 to 60 slots at a time' using errcode = '22023';
  end if;
  if v_place is not null and (char_length(v_place) > 40 or public.words_flagged(v_place)) then
    raise exception 'the place has at most 40 letters and no blocked words' using errcode = '22023';
  end if;
  v_step := make_interval(mins => p_minutes + p_gap);
  v_last := p_first + v_step * (p_count - 1) + make_interval(mins => p_minutes);
  if p_first is null or p_first < c.opens_at or v_last > c.closes_at then
    raise exception 'demo slots fall inside the event''s dates' using errcode = '22023';
  end if;
  if (select count(*) from public.event_demo_slots s where s.competition_id = p_comp) + p_count > 200 then
    raise exception 'an event has at most 200 demo slots' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_demo_slots s, generate_series(0, p_count - 1) g(i)
              where s.competition_id = p_comp and s.place is not distinct from v_place
                and s.starts_at < p_first + v_step * g.i + make_interval(mins => p_minutes)
                and p_first + v_step * g.i < s.starts_at + make_interval(mins => s.minutes)) then
    raise exception 'these slots overlap slots already in that place' using errcode = '22023';
  end if;
  insert into public.event_demo_slots (competition_id, starts_at, minutes, place)
  select p_comp, p_first + v_step * g.i, p_minutes, v_place from generate_series(0, p_count - 1) g(i);
  perform public.write_audit('events.demo_slots', 'competition:' || p_comp, null,
    jsonb_build_object('made', p_count, 'first', p_first), null);
  return p_count;
end
$$;

/** The organiser deletes a slot (its team, if any, can book another). */
create function public.delete_demo_slot(p_slot uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_comp uuid := (select s.competition_id from public.event_demo_slots s where s.id = p_slot);
begin
  if v_comp is null then raise exception 'no such slot' using errcode = '22023'; end if;
  perform public.hackathon_guard(v_comp);
  delete from public.event_demo_slots where id = p_slot;
end
$$;

/**
 * Books a slot for a team (p_team) or gives it back (p_team null): the organiser for any of the
 * event's teams; a teacher only for their own class's teams. Only before the slot starts; a slot
 * holds one team and a team one slot.
 */
create function public.book_demo_slot(p_slot uuid, p_team uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s public.event_demo_slots;
  v_edit boolean;
  v_class uuid;
begin
  select * into s from public.event_demo_slots where id = p_slot for update;
  if not found then raise exception 'no such slot' using errcode = '22023'; end if;
  if not public.event_module_on(s.competition_id, 'event_hackathon') then
    raise exception 'the hackathon is switched off for this event' using errcode = '42501';
  end if;
  v_edit := public.confirms_results(s.competition_id);
  if now() >= s.starts_at and not v_edit then
    raise exception 'this slot has started' using errcode = '22023';
  end if;
  if p_team is null then
    if s.team_id is null then return; end if;
    select t.class_id into v_class from public.competition_teams t where t.id = s.team_id;
    if not (v_edit or public.is_class_staff(v_class)) then
      raise exception 'only the organiser or the team''s teacher gives a slot back'
        using errcode = '42501';
    end if;
    update public.event_demo_slots set team_id = null, booked_by = null where id = p_slot;
    return;
  end if;
  select t.class_id into v_class from public.competition_teams t
   where t.id = p_team and t.competition_id = s.competition_id;
  if not found then raise exception 'that team is not in this event' using errcode = '22023'; end if;
  if not (v_edit or public.is_class_staff(v_class)) then
    raise exception 'you book slots only for your own class''s teams' using errcode = '42501';
  end if;
  if s.team_id is not null and s.team_id <> p_team then
    raise exception 'this slot is taken' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_demo_slots x where x.team_id = p_team and x.id <> p_slot) then
    raise exception 'this team already has a demo slot' using errcode = '22023';
  end if;
  update public.event_demo_slots set team_id = p_team, booked_by = public.current_adult()
   where id = p_slot;
end
$$;

revoke all on function public.sees_hackathon(uuid), public.event_demo_slots(uuid),
  public.make_demo_slots(uuid, timestamptz, int, int, int, text), public.delete_demo_slot(uuid),
  public.book_demo_slot(uuid, uuid) from public, anon, authenticated;
grant execute on function public.event_demo_slots(uuid),
  public.make_demo_slots(uuid, timestamptz, int, int, int, text), public.delete_demo_slot(uuid),
  public.book_demo_slot(uuid, uuid) to authenticated;
