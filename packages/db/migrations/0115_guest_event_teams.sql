-- Event builder EV-f part 3b (owner decision 2026-12-07; docs/specs/event-builder.md EV-27): an
-- approved guest team becomes an event-day team, like a walk-in, so it can be checked in, inspected,
-- scheduled, scored, ranked and placed. Its category is the one worked out from the members' birth
-- years. Verified and consented first (CLAUDE.md §7): a guest team is checked in only once every
-- member's consents are recorded. Its places and awards are kept per team, as its members have no
-- accounts; their names stay encrypted (the winners' names come with part 3c). Guest teams are only
-- ever made behind the guest_teams legal switch, so nothing changes while it is off.

alter table public.competition_teams
  add column guest_team_id uuid unique references public.guest_teams (id) on delete set null,
  add column guest boolean not null default false,
  drop constraint competition_teams_class,
  add constraint competition_teams_class check (walk_in or guest or class_id is not null),
  add constraint competition_teams_guest check (guest_team_id is null or guest);

/** Places and awards of guest teams: one row per team (its members have no accounts). */
create table public.competition_guest_awards (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  guest_team_id uuid references public.guest_teams (id) on delete set null,
  place smallint check (place between 1 and 3),
  bracket text not null,
  team_name text not null,
  award_kind text,
  award_name text,
  awarded_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index competition_guest_awards_competition on public.competition_guest_awards (competition_id);
alter table public.competition_guest_awards enable row level security;
revoke all on public.competition_guest_awards from public, anon, authenticated;

/** Keeps a guest team's event-day team in step with its approval. */
create function public.sync_guest_event_team() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare t public.competition_teams;
begin
  select * into t from public.competition_teams where guest_team_id = new.id;
  if new.status = 'approved' and t.id is null then
    begin
      insert into public.competition_teams
        (competition_id, class_id, name, needs_check, created_by, guest, guest_team_id)
      values (new.competition_id, null, btrim(new.name), false, null, true, new.id);
    exception when unique_violation then
      raise exception 'a team with this name is already in the competition' using errcode = '22023';
    end;
  elsif new.status <> 'approved' and t.id is not null then
    if t.checked_in is not null or t.inspection is not null
       or exists (select 1 from public.competition_scores s where s.team_id = t.id) then
      raise exception 'this team has already taken part on event day' using errcode = '22023';
    end if;
    delete from public.competition_teams where id = t.id;
  end if;
  return new;
end
$$;

create trigger guest_teams_event_team after insert or update of status on public.guest_teams
  for each row execute function public.sync_guest_event_team();

-- Teams approved before this migration.
insert into public.competition_teams
  (competition_id, class_id, name, needs_check, created_by, guest, guest_team_id)
select g.competition_id, null, btrim(g.name), false, null, true, g.id
  from public.guest_teams g
 where g.status = 'approved'
   and not exists (select 1 from public.competition_teams t
                    where t.competition_id = g.competition_id
                      and lower(btrim(t.name)) = lower(btrim(g.name)));

/** A team's category: a guest team's from its members' birth years, otherwise from grades. */
create function public.team_bracket(p_team uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select g.category from public.competition_teams t
       join public.guest_teams g on g.id = t.guest_team_id where t.id = p_team),
    (select public.grade_bracket(max(l.grade)) from public.competition_team_members m
       join public.learners l on l.id = m.learner_id where m.team_id = p_team))
$$;

create or replace function public.team_category(p_team uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select a.bracket from public.competition_awards a
       join public.competition_team_members m
         on m.learner_id = a.learner_id and m.competition_id = a.competition_id
      where m.team_id = p_team and a.revoked_at is null
      limit 1),
    public.team_bracket(p_team))
$$;

