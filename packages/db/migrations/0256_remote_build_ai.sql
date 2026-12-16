-- Remote build challenges, part 3 (submissions SUB-4d3, competitions §9 step 9; assessment
-- spec's AI-first marking): the helper service scores each team's latest hand-in with the showcase
-- rubric after hand-ins close, as a provisional first score. People confirm what matters before
-- results can be confirmed: the top 3, any team within 5% of third place's score, and any score
-- the AI was unsure of (confidence under 0.6). A person's score always replaces the AI's.
--   * Behind the `ai_checks` legal switch (migration 0223), and only for hand-ins whose every
--     team member has the parent's own consent to AI checks; otherwise people score as before.
--   * The helper takes work under a random run id (submission_ai_runs), never a name, nickname,
--     team name or school; the files service hands over the photos for that run only
--     (ai_check_run_keys already reads any run).
--   * Fixed values only: four rubric points and a confidence. The AI's words are never kept.

create table public.competition_ai_scores (
  submission_id text not null references public.submissions (id) on delete cascade,
  version int not null,
  works smallint not null check (works between 0 and 5),
  design smallint not null check (design between 0 and 5),
  explain smallint not null check (explain between 0 and 5),
  teamwork smallint not null check (teamwork between 0 and 5),
  confidence numeric(3, 2) not null check (confidence between 0 and 1),
  model text not null,
  prompt_version text not null check (prompt_version ~ '^[a-z]+-[0-9]+$'),
  scored_at timestamptz not null default now(),
  primary key (submission_id, version)
);
alter table public.competition_ai_scores enable row level security;
revoke all on public.competition_ai_scores from public, anon, authenticated;

/** Each team's latest hand-in in a competition, with its AI score once there is one. */
create function public.remote_build_ai_results(p_id uuid)
returns table (team_id uuid, submission_id text, version int, works smallint, design smallint,
  explain smallint, teamwork smallint, total int, confidence numeric, scored_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select t.id, s.id, s.version, a.works, a.design, a.explain, a.teamwork,
         (a.works + a.design + a.explain + a.teamwork)::int, a.confidence, a.scored_at
    from public.competition_teams t
    join lateral (select * from public.submissions x
                   where x.context::text = 'competition' and x.context_ref = t.id::text
                   order by x.version desc limit 1) s on true
    join public.competition_ai_scores a on a.submission_id = s.id and a.version = s.version
   where t.competition_id = p_id
$$;
revoke all on function public.remote_build_ai_results(uuid) from public, anon, authenticated;

/**
 * The teams a person must score before results can be confirmed, and why: top3 (the AI's top 3
 * by total), near_cutoff (within 5% of third place's total) or unsure (confidence under 0.6).
 * A team a person has scored is never listed. Nothing is listed when the AI scored nobody.
 */
create function public.remote_build_needs_person(p_id uuid)
returns table (team_id uuid, why text)
language sql stable security definer
set search_path = ''
as $$
  with scored as (
    select a.*, rank() over (order by a.total desc) as place
      from public.remote_build_ai_results(p_id) a
  ), third as (
    select coalesce(min(s.total) filter (where s.place <= 3), 0) as total from scored s
  )
  select s.team_id,
         case when s.place <= 3 then 'top3'
              when s.total >= (select total from third) * 0.95 then 'near_cutoff'
              else 'unsure' end
    from scored s
   where (s.place <= 3 or s.total >= (select total from third) * 0.95 or s.confidence < 0.6)
     and not exists (select 1 from public.judged_runs(p_id) j where j.team_id = s.team_id)
$$;
revoke all on function public.remote_build_needs_person(uuid) from public, anon, authenticated;

/** Hand-ins of closed remote build challenges waiting for the AI's first score, for the helper. */
create function public.remote_build_ai_take(p_limit int default 5)
returns table (run_id uuid, brief text, notes text[], photo_keys text[])
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.submissions;
  v_run uuid;
  v_brief text;
begin
  if not public.legal_switch_on('ai_checks') then return; end if;
  for v in
    select s.* from public.submissions s
      join public.competition_teams t on t.id::text = s.context_ref
      join public.competitions c on c.id = t.competition_id
     where s.context::text = 'competition'
       and c.format::text = 'build_remote' and c.status = 'open'
       and c.results_confirmed_at is null and now() > c.closes_at
       and s.version = (select max(x.version) from public.submissions x
                         where x.context::text = 'competition' and x.context_ref = s.context_ref)
       and not exists (select 1 from public.competition_ai_scores a
                        where a.submission_id = s.id and a.version = s.version)
       and not exists (select 1 from public.submission_ai_runs r
                        where r.submission_id = s.id and r.version = s.version
                          and r.taken_at > now() - interval '15 minutes')
       and (select bool_and(public.has_ai_checks_consent(l)) from unnest(s.learner_ids) l)
       and exists (select 1 from public.submission_items i
                    where i.submission_id = s.id and i.hidden_at is null and not i.is_test
                      and i.type = 'photo' and public.ai_check_photo_ok(i.face_check))
     order by s.handed_in_at limit greatest(1, least(coalesce(p_limit, 5), 20))
       for update of s skip locked
  loop
    insert into public.submission_ai_runs (submission_id, version) values (v.id, v.version)
      returning id into v_run;
    select coalesce(c.description, '') into v_brief
      from public.competitions c join public.competition_teams t on t.competition_id = c.id
     where t.id::text = v.context_ref;
    return query select v_run, v_brief,
      array(select i.body from public.submission_items i
             where i.submission_id = v.id and i.type = 'notes' and i.hidden_at is null
             order by i.position),
      array(select i.object_key from public.submission_items i
             where i.submission_id = v.id and i.type = 'photo' and i.hidden_at is null
               and i.object_key is not null and public.ai_check_photo_ok(i.face_check)
             order by i.position limit 4);
  end loop;
end
$$;
revoke all on function public.remote_build_ai_take(int) from public, anon, authenticated;
grant execute on function public.remote_build_ai_take(int) to service_role;

/** The helper records the AI's rubric for a run; a stale run, or the switch off, records nothing. */
create function public.remote_build_ai_record(p_run uuid, p_works int, p_design int,
  p_explain int, p_teamwork int, p_confidence numeric, p_model text, p_prompt text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare r public.submission_ai_runs;
begin
  if not public.legal_switch_on('ai_checks') then return false; end if;
  select * into r from public.submission_ai_runs
   where id = p_run and taken_at > now() - interval '15 minutes';
  if r.id is null then return false; end if;
  if not exists (select 1 from public.submissions s
                  where s.id = r.submission_id and s.version = r.version
                    and s.context::text = 'competition') then
    return false;
  end if;
  insert into public.competition_ai_scores (submission_id, version, works, design, explain,
    teamwork, confidence, model, prompt_version)
  values (r.submission_id, r.version, greatest(0, least(5, p_works)),
    greatest(0, least(5, p_design)), greatest(0, least(5, p_explain)),
    greatest(0, least(5, p_teamwork)), greatest(0, least(1, p_confidence)), p_model, p_prompt)
  on conflict (submission_id, version) do nothing;
  delete from public.submission_ai_runs where id = p_run;
  return true;
end
$$;
revoke all on function public.remote_build_ai_record(uuid, int, int, int, int, numeric, text, text)
  from public, anon, authenticated;
grant execute on function public.remote_build_ai_record(uuid, int, int, int, int, numeric, text, text)
  to service_role;

/** For a judge: the AI's provisional scores and which teams a person must score. */
create function public.competition_ai_first_scores(p_id uuid)
returns table (team_id uuid, works smallint, design smallint, explain smallint,
  teamwork smallint, total int, confidence numeric, needs_person text)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.can_judge(p_id) then
    raise exception 'you don''t judge this competition' using errcode = '42501';
  end if;
  return query
    select a.team_id, a.works, a.design, a.explain, a.teamwork, a.total, a.confidence, n.why
      from public.remote_build_ai_results(p_id) a
      left join public.remote_build_needs_person(p_id) n on n.team_id = a.team_id;
end
$$;
revoke all on function public.competition_ai_first_scores(uuid) from public, anon;
grant execute on function public.competition_ai_first_scores(uuid) to authenticated;

/** As in migration 0071, and a remote build waits for people on the teams that need one. */
create or replace function public.reruns_settled(p_id uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.rerun_checks(p_id) k where k.why = 'waiting') then
    raise exception 'some entries are waiting for their rerun' using errcode = '22023';
  end if;
  if exists (select 1 from public.rerun_checks(p_id)) then
    raise exception 'an entry is waiting for a rerun check' using errcode = '22023';
  end if;
  if exists (select 1 from public.remote_build_needs_person(p_id)) then
    raise exception 'a person must score the teams the AI scored first' using errcode = '22023';
  end if;
end
$$;
revoke all on function public.reruns_settled(uuid) from public, anon, authenticated;

/** As in migration 0115; a remote build's teams no person scored count with the AI's score. */
create or replace function public.competition_standings(p_id uuid)
returns table (team_id uuid, learner_id uuid, user_id uuid, bracket text, place int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_final public.competition_matches;
  v_third public.competition_matches;
begin
  if (select format::text from public.competitions where id = p_id) <> 'robot_match' then
    return query
    with results as (
      select e.team_id, e.learner_id, e.user_id, e.status, e.score, e.time_ms, e.saved_at
        from public.competition_entries e
       where e.competition_id = p_id
      union all
      select r.team_id, null::uuid, null::uuid, r.status, r.score, r.time_ms, r.judged_at
        from public.judged_runs(p_id) r
      union all
      -- A remote build (SUB-4d3): a team no person has scored yet counts with the AI's score.
      select a.team_id, null::uuid, null::uuid, 'done', a.total, null::int, a.scored_at
        from public.remote_build_ai_results(p_id) a
       where not exists (select 1 from public.judged_runs(p_id) j where j.team_id = a.team_id)
    ), best as (
      select distinct on (coalesce(r.team_id, r.learner_id, r.user_id)) r.*
        from results r
       order by coalesce(r.team_id, r.learner_id, r.user_id),
                (r.status = 'done') desc, r.score desc nulls last, r.time_ms, r.saved_at
    ), bracketed as (
      select b.*,
             case
               when b.team_id is not null then public.team_bracket(b.team_id)
               when b.learner_id is not null then
                 (select public.grade_bracket(l.grade) from public.learners l where l.id = b.learner_id)
               when exists (select 1 from public.organisation_staff st where st.user_id = b.user_id)
                 then 'teachers'
               else 'adults'
             end as bracket
        from best b
    )
    select x.team_id, x.learner_id, x.user_id, x.bracket,
           (row_number() over (
              partition by x.bracket
              order by (x.status = 'done') desc, x.score desc nulls last, x.time_ms, x.saved_at
            ))::int
      from bracketed x;
    return;
  end if;
  select * into v_final from public.competition_matches
   where competition_id = p_id and stage = 'knockout'
   order by round desc limit 1;
  select * into v_third from public.competition_matches
   where competition_id = p_id and stage = 'third';
  return query
    select t.id, null::uuid, null::uuid,
           public.team_bracket(t.id),
           case
             when v_final.result in ('a', 'b') and t.id = case v_final.result when 'a' then v_final.team_a else v_final.team_b end then 1
             when v_final.result in ('a', 'b') and t.id in (v_final.team_a, v_final.team_b) then 2
             when v_third.result in ('a', 'b') and t.id = case v_third.result when 'a' then v_third.team_a else v_third.team_b end then 3
             when v_third.id is null and exists (
                    select 1 from public.competition_matches s
                     where s.competition_id = p_id and s.stage = 'knockout'
                       and s.round = v_final.round - 1 and s.result in ('a', 'b')
                       and t.id = case s.result when 'a' then s.team_b else s.team_a end) then 3
             else 99
           end
      from public.competition_teams t
     where t.competition_id = p_id
       and exists (select 1 from public.competition_matches m
                    where m.competition_id = p_id and t.id in (m.team_a, m.team_b));
end
$$;

