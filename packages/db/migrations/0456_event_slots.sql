-- Event builder EV-SF-g2b (docs/specs/event-builder.md EV-93): interview slots and the public
-- viewing made on the programme in one go. make_event_slots(id, p) adds back-to-back sessions of
-- the same length (5 to 60 minutes, 10 to start on the page) from a first start to a last end,
-- each titled "<title> <n>" with the seats given (1 to start: one ticket books a slot, as
-- session booking does, migration 0295), in a room or none, and, with p.viewing, one more
-- session for the public viewing (no seats: anyone comes along). Each session goes through
-- save_event_session (migration 0294), so the organiser-only guard, the module, blocked words,
-- the room clash and the 200-session limit all hold; one call is one transaction, so a clash
-- in any slot makes none of them.
-- Threat notes: organiser only, no personal data (titles are the organiser's words, checked for
-- blocked words); at most 60 slots per call and 200 sessions per event, so a call can't flood
-- the programme.

/**
 * Makes slots and, optionally, the public viewing. p holds title (2 to 90 letters), starts_at,
 * ends_at (the first slot's start and the last slot's latest end, the same day), minutes (5 to
 * 60), gap (0 to 30 minutes between slots), seats (1 to 100, or null for the room's), room (a
 * room of this event, or null) and viewing ({ title, starts_at, ends_at, room } or null).
 * Returns how many sessions were made.
 */
create function public.make_event_slots(p_comp uuid, p jsonb) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_starts timestamptz := (p ->> 'starts_at')::timestamptz;
  v_ends timestamptz := (p ->> 'ends_at')::timestamptz;
  v_minutes int := coalesce(nullif(p ->> 'minutes', '')::int, 10);
  v_gap int := coalesce(nullif(p ->> 'gap', '')::int, 0);
  v_seats int := nullif(p ->> 'seats', '')::int;
  v_room text := nullif(p ->> 'room', '');
  v_view jsonb := nullif(p -> 'viewing', 'null'::jsonb);
  v_at timestamptz;
  v_n int := 0;
begin
  perform public.programme_guard(p_comp, 'event_programme');
  if char_length(v_title) not between 2 and 90 then
    raise exception 'the slots'' title is 2 to 90 letters' using errcode = '22023';
  end if;
  if v_minutes not between 5 and 60 then
    raise exception 'a slot is 5 to 60 minutes' using errcode = '22023';
  end if;
  if v_gap not between 0 and 30 then
    raise exception 'the gap between slots is 0 to 30 minutes' using errcode = '22023';
  end if;
  if v_seats is not null and v_seats not between 1 and 100 then
    raise exception 'a slot has 1 to 100 seats' using errcode = '22023';
  end if;
  if v_starts is null or v_ends is null or v_ends <= v_starts
     or v_ends > v_starts + interval '24 hours' then
    raise exception 'the slots end after they start, the same day' using errcode = '22023';
  end if;
  if v_starts + make_interval(mins => v_minutes) > v_ends then
    raise exception 'no slot fits between those times' using errcode = '22023';
  end if;
  if floor((extract(epoch from (v_ends - v_starts)) / 60 + v_gap) / (v_minutes + v_gap)) > 60 then
    raise exception 'at most 60 slots at a time' using errcode = '22023';
  end if;

  v_at := v_starts;
  while v_at + make_interval(mins => v_minutes) <= v_ends loop
    v_n := v_n + 1;
    perform public.save_event_session(p_comp, null, jsonb_build_object(
      'title', v_title || ' ' || v_n,
      'starts_at', v_at,
      'ends_at', v_at + make_interval(mins => v_minutes),
      'room', v_room,
      'capacity', v_seats,
      'speakers', '[]'::jsonb));
    v_at := v_at + make_interval(mins => v_minutes + v_gap);
  end loop;

  if v_view is not null then
    perform public.save_event_session(p_comp, null, jsonb_build_object(
      'title', btrim(coalesce(v_view ->> 'title', '')),
      'starts_at', v_view ->> 'starts_at',
      'ends_at', v_view ->> 'ends_at',
      'room', nullif(v_view ->> 'room', ''),
      'capacity', null,
      'speakers', '[]'::jsonb));
    v_n := v_n + 1;
  end if;
  return v_n;
end
$$;

revoke all on function public.make_event_slots(uuid, jsonb) from public, anon;
grant execute on function public.make_event_slots(uuid, jsonb) to authenticated;
