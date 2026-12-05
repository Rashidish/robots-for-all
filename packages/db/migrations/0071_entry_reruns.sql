-- Competitions CPT-2b part 2 (spec CP-5a, CP-5b): rerun results, where reruns run, and the people
-- check.
--
-- Each simulator entry with a random seed (0070) is rerun headless (packages/rerun) and the result
-- kept with it: match, mismatch (with the first difference) or not rerun (why), who ran it (the
-- competition service or the organiser's device) and when. Entries from before 0070 have no seed
-- and are never rerun.
--
-- Where reruns run (CP-5b): a back-office switch, `service` or `organiser`, owners only, audited.
-- It starts on `organiser` until the owner turns on Cloudflare Workers Paid. With `service`, an
-- entry the service couldn't rerun within its limits waits for the organiser's device too.
--
-- The people check (CP-5a): an entry needs a check while its rerun waits, after a mismatch, or
-- when it couldn't be rerun and is its entrant's best run in the top 3 of a bracket or within 5%
-- of third place's score. Results can't be confirmed while one needs a check. The organiser (a
-- competition manager for official competitions) decides: the run stands, or it is removed. A
-- removed entry moves to competition_entries_removed, so no ranking counts it; the decision is
-- audited. The learner sees "We are checking this run", never why.
--
-- The tolerance is a competition setting (5% or 100 ms by default).

alter table public.competitions
  add column rerun_share numeric(4, 3) not null default 0.05 check (rerun_share between 0 and 0.5),
  add column rerun_ms int not null default 100 check (rerun_ms between 0 and 5000);

alter table public.competition_entries
  add column rerun_result text check (rerun_result in ('match', 'mismatch', 'not_rerun')),
  add column rerun_detail jsonb check (rerun_detail is null or pg_column_size(rerun_detail) <= 4096),
  add column rerun_by text check (rerun_by in ('service', 'organiser')),
  add column rerun_at timestamptz,
  add column rerun_decision text check (rerun_decision = 'stands'),
  add column rerun_decided_by uuid references auth.users (id) on delete set null,
  add column rerun_decided_at timestamptz,
  add constraint competition_entries_rerun check (
    (rerun_result is null) = (rerun_by is null) and (rerun_result is null) = (rerun_at is null)
  );

/** Entries an organiser removed after a rerun check, kept for appeals; no ranking reads them. */
create table public.competition_entries_removed (
  like public.competition_entries including defaults including constraints,
  removed_at timestamptz not null default now(),
  removed_by uuid references auth.users (id) on delete set null,
  reason text check (char_length(reason) <= 500)
);
alter table public.competition_entries_removed add primary key (id);
create index competition_entries_removed_competition
  on public.competition_entries_removed (competition_id);
alter table public.competition_entries_removed enable row level security;
revoke all on public.competition_entries_removed from public, anon, authenticated;

create table public.rerun_settings (
  id int primary key default 1 check (id = 1),
  where_runs text not null default 'organiser' check (where_runs in ('service', 'organiser')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.rerun_settings (id) values (1);
alter table public.rerun_settings enable row level security;
revoke all on public.rerun_settings from public, anon, authenticated;

/** Where reruns run now: 'service' or 'organiser'. */
create function public.rerun_where() returns text
language sql stable security definer
set search_path = ''
as $$
  select where_runs from public.rerun_settings where id = 1
$$;

/** What the competition service needs to rerun an entry (service role only). */
create function public.service_rerun_plan(p_competition uuid)
returns table (where_runs text, share numeric, ms int)
language sql stable security definer
set search_path = ''
as $$
  select public.rerun_where(), c.rerun_share, c.rerun_ms
    from public.competitions c where c.id = p_competition
$$;

/** The back-office switch (owners). Audited. */
create function public.set_rerun_where(p_where text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner chooses where reruns run' using errcode = '42501';
  end if;
  if p_where not in ('service', 'organiser') then
    raise exception 'reruns run on the service or the organiser''s device' using errcode = '22023';
  end if;
  select where_runs into v_before from public.rerun_settings where id = 1 for update;
  update public.rerun_settings
     set where_runs = p_where, updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform public.write_audit('competitions.rerun_where', 'rerun_settings',
    jsonb_build_object('where', v_before), jsonb_build_object('where', p_where), null);
end
$$;

/**
 * Which entries of a competition need a person's check (CP-5a). Internal: no access check, not
 * granted to anyone.
 */
create function public.rerun_checks(p_id uuid)
returns table (entry uuid, why text)
language sql stable security definer
set search_path = ''
as $$
  with best as (
    select distinct on (coalesce(e.team_id, e.learner_id, e.user_id)) e.*
      from public.competition_entries e
     where e.competition_id = p_id
     order by coalesce(e.team_id, e.learner_id, e.user_id),
              (e.status = 'done') desc, e.score desc nulls last, e.time_ms, e.saved_at
  ), placed as (
    select b.id, s.place, s.bracket, b.status, b.score
      from best b
      join public.competition_standings(p_id) s
        on s.team_id is not distinct from b.team_id
       and s.learner_id is not distinct from (case when b.team_id is null then b.learner_id end)
       and s.user_id is not distinct from (case when b.team_id is null then b.user_id end)
  ), third as (
    select p.bracket, p.status, p.score from placed p where p.place = 3
  ), near as (
    select p.id from placed p
      left join third t on t.bracket = p.bracket
     where p.place <= 3
        or (t.score is not null and t.score > 0 and p.status = t.status
            and p.score is not null and p.score >= t.score * 0.95)
  )
  select e.id,
         case when e.rerun_result is null then 'waiting'
              when e.rerun_result = 'mismatch' then 'mismatch'
              else 'not_rerun' end
    from public.competition_entries e
   where e.competition_id = p_id
     and e.random_seed is not null
     and e.rerun_decision is null
     and (e.rerun_result is null
          or e.rerun_result = 'mismatch'
          or (e.rerun_result = 'not_rerun' and e.id in (select n.id from near n)))
$$;

/**
 * What a rerun needs, for the entries waiting for one (the organiser's device; CP-5b). With the
 * switch on `service`, entries younger than 10 minutes are left to the service, and ones it
 * couldn't rerun within its limits are offered again.
 */
create function public.reruns_waiting(p_id uuid)
returns table (id uuid, world_id text, maze_number int, maze_size smallint, format text,
  competition_world text, program text, calls jsonb, inputs jsonb, random_seed bigint,
  end_ms int, share numeric, ms int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser (or a competition manager, for official competitions) reruns entries'
      using errcode = '42501';
  end if;
  return query
  select e.id, e.world_id, c.maze_number, c.maze_size, c.format::text, c.world_id, e.program,
         e.calls, coalesce(e.inputs, '[]'::jsonb), e.random_seed,
         -- A run the learner stopped ends where they stopped it.
         case when e.status = 'running' then e.time_ms end,
         c.rerun_share, c.rerun_ms
    from public.competition_entries e
    join public.competitions c on c.id = e.competition_id
   where e.competition_id = p_id
     and e.random_seed is not null and e.calls is not null
     and c.results_confirmed_at is null
     and (
       (e.rerun_result is null
        and (public.rerun_where() = 'organiser' or e.received_at < now() - interval '10 minutes'))
       or (e.rerun_result = 'not_rerun' and e.rerun_by = 'service'
           and e.rerun_detail ->> 'why' = 'limit')
     )
   order by e.received_at
   limit 200;
end
$$;

/** Checks a rerun result's shape before it is kept. */
create function public.rerun_result_ok(p_result text, p_detail jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_result in ('match', 'mismatch', 'not_rerun')
     and (p_detail is null or jsonb_typeof(p_detail) = 'object')
$$;

/** The competition service keeps a rerun's result (service role only). */
create function public.record_service_rerun(p_entry uuid, p_result text, p_detail jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.rerun_result_ok(p_result, p_detail) then
    raise exception 'not a rerun result' using errcode = '22023';
  end if;
  update public.competition_entries
     set rerun_result = p_result, rerun_detail = p_detail, rerun_by = 'service', rerun_at = now()
   where id = p_entry and random_seed is not null and rerun_result is null;
end
$$;

/**
 * The organiser's device keeps a rerun's result: for an entry still waiting, or one the service
 * couldn't rerun within its limits. Not once the results are confirmed.
 */
create function public.record_organiser_rerun(p_entry uuid, p_result text, p_detail jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  e public.competition_entries;
begin
  select * into e from public.competition_entries where id = p_entry for update;
  if not found or not public.confirms_results(e.competition_id) then
    raise exception 'only the organiser (or a competition manager, for official competitions) reruns entries'
      using errcode = '42501';
  end if;
  if not public.rerun_result_ok(p_result, p_detail) then
    raise exception 'not a rerun result' using errcode = '22023';
  end if;
  if exists (select 1 from public.competitions c
              where c.id = e.competition_id and c.results_confirmed_at is not null) then
    raise exception 'these results are confirmed' using errcode = '22023';
  end if;
  if e.random_seed is null
     or not (e.rerun_result is null or (e.rerun_result = 'not_rerun' and e.rerun_by = 'service')) then
    raise exception 'this entry has its rerun' using errcode = '22023';
  end if;
  update public.competition_entries
     set rerun_result = p_result, rerun_detail = p_detail, rerun_by = 'organiser',
         rerun_at = now()
   where id = p_entry;
end
$$;

/** The entries a person must check before the results are confirmed, with what they need. */
create function public.competition_rerun_checks(p_id uuid)
returns table (id uuid, why text, entrant text, world_id text, status text, score int,
  time_ms int, rerun_by text, detail jsonb, program text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser (or a competition manager, for official competitions) checks reruns'
      using errcode = '42501';
  end if;
  return query
  select e.id, k.why,
         coalesce((select t.name from public.competition_teams t where t.id = e.team_id),
                  (select l.nickname from public.learners l where l.id = e.learner_id),
                  'adult'),
         e.world_id, e.status, e.score, e.time_ms, e.rerun_by, e.rerun_detail, e.program
    from public.rerun_checks(p_id) k
    join public.competition_entries e on e.id = k.entry
   where k.why <> 'waiting'
   order by e.score desc nulls last, e.time_ms;
end
$$;

/**
 * A person's decision on an entry that needed a check: it stands, or it is removed (kept aside
 * for appeals; no ranking counts it). Audited.
 */
create function public.decide_rerun(p_entry uuid, p_stands boolean, p_reason text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  e public.competition_entries;
begin
  select * into e from public.competition_entries where id = p_entry for update;
  if not found or not public.confirms_results(e.competition_id) then
    raise exception 'only the organiser (or a competition manager, for official competitions) decides'
      using errcode = '42501';
  end if;
  if exists (select 1 from public.competitions c
              where c.id = e.competition_id and c.results_confirmed_at is not null) then
    raise exception 'these results are confirmed: reopen them first' using errcode = '22023';
  end if;
  if not exists (select 1 from public.rerun_checks(e.competition_id) k
                  where k.entry = p_entry and k.why <> 'waiting') then
    raise exception 'this entry doesn''t need a check' using errcode = '22023';
  end if;
  if char_length(coalesce(p_reason, '')) > 500 then
    raise exception 'the reason is too long' using errcode = '22023';
  end if;
  if p_stands then
    update public.competition_entries
       set rerun_decision = 'stands', rerun_decided_by = auth.uid(), rerun_decided_at = now()
     where id = p_entry;
  else
    insert into public.competition_entries_removed
    select e.*, now(), auth.uid(), nullif(trim(p_reason), '');
    delete from public.competition_entries where id = p_entry;
  end if;
  perform public.write_audit('competitions.rerun_decided', 'competition_entry:' || p_entry,
    jsonb_build_object('rerun', e.rerun_result),
    jsonb_build_object('stands', p_stands), nullif(trim(p_reason), ''));
end
$$;

/**
 * The signed-in entrant's competitions with a run being checked (learner, their team, or an adult
 * entrant): the learner sees "We are checking this run", never why.
 */
create function public.my_runs_being_checked()
returns table (competition_id uuid, name text)
language sql stable security definer
set search_path = ''
as $$
  select distinct c.id, c.name
    from public.competition_entries e
    join public.competitions c on c.id = e.competition_id
   where c.results_confirmed_at is null
     and (e.learner_id = public.current_learner()
          or e.team_id = public.my_competition_team(c.id)
          or (public.current_learner() is null and e.user_id = public.current_adult()))
     and e.id in (select k.entry from public.rerun_checks(c.id) k where k.why <> 'waiting')
$$;

/** Where a competition's results stand (0051), adding the reruns waiting and to check. */
drop function public.competition_results_state(uuid);
create function public.competition_results_state(p_id uuid)
returns table (closed boolean, confirmed_at timestamptz, flagged int, appeals_waiting int,
  awards int, reruns_waiting int, reruns_to_check int)
language sql stable security definer
set search_path = ''
as $$
  select now() > c.closes_at, c.results_confirmed_at,
         (select count(*)::int from public.judged_runs(p_id) r where r.flagged),
         (select count(*)::int from public.competition_appeals a
           where a.competition_id = p_id and a.outcome is null),
         (select count(*)::int from public.competition_awards a
           where a.competition_id = p_id and a.revoked_at is null),
         (select count(*)::int from public.rerun_checks(p_id) k where k.why = 'waiting'),
         (select count(*)::int from public.rerun_checks(p_id) k where k.why <> 'waiting')
    from public.competitions c
   where c.id = p_id and public.confirms_results(p_id)
$$;

/** Confirming results (0051, 0055) also waits for every rerun and every check. */
create function public.reruns_settled(p_id uuid) returns void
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
end
$$;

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
  perform public.reruns_settled(p_id);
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

revoke all on function public.rerun_where() from public, anon, authenticated;
revoke all on function public.rerun_checks(uuid) from public, anon, authenticated;
revoke all on function public.reruns_settled(uuid) from public, anon, authenticated;
revoke all on function public.rerun_result_ok(text, jsonb) from public, anon, authenticated;
revoke all on function public.record_service_rerun(uuid, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.rerun_where() to service_role, authenticated;
grant execute on function public.record_service_rerun(uuid, text, jsonb) to service_role;
revoke all on function public.service_rerun_plan(uuid) from public, anon, authenticated;
grant execute on function public.service_rerun_plan(uuid) to service_role;
revoke all on function public.set_rerun_where(text) from public, anon;
revoke all on function public.reruns_waiting(uuid) from public, anon;
revoke all on function public.record_organiser_rerun(uuid, text, jsonb) from public, anon;
revoke all on function public.competition_rerun_checks(uuid) from public, anon;
revoke all on function public.decide_rerun(uuid, boolean, text) from public, anon;
revoke all on function public.my_runs_being_checked() from public, anon;
revoke all on function public.competition_results_state(uuid) from public, anon;
grant execute on function public.set_rerun_where(text) to authenticated;
grant execute on function public.reruns_waiting(uuid) to authenticated;
grant execute on function public.record_organiser_rerun(uuid, text, jsonb) to authenticated;
grant execute on function public.competition_rerun_checks(uuid) to authenticated;
grant execute on function public.decide_rerun(uuid, boolean, text) to authenticated;
grant execute on function public.my_runs_being_checked() to authenticated;
grant execute on function public.competition_results_state(uuid) to authenticated;
