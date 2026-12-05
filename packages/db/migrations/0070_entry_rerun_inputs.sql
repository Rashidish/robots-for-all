-- Competitions CPT-2b part 1 (spec CP-5a, CP-5b): each simulator entry keeps what a rerun of its
-- program needs: the on-screen micro:bit's random seed and the recorded robot calls, compactly as
-- [step, call, value] with call 0 motor_left, 1 motor_right, 2 stop, 3 pen, and the learner's
-- inputs (buttons, touch pins, sliders, gestures) as [ms, id, value]. Entries made before
-- this have neither and are never rerun. The rerun itself and its results come in part 2.

alter table public.competition_entries
  add column random_seed bigint check (random_seed between 0 and 4294967295),
  add column calls jsonb check (
    calls is null or (jsonb_typeof(calls) = 'array' and jsonb_array_length(calls) <= 20000)
  ),
  add column inputs jsonb check (
    inputs is null or (jsonb_typeof(inputs) = 'array' and jsonb_array_length(inputs) <= 2000)
  );

drop function public.record_competition_entry(
  uuid, text, text, text, text, int, int, int, numeric, jsonb
);

/** As in 0049, keeping the seed, the calls and the inputs (written only by the competition service). */
create function public.record_competition_entry(
  p_ticket uuid, p_world text, p_program_hash text, p_program text, p_status text,
  p_time_ms int, p_score int, p_bumps int, p_distance numeric, p_report jsonb,
  p_seed bigint default null, p_calls jsonb default null, p_inputs jsonb default null
) returns table (entry uuid, attempts int, best uuid)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  k public.competition_tickets;
  v_max smallint;
  v_used int;
  v_entry uuid;
  v_best uuid;
begin
  delete from public.competition_tickets t where t.id = p_ticket and t.expires_at >= now()
  returning * into k;
  if not found then
    raise exception 'this entry''s ticket has run out: send it again' using errcode = '22023';
  end if;
  select c.max_attempts into v_max from public.competitions c where c.id = k.competition_id
     for update;
  select count(*)::int into v_used from public.competition_entries e
   where e.competition_id = k.competition_id
     and case when k.team_id is not null then e.team_id = k.team_id
              else e.team_id is null and e.learner_id is not distinct from k.learner_id
                   and e.user_id is not distinct from k.user_id end;
  if v_used >= v_max then
    raise exception 'no attempts left' using errcode = '22023';
  end if;
  insert into public.competition_entries
    (competition_id, learner_id, user_id, team_id, world_id, saved_at, program_hash, program,
     status, time_ms, score, bumps, distance, report, random_seed, calls, inputs)
  values
    (k.competition_id, k.learner_id, k.user_id, k.team_id, p_world, k.saved_at, p_program_hash,
     p_program, p_status, p_time_ms, p_score, coalesce(p_bumps, 0), coalesce(p_distance, 0),
     p_report, p_seed, p_calls, p_inputs)
  returning id into v_entry;
  select e.id into v_best from public.competition_entries e
   where e.competition_id = k.competition_id
     and case when k.team_id is not null then e.team_id = k.team_id
              else e.team_id is null and e.learner_id is not distinct from k.learner_id
                   and e.user_id is not distinct from k.user_id end
   order by (e.status = 'done') desc, e.score desc nulls last, e.time_ms, e.saved_at
   limit 1;
  return query select v_entry, v_used + 1, v_best;
end
$$;

revoke all on function public.record_competition_entry(
  uuid, text, text, text, text, int, int, int, numeric, jsonb, bigint, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.record_competition_entry(
  uuid, text, text, text, text, int, int, int, numeric, jsonb, bigint, jsonb, jsonb
) to service_role;
