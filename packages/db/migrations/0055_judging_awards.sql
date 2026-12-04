-- Competitions CPT-4d (docs/specs/competitions.md §4.3c, CP-24 to CP-27): judging sessions, judge
-- notes and feedback, the deliberation view and awards beyond placings.
--
-- Judging sessions (CP-24): the organiser makes judging panels (a name and a room or table) and
-- puts judges on them; interview slots are built per panel, a set number of minutes each, and a
-- team is never given a slot that overlaps one of its runs on the run schedule (CPT-4b).
--
-- Notes and feedback (CP-25): a judge scores a team's interview on the showcase rubric (works,
-- design, explain, teamwork, 0 to 5) and may write private notes, which only the head judges see,
-- and feedback for the team: its strengths and one next step. The team's teachers see the
-- feedback once the results are confirmed, without the judges' names. Feedback with a blocked
-- word is refused, since children read it.
--
-- Deliberation (CP-26): head judges see every judge's rubric side by side, with a flag where two
-- judges' totals for a team are 5 or more points apart.
--
-- Awards (CP-27): the organiser picks awards from a list (teamwork, best cardboard design, best
-- code, rising star, problem solver, judges' award) or names their own, each with the rubric
-- criteria it is judged on; head judges choose the winning team. Confirming the results gives
-- every member of a winning team a certificate for the award, through the certificate service
-- like any competition certificate. Results aren't confirmed while an award has no winner.

alter table public.competitions
  add column interview_minutes smallint not null default 10 check (interview_minutes between 3 and 30);

create table public.competition_panels (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  room text check (char_length(room) <= 40),
  unique (competition_id, name)
);
alter table public.competition_judges
  add column panel_id uuid references public.competition_panels (id) on delete set null;

create table public.competition_interviews (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  panel_id uuid not null references public.competition_panels (id) on delete cascade,
  slot smallint not null check (slot between 1 and 500),
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  starts_at timestamptz not null,
  primary key (panel_id, slot),
  unique (competition_id, team_id)
);

create table public.competition_judge_notes (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  judge_id uuid not null references auth.users (id) on delete cascade,
  rubric jsonb not null check (public.rubric_points(rubric) is not null),
  -- Private to the head judges; never shown to teams.
  notes text check (char_length(notes) <= 1000),
  -- Feedback the team's teachers see after results.
  strengths text check (char_length(strengths) <= 300),
  next_step text check (char_length(next_step) <= 300),
  updated_at timestamptz not null default now(),
  primary key (team_id, judge_id)
);
create index competition_judge_notes_competition on public.competition_judge_notes (competition_id);

create table public.competition_special_awards (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  kind text not null check (kind in ('teamwork', 'design', 'code', 'rising_star',
                                     'problem_solver', 'judges', 'own')),
  -- The organiser's own award's name; the listed ones take their words from the site.
  name text check (char_length(btrim(name)) between 3 and 60),
  criteria text[] not null check (criteria <@ array['works', 'design', 'explain', 'teamwork']
                                  and cardinality(criteria) between 1 and 4),
  team_id uuid references public.competition_teams (id) on delete set null,
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  constraint competition_special_awards_name check ((kind = 'own') = (name is not null))
);
create unique index competition_special_awards_one on public.competition_special_awards
  (competition_id, kind, coalesce(lower(name), ''));

-- A learner can now hold a place (or took part) and any number of awards in one competition.
alter table public.competition_awards
  add column award_kind text,
  add column award_name text;
alter table public.competition_awards drop constraint competition_awards_competition_id_learner_id_key;
create unique index competition_awards_one on public.competition_awards
  (competition_id, learner_id, coalesce(award_kind, ''), coalesce(award_name, ''));
alter table public.certificate_codes
  add column award_kind text,
  add column award_name text;

alter table public.competition_panels enable row level security;
alter table public.competition_interviews enable row level security;
alter table public.competition_judge_notes enable row level security;
alter table public.competition_special_awards enable row level security;
revoke all on public.competition_panels, public.competition_interviews,
  public.competition_judge_notes, public.competition_special_awards
  from public, anon, authenticated;

-- --- Panels and sessions (CP-24) -----------------------------------------------------------------

/** Adds or renames a judging panel (organisers); returns its id. */
create function public.save_judging_panel(p_id uuid, p_panel uuid, p_name text, p_room text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser sets up judging' using errcode = '42501';
  end if;
  if p_panel is null then
    insert into public.competition_panels (competition_id, name, room)
    values (p_id, btrim(p_name), nullif(btrim(coalesce(p_room, '')), ''))
    returning id into v_id;
  else
    update public.competition_panels
       set name = btrim(p_name), room = nullif(btrim(coalesce(p_room, '')), '')
     where id = p_panel and competition_id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'no such panel' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end
$$;

create function public.remove_judging_panel(p_panel uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  select competition_id into v_comp from public.competition_panels where id = p_panel;
  if v_comp is null or not public.confirms_results(v_comp) then
    raise exception 'only the organiser sets up judging' using errcode = '42501';
  end if;
  delete from public.competition_panels where id = p_panel;
end
$$;

/** Puts a judge on a panel (or none). */
create function public.set_judge_panel(p_id uuid, p_user uuid, p_panel uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser sets up judging' using errcode = '42501';
  end if;
  if p_panel is not null and not exists (
       select 1 from public.competition_panels where id = p_panel and competition_id = p_id) then
    raise exception 'no such panel' using errcode = 'P0002';
  end if;
  update public.competition_judges set panel_id = p_panel
   where competition_id = p_id and user_id = p_user;
  if not found then
    raise exception 'make them a judge first' using errcode = '22023';
  end if;
end
$$;

/**
 * Builds the interview slots: each team (those that play, migration 0054 match_teams) goes to the
 * panel with the fewest teams so far, in the first slot that doesn't overlap one of its runs.
 * Returns how many teams have a slot. Building again replaces the slots. Audited.
 */
create function public.build_judging_sessions(p_id uuid, p_start timestamptz, p_minutes int)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_team uuid;
  v_panel uuid;
  v_slot int;
  v_at timestamptz;
  v_count int := 0;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser sets up judging' using errcode = '42501';
  end if;
  if p_minutes is null or p_minutes not between 3 and 30 then
    raise exception 'an interview lasts 3 to 30 minutes' using errcode = '22023';
  end if;
  if p_start is null then
    raise exception 'when do interviews start?' using errcode = '22023';
  end if;
  if not exists (select 1 from public.competition_panels where competition_id = p_id) then
    raise exception 'add a judging panel first' using errcode = '22023';
  end if;
  update public.competitions set interview_minutes = p_minutes where id = p_id
  returning * into c;
  delete from public.competition_interviews where competition_id = p_id;
  for v_team in
    select t.id from public.competition_teams t
     where t.id in (select public.match_teams(p_id))
     order by lower(t.name), t.id
  loop
    select p.id into v_panel
      from public.competition_panels p
     where p.competition_id = p_id
     order by (select count(*) from public.competition_interviews i where i.panel_id = p.id),
              p.name
     limit 1;
    v_slot := 1;
    loop
      v_at := p_start + (v_slot - 1) * make_interval(mins => p_minutes);
      exit when not exists (select 1 from public.competition_interviews i
                             where i.panel_id = v_panel and i.slot = v_slot)
            and not exists (
              select 1 from public.competition_schedule s
               where s.competition_id = p_id and s.team_id = v_team and s.kind = 'run'
                 and s.starts_at < v_at + make_interval(mins => p_minutes)
                 and s.starts_at + make_interval(secs => c.cycle_seconds) > v_at);
      v_slot := v_slot + 1;
      if v_slot > 500 then
        raise exception 'too many teams for the panels: add a panel' using errcode = '22023';
      end if;
    end loop;
    insert into public.competition_interviews (competition_id, panel_id, slot, team_id, starts_at)
    values (p_id, v_panel, v_slot, v_team, v_at);
    v_count := v_count + 1;
  end loop;
  perform public.write_audit('competitions.judging_sessions', 'competition:' || p_id, null,
    jsonb_build_object('teams', v_count, 'minutes', p_minutes), null);
  return v_count;
end
$$;

-- --- Awards (CP-27) ------------------------------------------------------------------------------

create function public.save_special_award(p_id uuid, p_kind text, p_name text, p_criteria text[])
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser chooses the awards' using errcode = '42501';
  end if;
  if (select results_confirmed_at from public.competitions where id = p_id) is not null then
    raise exception 'the results are confirmed: reopen them first' using errcode = '22023';
  end if;
  if p_kind = 'own' and public.words_flagged(p_name) then
    raise exception 'choose another name for the award' using errcode = '22023';
  end if;
  insert into public.competition_special_awards (competition_id, kind, name, criteria)
  values (p_id, p_kind, case when p_kind = 'own' then btrim(p_name) end,
          array(select distinct unnest(p_criteria) order by 1))
  returning id into v_id;
  return v_id;
end
$$;

create function public.remove_special_award(p_award uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  select competition_id into v_comp from public.competition_special_awards where id = p_award;
  if v_comp is null or not public.confirms_results(v_comp) then
    raise exception 'only the organiser chooses the awards' using errcode = '42501';
  end if;
  if (select results_confirmed_at from public.competitions where id = v_comp) is not null then
    raise exception 'the results are confirmed: reopen them first' using errcode = '22023';
  end if;
  delete from public.competition_special_awards where id = p_award;
end
$$;

/** A head judge chooses an award's winning team (or none). Audited. */
create function public.decide_special_award(p_award uuid, p_team uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare a public.competition_special_awards;
begin
  select * into a from public.competition_special_awards where id = p_award;
  if not found or not public.is_head_judge(a.competition_id) then
    raise exception 'only a head judge chooses an award''s winner' using errcode = '42501';
  end if;
  if (select results_confirmed_at from public.competitions where id = a.competition_id) is not null then
    raise exception 'the results are confirmed: reopen them first' using errcode = '22023';
  end if;
  if p_team is not null and not exists (
       select 1 from public.competition_teams where id = p_team and competition_id = a.competition_id) then
    raise exception 'that team isn''t in this competition' using errcode = '22023';
  end if;
  update public.competition_special_awards
     set team_id = p_team, decided_by = case when p_team is not null then public.current_adult() end,
         decided_at = case when p_team is not null then now() end
   where id = p_award;
  perform public.write_audit('competitions.award_decided', 'competition:' || a.competition_id, null,
    jsonb_build_object('award', p_award, 'team', p_team), null);
end
$$;

-- --- Notes (CP-25) -------------------------------------------------------------------------------

/** A judge saves their rubric, private notes and feedback for a team (until results). */
create function public.save_judge_note(p_id uuid, p_team uuid, p_rubric jsonb, p_notes text,
  p_strengths text, p_next text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  if not public.can_judge(p_id) then
    raise exception 'you don''t judge this competition' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if c.status <> 'open' or c.results_confirmed_at is not null then
    raise exception 'this competition isn''t being judged now' using errcode = '22023';
  end if;
  if not exists (select 1 from public.competition_teams where id = p_team and competition_id = p_id) then
    raise exception 'that team isn''t in this competition' using errcode = '22023';
  end if;
  if public.rubric_points(p_rubric) is null then
    raise exception 'score each of the four things from 0 to 5' using errcode = '22023';
  end if;
  if public.words_flagged(p_strengths) or public.words_flagged(p_next) then
    raise exception 'the team reads this feedback: please rewrite it' using errcode = '22023';
  end if;
  insert into public.competition_judge_notes
    (competition_id, team_id, judge_id, rubric, notes, strengths, next_step)
  values (p_id, p_team, public.current_adult(), p_rubric, nullif(btrim(coalesce(p_notes, '')), ''),
          nullif(btrim(coalesce(p_strengths, '')), ''), nullif(btrim(coalesce(p_next, '')), ''))
  on conflict (team_id, judge_id) do update
     set rubric = excluded.rubric, notes = excluded.notes, strengths = excluded.strengths,
         next_step = excluded.next_step, updated_at = now();
end
$$;

/**
 * Judging for a judge (or organiser): the panels with their judges, the interview slots, the
 * awards and this judge's own notes. Team names only.
 */
create function public.competition_judging(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  if not public.can_judge(p_id) then
    raise exception 'you don''t judge this competition' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  return jsonb_build_object(
    'minutes', c.interview_minutes,
    'head', public.is_head_judge(p_id),
    'organiser', public.confirms_results(p_id),
    'confirmed', c.results_confirmed_at is not null,
    'my_panel', (select j.panel_id from public.competition_judges j
                  where j.competition_id = p_id and j.user_id = public.current_adult()),
    'panels', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'name', p.name, 'room', p.room,
               'judges', coalesce((select jsonb_agg(jsonb_build_object(
                                    'user', j.user_id, 'name', coalesce(a.display_name, '—'))
                                    order by a.display_name)
                                     from public.competition_judges j
                                     left join public.adults a on a.user_id = j.user_id
                                    where j.panel_id = p.id), '[]'::jsonb))
             order by p.name)
        from public.competition_panels p where p.competition_id = p_id), '[]'::jsonb),
    'judges', coalesce((
      select jsonb_agg(jsonb_build_object('user', j.user_id, 'name', coalesce(a.display_name, '—'),
                                          'panel', j.panel_id) order by a.display_name)
        from public.competition_judges j left join public.adults a on a.user_id = j.user_id
       where j.competition_id = p_id), '[]'::jsonb),
    'interviews', coalesce((
      select jsonb_agg(jsonb_build_object('panel', i.panel_id, 'slot', i.slot, 'team', i.team_id,
                                          'name', t.name, 'starts_at', i.starts_at)
                       order by i.starts_at, i.slot)
        from public.competition_interviews i
        join public.competition_teams t on t.id = i.team_id
       where i.competition_id = p_id), '[]'::jsonb),
    'teams', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by lower(t.name))
        from public.competition_teams t where t.competition_id = p_id), '[]'::jsonb),
    'awards', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'name', a.name,
                                          'criteria', to_jsonb(a.criteria), 'team', a.team_id)
                       order by a.kind, a.name)
        from public.competition_special_awards a where a.competition_id = p_id), '[]'::jsonb),
    'mine', coalesce((
      select jsonb_agg(jsonb_build_object('team', n.team_id, 'rubric', n.rubric, 'notes', n.notes,
                                          'strengths', n.strengths, 'next_step', n.next_step))
        from public.competition_judge_notes n
       where n.competition_id = p_id and n.judge_id = public.current_adult()), '[]'::jsonb)
  );
