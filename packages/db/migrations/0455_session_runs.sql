-- Event builder EV-SF-g2b (docs/specs/event-builder.md EV-93): interview slots and the public
-- viewing made on the programme in one go. make_event_session_run makes a run of back-to-back
-- sessions (default 10 minutes each, an optional gap, one room, seats per slot) between two times,
-- each titled with its number ("Interview 1", "Interview 2"…; the title comes from the organiser's
-- page in their language), and optionally one more session for the public viewing, all through
-- save_event_session (migration 0294), so every rule there holds: the organiser only, the module
-- on, blocked words refused, a room never holding two sessions at once, at most 200 sessions per
-- event. It all happens in one transaction: if any slot can't be made, none is.
-- Slots with seats are booked as any session is (migration 0295).
-- Threat notes: no personal data; the same caller and module checks as each session.

create function public.make_event_session_run(p_comp uuid, p jsonb) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_title text := btrim(coalesce(p ->> 'title', ''));
  v_from timestamptz := (p ->> 'from')::timestamptz;
  v_to timestamptz := (p ->> 'to')::timestamptz;
  v_minutes int := coalesce(nullif(p ->> 'minutes', '')::int, 10);
  v_gap int := coalesce(nullif(p ->> 'gap', '')::int, 0);
  v_at timestamptz;
  v_n int := 0;
  v_view jsonb := p -> 'viewing';
begin
  perform public.programme_guard(p_comp, 'event_programme');
  if char_length(v_title) not between 2 and 90 then
    raise exception 'the slots'' title is 2 to 90 letters' using errcode = '22023';
  end if;
  if v_minutes not between 5 and 120 then
    raise exception 'each slot is 5 to 120 minutes' using errcode = '22023';
  end if;
  if v_gap not between 0 and 60 then
    raise exception 'the gap between slots is 0 to 60 minutes' using errcode = '22023';
  end if;
  if v_from is null or v_to is null or v_to <= v_from
     or v_to > v_from + interval '24 hours' then
    raise exception 'the slots end after they start, on one day' using errcode = '22023';
  end if;
  v_at := v_from;
  while v_at + make_interval(mins => v_minutes) <= v_to loop
    v_n := v_n + 1;
    if v_n > 60 then
      raise exception 'at most 60 slots at a time' using errcode = '22023';
    end if;
    perform public.save_event_session(p_comp, null, jsonb_build_object(
      'title', v_title || ' ' || v_n,
      'about', p ->> 'about',
      'starts_at', v_at,
      'ends_at', v_at + make_interval(mins => v_minutes),
      'room', p ->> 'room',
      'capacity', p ->> 'capacity'));
    v_at := v_at + make_interval(mins => v_minutes + v_gap);
  end loop;
  if v_n = 0 then
    raise exception 'no slot fits between those times' using errcode = '22023';
  end if;
  if v_view is not null and jsonb_typeof(v_view) = 'object' then
    perform public.save_event_session(p_comp, null, jsonb_build_object(
      'title', v_view ->> 'title',
      'about', v_view ->> 'about',
      'starts_at', v_view ->> 'starts_at',
      'ends_at', v_view ->> 'ends_at',
      'room', v_view ->> 'room',
      'capacity', v_view ->> 'capacity'));
  end if;
  return v_n;
end
$$;

revoke all on function public.make_event_session_run(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.make_event_session_run(uuid, jsonb) to authenticated;