/** Check-in (0052); a guest team arrives only once every member's consents are recorded. */
create or replace function public.check_in_team(p_team uuid, p_status text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare t public.competition_teams;
begin
  select * into t from public.competition_teams where id = p_team;
  if t.id is null or not public.runs_event_day(t.competition_id) then
    raise exception 'only the event''s organisers and judges check teams in' using errcode = '42501';
  end if;
  if p_status in ('here', 'late') and t.guest_team_id is not null
     and public.guest_consents_missing(t.guest_team_id) > 0 then
    raise exception 'every member''s consents are recorded before the team takes part'
      using errcode = '22023';
  end if;
  update public.competition_teams
     set checked_in = p_status, checked_in_at = case when p_status is null then null else now() end
   where id = p_team;
end
$$;

-- Guest teams on event day: marked, with their school and the number of members (no names).
create or replace function public.competition_event_day(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rules jsonb := public.competition_scoring_of(p_id);
begin
  if not public.runs_event_day(p_id) then
    raise exception 'only the event''s organisers and judges see event day' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'id', c.id, 'name', c.name, 'format', c.format, 'walk_ins', c.walk_ins,
      'tables', c.tables, 'cycle_seconds', c.cycle_seconds,
      'organiser', public.confirms_results(p_id),
      'items', to_jsonb(public.inspection_items()),
      'rules', jsonb_build_object(
        'inspection', v_rules -> 'inspection', 'accreditation', v_rules -> 'accreditation',
        'practice', v_rules -> 'practice', 'boards', v_rules -> 'boards',
        'qualifying', v_rules -> 'qualifying'),
      'teams', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', t.id, 'name', t.name, 'class', k.name, 'walk_in', t.walk_in,
                 'guest', t.guest_team_id is not null, 'school', g.school,
                 'seats', (select count(*) from public.guest_members gm where gm.team_id = g.id),
                 'members', coalesce((select jsonb_agg(l.nickname order by l.nickname)
                               from public.competition_team_members m
                               join public.learners l on l.id = m.learner_id
                              where m.team_id = t.id), '[]'::jsonb),
                 'checked_in', t.checked_in, 'inspection', t.inspection,
                 'checks', t.inspection_checks, 'reason', t.inspection_reason,
                 'attempt', t.inspection_attempt)
               order by lower(t.name))
          from public.competition_teams t
          left join public.classes k on k.id = t.class_id
          left join public.guest_teams g on g.id = t.guest_team_id
         where t.competition_id = p_id), '[]'::jsonb),
      'schedule', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'arena', s.arena, 'slot', s.slot, 'starts_at', s.starts_at, 'kind', s.kind,
                 'team', s.team_id, 'run', s.run)
               order by s.arena, s.slot)
          from public.competition_schedule s where s.competition_id = p_id), '[]'::jsonb))
      from public.competitions c where c.id = p_id
  );
end
$$;

-- Guest teams ranked in their own category.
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

