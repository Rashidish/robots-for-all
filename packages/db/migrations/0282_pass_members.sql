-- Event builder EV-h part 2 (docs/specs/event-builder.md EV-35): the check-in desk ticks a team's
-- members present after scanning its pass, so the desk's keys carry each team's members
-- (nicknames, as event day already shows them) and a guest team's size.

/**
 * The check-in desk's keys (EV-37): every live pass of the event with its secret and whether it
 * has arrived today, so the desk checks codes without signal. Audited. Now (0282) with a team's
 * members' nicknames to tick present (EV-35), as event day already shows them, and a guest team's
 * size (its names stay encrypted).
 */
create or replace function public.event_pass_keys(p_id uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if not public.runs_check_in(p_id) then
    raise exception 'only the check-in desk gets the event''s passes' using errcode = '42501';
  end if;
  perform public.ensure_event_passes(p_id);
  select coalesce(jsonb_agg(public.pass_json(p) || jsonb_build_object(
           'arrived', exists (select 1 from public.event_pass_scans s
                               where s.pass_id = p.id and s.direction = 'in'
                                 and s.day = public.venue_day(now())),
           'members', case when p.kind = 'team' then
             coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'nickname', l.nickname)
                                        order by l.nickname)
                         from public.competition_team_members m
                         join public.learners l on l.id = m.learner_id
                        where m.team_id = p.team_id), '[]'::jsonb) end,
           'guest_size', (select count(*) from public.competition_teams t
                            join public.guest_members g on g.team_id = t.guest_team_id
                           where t.id = p.team_id))
           order by p.kind, p.created_at), '[]')
    into v_out
    from public.event_passes p
   where p.competition_id = p_id and p.cancelled_at is null;
  perform public.write_audit('passes.keys', 'competition:' || p_id, null,
    jsonb_build_object('passes', jsonb_array_length(v_out)), null);
  return v_out;
end
$$;