end
$$;

-- --- Deliberation (CP-26) ------------------------------------------------------------------------

/** Every judge's rubric and notes per team, for head judges; spread is the gap between totals. */
create function public.competition_deliberation(p_id uuid)
returns table (team_id uuid, team text, judge text, panel text, works int, design int,
  explain int, teamwork int, total int, spread int, notes text, strengths text, next_step text)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.is_head_judge(p_id) then
    raise exception 'only head judges deliberate' using errcode = '42501';
  end if;
  return query
    select n.team_id, t.name, coalesce(a.display_name, '—'), p.name,
           (n.rubric ->> 'works')::int, (n.rubric ->> 'design')::int,
           (n.rubric ->> 'explain')::int, (n.rubric ->> 'teamwork')::int,
           public.rubric_points(n.rubric),
           (max(public.rubric_points(n.rubric)) over w - min(public.rubric_points(n.rubric)) over w)::int,
           n.notes, n.strengths, n.next_step
      from public.competition_judge_notes n
      join public.competition_teams t on t.id = n.team_id
      left join public.adults a on a.user_id = n.judge_id
      left join public.competition_judges j
        on j.competition_id = n.competition_id and j.user_id = n.judge_id
      left join public.competition_panels p on p.id = j.panel_id
     where n.competition_id = p_id
    window w as (partition by n.team_id)
     order by lower(t.name), a.display_name;