-- Results also place guest teams and give them their awards, per team.
create or replace function public.confirm_competition_results(p_id uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_count int;
  v_awards int;
  v_guests int;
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
  perform public.reruns_settled(p_id);
  if exists (select 1 from public.competition_special_awards a
              where a.competition_id = p_id and a.team_id is null) then
    raise exception 'an award is waiting for the judges to choose its winner' using errcode = '22023';
  end if;
  delete from public.competition_awards where competition_id = p_id;
  delete from public.competition_guest_awards where competition_id = p_id;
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
  -- Guest teams (EV-f part 3b): one row per team, as their members have no accounts.
  insert into public.competition_guest_awards
    (competition_id, guest_team_id, place, bracket, team_name, award_kind, award_name)
  select p_id, t.guest_team_id, case when s.place <= 3 then s.place end, s.bracket, t.name, null, null
    from public.competition_standings(p_id) s
    join public.competition_teams t on t.id = s.team_id
   where t.guest_team_id is not null
  union all
  select p_id, t.guest_team_id, null,
         coalesce((select s.bracket from public.competition_standings(p_id) s
                    where s.team_id = t.id limit 1), public.team_bracket(t.id)),
         t.name, a.kind, a.name
    from public.competition_special_awards a
    join public.competition_teams t on t.id = a.team_id
   where a.competition_id = p_id and t.guest_team_id is not null;
  get diagnostics v_guests = row_count;
  update public.competitions
     set results_confirmed_at = now(), results_confirmed_by = public.current_adult()
   where id = p_id;
  perform public.write_audit('competitions.results_confirmed', 'competition:' || p_id, null,
    jsonb_build_object('awards', v_count, 'special', v_awards, 'guest_teams', v_guests), null);
  return v_count + v_awards + v_guests;
end
$$;

-- Exports: guest teams are event-day teams now; their places and awards are in the winners.
create or replace function public.competition_event_exports(p_id uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_rules jsonb := public.competition_scoring_of(p_id);
  v_files jsonb;
  v_min int;
  v_stats jsonb;
  v_any_checked boolean;
  v_out jsonb;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the event''s organiser exports its records' using errcode = '42501';
  end if;
  select min_group into v_min from public.report_settings;
  v_files := coalesce(v_rules -> 'exports' -> 'files',
    '["team_list", "results", "winners", "judging_panel", "participation"]'::jsonb);
  select exists (select 1 from public.competition_teams t
                  where t.competition_id = p_id and t.checked_in is not null)
    into v_any_checked;

  -- Who took part: members of teams that arrived (every registered team before check-in starts).
  with came as (
    select t.id, public.team_category(t.id) as category
      from public.competition_teams t
     where t.competition_id = p_id
       and (not v_any_checked or t.checked_in in ('here', 'late'))
  ), people as (
    select c.category, l.gender, k.organisation_id::text as school
      from came c
      join public.competition_team_members m on m.team_id = c.id
      join public.learners l on l.id = m.learner_id
      left join public.competition_teams t on t.id = c.id
      left join public.classes k on k.id = t.class_id
    -- Guest teams' members (EV-f part 3): teams that came, counted by gender, never by name.
    union all
    select c.category, gm.gender, 'guest:' || lower(btrim(g.school))
      from came c
      join public.competition_teams t on t.id = c.id
      join public.guest_teams g on g.id = t.guest_team_id
      join public.guest_members gm on gm.team_id = g.id
  ), cats as (
    select category, count(*) as n,
           count(*) filter (where gender = 'female') as f,
           count(*) filter (where gender = 'male') as m
      from people group by category
  )
  select jsonb_build_object(
    'teams', (select count(*) from public.competition_teams t where t.competition_id = p_id),
    'teams_arrived', (select count(*) from came),
    'teams_passed_inspection', (select count(*) from public.competition_teams t
                                  where t.competition_id = p_id and t.inspection = 'passed'),
    'participants', (select case when count(*) >= v_min then count(*) end from people),
    'female', (select case when count(*) filter (where gender = 'female') >= v_min
                            and count(*) filter (where gender = 'male') >= v_min
                       then count(*) filter (where gender = 'female') end from people),
    'male', (select case when count(*) filter (where gender = 'female') >= v_min
                          and count(*) filter (where gender = 'male') >= v_min
                     then count(*) filter (where gender = 'male') end from people),
    'categories', (select count(distinct category) from came),
    'schools', (select count(distinct school) from people),
    'rounds_scored', (select count(distinct (s.team_id, s.run)) from public.competition_scores s
                       where s.competition_id = p_id),
    'judges', (select count(*) from public.competition_judges j where j.competition_id = p_id),
    'winners', (select count(distinct (a.bracket, a.place, coalesce(a.award_kind, ''),
                                       coalesce(a.award_name, ''), coalesce(a.team_name, '')))
                  from public.competition_awards a
                 where a.competition_id = p_id and a.revoked_at is null
                   and (a.place is not null or a.award_kind is not null))
               + (select count(*) from public.competition_guest_awards a
                   where a.competition_id = p_id and a.revoked_at is null
                     and (a.place is not null or a.award_kind is not null)),
    'by_category', coalesce((
      select jsonb_agg(jsonb_build_object(
               'category', category,
               'participants', case when n >= v_min then n end,
               'female', case when f >= v_min and m >= v_min then f end,
               'male', case when f >= v_min and m >= v_min then m end)
             order by category)
        from cats), '[]'::jsonb)
  ) into v_stats;

  select jsonb_build_object(
    'files', v_files,
    'min_group', v_min,
    'name', (select c.name from public.competitions c where c.id = p_id),
    'team_list', case when v_files ? 'team_list' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'team', t.name, 'category', public.team_category(t.id),
               'school', coalesce(o.name, g.school), 'class', k.name, 'walk_in', t.walk_in,
               'guest', t.guest_team_id is not null,
               'members', (select count(*) from public.competition_team_members m
                            where m.team_id = t.id)
                          + (select count(*) from public.guest_members gm where gm.team_id = g.id),
               'nicknames', coalesce((select string_agg(l.nickname, ', ' order by l.nickname)
                                        from public.competition_team_members m
                                        join public.learners l on l.id = m.learner_id
                                       where m.team_id = t.id), ''),
               'arrived', t.checked_in, 'inspection', t.inspection)
             order by lower(t.name))
        from public.competition_teams t
        left join public.classes k on k.id = t.class_id
        left join public.organisations o on o.id = k.organisation_id
        left join public.guest_teams g on g.id = t.guest_team_id
       where t.competition_id = p_id), '[]'::jsonb) end,
    'results', case when v_files ? 'results' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'place', r.place, 'team', public.shown_team_name(r.team_id),
               'category', public.team_category(r.team_id), 'value', r.value,
               'decided_by', r.decided_by)
             order by r.place)
        from public.qualifying_ranking(p_id) r), '[]'::jsonb) end,
    'winners', case when v_files ? 'winners' then coalesce((
      select jsonb_agg(w order by w ->> 'category', (w ->> 'place')::int nulls last, w ->> 'award')
        from (
          select jsonb_build_object(
                   'category', a.bracket, 'place', a.place,
                   'place_name', v_rules -> 'awards' -> 'place_names' ->> (a.place - 1),
                   'award', coalesce(a.award_name, a.award_kind),
                   'team', a.team_name,
                   'members', string_agg(l.nickname, ', ' order by l.nickname)) as w
            from public.competition_awards a
            join public.learners l on l.id = a.learner_id
           where a.competition_id = p_id and a.revoked_at is null
             and (a.place is not null or a.award_kind is not null)
           group by a.bracket, a.place, a.award_kind, a.award_name, a.team_name
          -- Guest teams (EV-f part 3b): the team's name; members' names come with part 3c.
          union all
          select jsonb_build_object(
                   'category', a.bracket, 'place', a.place,
                   'place_name', v_rules -> 'awards' -> 'place_names' ->> (a.place - 1),
                   'award', coalesce(a.award_name, a.award_kind),
                   'team', a.team_name, 'members', '', 'guest', true)
            from public.competition_guest_awards a
           where a.competition_id = p_id and a.revoked_at is null
             and (a.place is not null or a.award_kind is not null)) x),
      '[]'::jsonb) end,
    'judging_panel', case when v_files ? 'judging_panel' then coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', coalesce(ad.display_name, '—'), 'roles', to_jsonb(j.roles),
               'head', j.head, 'panel', p.name)
             order by j.head desc, lower(coalesce(ad.display_name, '')))
        from public.competition_judges j
        left join public.adults ad on ad.user_id = j.user_id
        left join public.competition_panels p on p.id = j.panel_id
       where j.competition_id = p_id), '[]'::jsonb) end,
    'participation', case when v_files ? 'participation' then v_stats end,
    'report', coalesce((
      select jsonb_agg(jsonb_build_object(
               'heading', h ->> 'heading', 'fill', h ->> 'fill',
               'value', v_stats -> (h ->> 'fill'))
             order by n)
        from jsonb_array_elements(coalesce(v_rules -> 'exports' -> 'report', '[]'::jsonb))
             with ordinality as e(h, n)), '[]'::jsonb)
  ) into v_out;

  perform public.write_audit('competitions.export', 'competition:' || p_id, null,
    jsonb_build_object('files', v_files), null);
  return v_out;
end
$$;

revoke all on function public.sync_guest_event_team(), public.team_bracket(uuid)
  from public, anon, authenticated;
