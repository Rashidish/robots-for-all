-- The Build · the winning run on the special edition's world (docs/specs/the-build.md TB-21,
-- TB-i2c): the recorded robot calls of the bracket winner's entry, which the back office replays
-- on the world (packages/thebuild/src/trail.ts) to draw page 3's trail. The leaderboard gives no
-- entry, so the winner's is the finished entry with the winning score and time; when more than one
-- entrant has exactly that score and time, there is no trail rather than someone else's run.
-- Calls only: no program, no names.

create function public.newsletter_special_run(p_competition uuid, p_bracket text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  w record;
  n int;
  out jsonb;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  select * into c from public.competitions x
   where x.id = p_competition and (x.official or x.visibility = 'public')
     and x.hidden_at is null and not x.needs_check and x.results_confirmed_at is not null;
  if c.id is null then
    return null;
  end if;
  select r.score, r.time_ms into w from public.newsletter_special_rows(c.id) r
   where r.bracket = p_bracket and r.place = 1
   limit 1;
  if not found then
    return null;
  end if;
  select count(distinct coalesce(e.team_id::text, e.learner_id::text, e.user_id::text)) into n
    from public.competition_entries e
   where e.competition_id = c.id and e.status = 'done'
     and e.score is not distinct from w.score and e.time_ms is not distinct from w.time_ms;
  if n <> 1 then
    return null;
  end if;
  select jsonb_build_object('world', e.world_id, 'calls', e.calls, 'time_ms', e.time_ms) into out
    from public.competition_entries e
   where e.competition_id = c.id and e.status = 'done' and e.calls is not null
     and e.score is not distinct from w.score and e.time_ms is not distinct from w.time_ms
   order by e.saved_at
   limit 1;
  return out;
end
$$;

revoke all on function public.newsletter_special_run(uuid, text) from public, anon;
grant execute on function public.newsletter_special_run(uuid, text) to authenticated;