end
$$;

-- --- Feedback (CP-25) ----------------------------------------------------------------------------

/** The judges' feedback and awards for a teacher's teams, once the results are confirmed. */
create function public.team_feedback(p_id uuid)
returns table (team_id uuid, team text, strengths text, next_step text, awards jsonb)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.name, n.strengths, n.next_step,
         coalesce((select jsonb_agg(jsonb_build_object('kind', a.kind, 'name', a.name))
                     from public.competition_special_awards a where a.team_id = t.id), '[]'::jsonb)
    from public.competition_teams t
    join public.competitions c on c.id = t.competition_id
    left join public.competition_judge_notes n
      on n.team_id = t.id and (n.strengths is not null or n.next_step is not null)
   where t.competition_id = p_id and c.results_confirmed_at is not null
     and t.class_id is not null and public.is_class_staff(t.class_id)
   order by lower(t.name), n.updated_at
$$;

-- --- Results and certificates --------------------------------------------------------------------

/** Confirming results also gives award certificates; not while an award has no winner. */
create or replace function public.confirm_competition_results(p_id uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_count int;
  v_awards int;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser (or a competition manager, for official competitions) confirms results'
      using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id for update;
  if c.status <> 'open' or now() <= c.closes_at then
    raise exception 'results are confirmed after the competition closes' using errcode = '22023';
  end if;
  if c.results_confirmed_at is not null then
    raise exception 'these results are already confirmed' using errcode = '22023';
  end if;
  if exists (select 1 from public.judged_runs(p_id) r where r.flagged) then
    raise exception 'a judged run is waiting for the head judge' using errcode = '22023';
  end if;
  if exists (select 1 from public.competition_appeals a
              where a.competition_id = p_id and a.outcome is null) then
    raise exception 'an appeal is waiting for a decision' using errcode = '22023';
  end if;
  if exists (select 1 from public.competition_special_awards a
              where a.competition_id = p_id and a.team_id is null) then
    raise exception 'an award is waiting for the judges to choose its winner' using errcode = '22023';
  end if;
  delete from public.competition_awards where competition_id = p_id;
  insert into public.competition_awards
    (competition_id, learner_id, place, bracket, team_name, team_nicknames)
  select p_id, coalesce(m.learner_id, s.learner_id),
         case when s.place <= 3 then s.place end, s.bracket,
         t.name,
         case when s.team_id is not null then
           (select array_agg(l.nickname order by l.nickname)
              from public.competition_team_members tm
              join public.learners l on l.id = tm.learner_id
             where tm.team_id = s.team_id) end
    from public.competition_standings(p_id) s
    left join public.competition_teams t on t.id = s.team_id
    left join public.competition_team_members m on m.team_id = s.team_id
   where coalesce(m.learner_id, s.learner_id) is not null;
  get diagnostics v_count = row_count;
  -- Awards: every member of the winning team, in the team's bracket.
  insert into public.competition_awards
    (competition_id, learner_id, place, bracket, team_name, team_nicknames, award_kind, award_name)
  select p_id, m.learner_id, null,
         coalesce((select s.bracket from public.competition_standings(p_id) s
                    where s.team_id = t.id limit 1), 'adults'),
         t.name,
         (select array_agg(l.nickname order by l.nickname)
            from public.competition_team_members tm
            join public.learners l on l.id = tm.learner_id
           where tm.team_id = t.id),
         a.kind, a.name
    from public.competition_special_awards a
    join public.competition_teams t on t.id = a.team_id
    join public.competition_team_members m on m.team_id = t.id
   where a.competition_id = p_id;
  get diagnostics v_awards = row_count;
  update public.competitions
     set results_confirmed_at = now(), results_confirmed_by = public.current_adult()
   where id = p_id;
  perform public.write_audit('competitions.results_confirmed', 'competition:' || p_id, null,
    jsonb_build_object('awards', v_count, 'special', v_awards), null);
  return v_count + v_awards;
end
$$;

drop function public.competition_certificates_for(uuid, uuid, uuid, uuid);
create function public.competition_certificates_for(p_by uuid, p_award uuid default null,
  p_competition uuid default null, p_class uuid default null)
returns table (award_id uuid, learner_id uuid, competition text, place smallint, bracket text,
  team_name text, team_nicknames text[], awarded_at timestamptz, code text,
  certificate_name bytea, key_version int, language text, official boolean, award_kind text,
  award_name text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if (p_award is null) = (p_class is null or p_competition is null) then
    raise exception 'ask for one award, or one competition and class' using errcode = '22023';
  end if;
  if p_class is not null and not exists (
       select 1 from public.class_staff where class_id = p_class and user_id = p_by) then
    raise exception 'only the class''s teachers and coaches can print its certificates'
      using errcode = '42501';
  end if;
  return query
    select a.id, l.id, c.name, a.place, a.bracket, a.team_name, a.team_nicknames, a.awarded_at,
           (select x.code from public.certificate_codes x
             where x.competition_award_id = a.id and x.revoked_at is null
             order by x.issued_on desc limit 1),
           case when public.has_consent(l.id, 'name') then l.certificate_name end,
           case when public.has_consent(l.id, 'name') then l.certificate_name_key_version end,
           l.language, c.official, a.award_kind, a.award_name
      from public.competition_awards a
      join public.competitions c on c.id = a.competition_id
      join public.learners l on l.id = a.learner_id
     where a.revoked_at is null and c.results_confirmed_at is not null
       and public.has_consent(l.id, 'record')
       and (
         (p_award is not null and a.id = p_award and (
            exists (select 1 from public.learner_guardians g
                     where g.learner_id = l.id and g.user_id = p_by)
            or exists (select 1 from public.class_learners cl
                         join public.class_staff s on s.class_id = cl.class_id
                        where cl.learner_id = l.id and s.user_id = p_by
                          and public.has_consent(l.id, 'class', cl.class_id))))
         or (p_class is not null and a.competition_id = p_competition
             and exists (select 1 from public.class_learners cl
                          where cl.class_id = p_class and cl.learner_id = l.id)
             and public.has_consent(l.id, 'class', p_class))
       )
     order by a.award_kind nulls first, a.place nulls last, lower(l.nickname);
end
$$;

create or replace function public.issue_competition_code(p_award uuid, p_label text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_name text;
  v_place smallint;
  v_kind text;
  v_award text;
begin
  select c.name, a.place, a.award_kind, a.award_name into v_name, v_place, v_kind, v_award
    from public.competition_awards a join public.competitions c on c.id = a.competition_id
   where a.id = p_award and a.revoked_at is null;
  if v_name is null then
    raise exception 'no such award, or it was taken back' using errcode = 'P0002';
  end if;
  loop
    v_code := 'RFA-';
    for i in 1..6 loop
      if i = 5 then v_code := v_code || '-'; end if;
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.certificate_codes where code = v_code);
  end loop;
  insert into public.certificate_codes
    (code, competition_award_id, competition, place, award_kind, award_name, issued_by_label)
  values (v_code, p_award, v_name, v_place, v_kind, v_award, p_label);
  return v_code;
end
$$;

drop function public.my_children_competition_awards();
create function public.my_children_competition_awards()
returns table (id uuid, learner_id uuid, competition text, place smallint, awarded_at timestamptz,
  award_kind text, award_name text)
language sql stable security definer
set search_path = ''
as $$
  select a.id, a.learner_id, c.name, a.place, a.awarded_at, a.award_kind, a.award_name
    from public.competition_awards a
    join public.competitions c on c.id = a.competition_id
   where a.revoked_at is null and c.results_confirmed_at is not null
     and public.is_guardian(a.learner_id)
   order by a.awarded_at desc, a.award_kind nulls first
$$;

drop function public.verify_certificate(text);
create function public.verify_certificate(p_code text)
returns table (badge_id text, course_id text, competition text, place smallint, award_kind text,
  award_name text, issued_on date, issued_by_label text, valid boolean)
language sql stable security definer
set search_path = ''
as $$
  select badge_id, course_id, competition, place, award_kind, award_name, issued_on,
         issued_by_label, revoked_at is null
    from public.certificate_codes where code = upper(btrim(p_code))
$$;

revoke all on function
  public.save_judging_panel(uuid, uuid, text, text), public.remove_judging_panel(uuid),
  public.set_judge_panel(uuid, uuid, uuid), public.build_judging_sessions(uuid, timestamptz, int),
  public.save_special_award(uuid, text, text, text[]), public.remove_special_award(uuid),
  public.decide_special_award(uuid, uuid),
  public.save_judge_note(uuid, uuid, jsonb, text, text, text), public.competition_judging(uuid),
  public.competition_deliberation(uuid), public.team_feedback(uuid),
  public.competition_certificates_for(uuid, uuid, uuid, uuid),
  public.my_children_competition_awards(), public.verify_certificate(text)
  from public, anon, authenticated;
grant execute on function
  public.save_judging_panel(uuid, uuid, text, text), public.remove_judging_panel(uuid),
  public.set_judge_panel(uuid, uuid, uuid), public.build_judging_sessions(uuid, timestamptz, int),
  public.save_special_award(uuid, text, text, text[]), public.remove_special_award(uuid),
  public.decide_special_award(uuid, uuid),
  public.save_judge_note(uuid, uuid, jsonb, text, text, text), public.competition_judging(uuid),
  public.competition_deliberation(uuid), public.team_feedback(uuid),
  public.my_children_competition_awards()
  to authenticated;
grant execute on function public.verify_certificate(text) to anon, authenticated, service_role;
grant execute on function public.competition_certificates_for(uuid, uuid, uuid, uuid)
  to service_role;
