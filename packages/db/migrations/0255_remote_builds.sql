-- Submissions SUB-4d1 (docs/specs/submissions.md §2, §6; competitions spec §2 "Build challenge
-- (remote)"): a remote build challenge. Teams build at home or school and hand in photos, notes and
-- code through the submission kit; judges score each hand-in with the showcase rubric (works,
-- design, explain, teamwork, 0 to 5 each) from their phones, as at a venue. The AI's first score
-- and the people who confirm it come next (SUB-4d2); the public gallery after a person's review
-- after that (SUB-4d3).
--
--   * The format `build_remote` has been in the enum since migration 0047; it now runs: teams of
--     one or more (like the real-robot formats), judges, no event day.
--   * Its own kind switch, `remote_builds`, starts off like every other (CP-36).
--   * A hand-in's context is `competition`, its reference the team's id: one team, one
--     competition. Each hand-in again is a new version; judges see the latest.
--   * Judges see the hand-ins of the competitions they judge (sees_submission), nothing else of
--     the learners. Videos stay with the learner's teachers (sees_video is unchanged).

alter table public.competition_switches drop constraint competition_switches_key_check;
alter table public.competition_switches add constraint competition_switches_key_check check (key in (
  'competitions', 'community_competitions', 'official_competitions', 'simulator_challenges',
  'real_robot_events', 'match_play', 'hosted_events', 'organiser_school', 'organiser_club',
  'organiser_family', 'organiser_foundation', 'organiser_organiser', 'organiser_classes',
  'remote_builds'));
insert into public.competition_switches (key) values ('remote_builds');
-- A competition module like match play, mirroring the register (packages/modules/src/modules.ts):
-- its platform switch is the competition switch above; kinds of organisation as match play.
insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('remote_builds', 'competitions', 'addon', null, array['competitions'], null, 'remote_builds',
   true, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'remote_builds', d.kind, d.is_on from public.module_kind_defaults d
 where d.module = 'match_play';

create or replace function public.competition_needs(p_official boolean, p_format public.competition_format,
  p_template text, p_org uuid, p_class uuid) returns text[]
language sql stable security definer
set search_path = ''
as $$
  select array_remove(array[
    'competitions',
    case when p_official then 'official_competitions' else 'community_competitions' end,
    case when p_format::text in ('sim_challenge', 'season_run', 'maze_day', 'tryit_round')
           then 'simulator_challenges'
         when p_format::text in ('robot_timed', 'robot_showcase') then 'real_robot_events'
         when p_format::text = 'robot_match' then 'match_play'
         when p_format::text = 'build_remote' then 'remote_builds' end,
    -- Hosted events: a template other than the format's built-in one (every competition links
    -- its format's built-in template, migration 0101).
    case when p_template is not null and p_template is distinct from public.format_template(p_format)
         then 'hosted_events' end,
    case when not p_official and p_org is not null then
      (select 'organiser_' || o.kind::text from public.organisations o where o.id = p_org) end,
    case when not p_official and p_class is not null then 'organiser_classes' end
  ], null)
$$;

-- Teams and judges as for the real-robot formats (team set-up, the judging list).
create or replace function public.is_robot_format(p_format public.competition_format) returns boolean
language sql immutable
set search_path = ''
as $$ select p_format::text in ('robot_timed', 'robot_showcase', 'robot_match', 'robot_missions',
  'build_remote') $$;

-- No event day for a remote build: nobody comes to a venue.
create or replace function public.no_remote_event_day() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.format::text = 'build_remote' and new.event_day then
    raise exception 'a remote build challenge has no event day' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger competitions_no_remote_event_day before insert or update on public.competitions
  for each row execute function public.no_remote_event_day();

alter type public.submission_context add value if not exists 'competition';

-- The enum's new value can't be used in this transaction, so the check compares its text.
alter table public.submissions drop constraint submissions_context_ref_check;
alter table public.submissions add constraint submissions_context_ref_check check (
  case when allocation_id is not null then context_ref = allocation_id::text
       when context::text = 'challenge'
         then context_ref ~ '^[a-z]+(_[a-z]+)*$' and length(context_ref) <= 30
       when context::text = 'competition'
         then context_ref ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       else context_ref ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$' end);

/** The competition a hand-in was made for, or null when it wasn't for one. */
create function public.submission_competition(p_submission text) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select t.competition_id from public.submissions s
    join public.competition_teams t on t.id::text = s.context_ref
   where s.id = p_submission and s.context::text = 'competition'
$$;
revoke all on function public.submission_competition(text) from public, anon, authenticated;

/**
 * A team member hands in their team's build for a remote build challenge: the submission now,
 * its files afterwards through the files service. Idempotent by id; each hand-in again is a new
 * version. Only while the competition is open and switched on, and inside its dates.
 */
create function public.hand_in_competition(p_id text, p_team uuid, p_recorded_at timestamptz,
  p_items jsonb, p_files int) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  c public.competitions;
  v_members uuid[];
  v_version int;
  v_item jsonb;
  v_pos int := 0;
begin
  if v_learner is null then raise exception 'Sign in as a learner to hand in work'; end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'A parent has not agreed to keep this learner''s work';
  end if;
  select version into v_version from public.submissions where id = p_id;
  if found then return v_version; end if;
  select c2.* into c from public.competitions c2
    join public.competition_teams t on t.competition_id = c2.id
   where t.id = p_team;
  if c.id is null or not exists (select 1 from public.competition_team_members m
                                  where m.team_id = p_team and m.learner_id = v_learner) then
    -- A plain refusal (400), not 42501: the phone's outbox reads 403 as signed out.
    raise exception 'You are not in this team' using errcode = '22023';
  end if;
  if c.format::text <> 'build_remote' then
    raise exception 'Only a remote build challenge takes hand-ins' using errcode = '22023';
  end if;
  perform public.competition_switch_check(c.id);
  if c.status <> 'open' or c.hidden_at is not null or now() < c.opens_at or now() > c.closes_at then
    raise exception 'This challenge is not open for hand-ins' using errcode = '22023';
  end if;
  if p_recorded_at > now() + interval '5 minutes' then
    raise exception 'The phone''s clock is ahead';
  end if;
  if p_files is null or p_files not between 1 and 12 then
    raise exception 'A build needs at least one photo or file' using errcode = '22023';
  end if;
  p_items := coalesce(p_items, '[]'::jsonb);
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 3 then
    raise exception 'Too many items' using errcode = '22023';
  end if;
  select array_agg(m.learner_id order by m.learner_id) into v_members
    from public.competition_team_members m where m.team_id = p_team;
  select coalesce(max(s.version), 0) + 1 into v_version from public.submissions s
    where s.context::text = 'competition' and s.context_ref = p_team::text;
  insert into public.submissions (id, context, context_ref, learner_ids, submitted_by_learner,
      version, files_expected, recorded_at)
    values (p_id, 'competition', p_team::text, v_members, v_learner, v_version, p_files,
      p_recorded_at);
  -- Written notes only: photos and code come through the files service.
  for v_item in select * from jsonb_array_elements(p_items) loop
    if v_item->>'type' is distinct from 'notes'
       or v_item->>'prompt' is null or v_item->>'prompt' not in ('made', 'tested', 'improved')
       or length(coalesce(v_item->>'body', '')) not between 1 and 500 then
      raise exception 'Only written notes go with a hand-in' using errcode = '22023';
    end if;
    insert into public.submission_items (submission_id, type, position, prompt, body)
      values (p_id, 'notes', v_pos, v_item->>'prompt', v_item->>'body');
    v_pos := v_pos + 1;
  end loop;
  return v_version;
end;
$$;
revoke all on function public.hand_in_competition(text, uuid, timestamptz, jsonb, int) from public, anon;
grant execute on function public.hand_in_competition(text, uuid, timestamptz, jsonb, int) to authenticated;

-- Judges see the hand-ins of the competitions they judge; otherwise as before (migration 0094).
create or replace function public.sees_submission(p_submission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.submissions s, unnest(s.learner_ids) l(id)
    where s.id = p_submission
      and (l.id = public.current_learner() or public.is_guardian(l.id)
        or public.staff_sees_learner(l.id)))
  or exists (select 1 from public.task_marks tm
      join public.moderations m on m.allocation_id = tm.allocation_id
     where tm.submission_id = p_submission and tm.learner_id = any (m.sample)
       and public.is_smt(public.allocation_org(m.allocation_id)))
  or coalesce(public.can_judge(public.submission_competition(p_submission)), false)
$$;

/**
 * For a judge: each team's latest hand-in in a remote build challenge, with its photos, notes and
 * code (files through the files service, which asks sees_submission). Teams by name only.
 */
create function public.competition_hand_ins(p_id uuid)
returns table (team_id uuid, team text, submission_id text, version int, handed_in_at timestamptz,
  items jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.can_judge(p_id) then
    raise exception 'you don''t judge this competition' using errcode = '42501';
  end if;
  return query
    select t.id, t.name, s.id, s.version, s.handed_in_at,
           coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'type', i.type,
                       'key', i.object_key, 'description', i.description, 'body', i.body,
                       'runs', i.runs) order by i.position)
                       from public.submission_items i
                      where i.submission_id = s.id and i.hidden_at is null
                        and i.type::text <> 'video'
                        and (i.type::text <> 'photo' or i.face_check in ('passed', 'blurred'))),
                    '[]'::jsonb)
      from public.competition_teams t
      join lateral (select * from public.submissions x
                     where x.context::text = 'competition' and x.context_ref = t.id::text
                     order by x.version desc limit 1) s on true
     where t.competition_id = p_id
     order by t.name;
end
$$;
revoke all on function public.competition_hand_ins(uuid) from public, anon;
grant execute on function public.competition_hand_ins(uuid) to authenticated;

/** A team member's own team's hand-ins (versions, newest first), for the hand-in page. */
create function public.my_competition_hand_ins(p_team uuid)
returns table (submission_id text, version int, handed_in_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.version, s.handed_in_at from public.submissions s
   where s.context::text = 'competition' and s.context_ref = p_team::text
     and exists (select 1 from public.competition_team_members m
                  where m.team_id = p_team and m.learner_id = public.current_learner())
   order by s.version desc
   limit 20
$$;
revoke all on function public.my_competition_hand_ins(uuid) from public, anon;
grant execute on function public.my_competition_hand_ins(uuid) to authenticated;

/**
 * A learner's teams in remote build challenges they can see now (open, switched on, not hidden),
 * soonest closing first, for the hand-in page. Team and competition names only.
 */
create function public.my_remote_builds()
returns table (team_id uuid, team text, competition_id uuid, competition text, opens_at timestamptz,
  closes_at timestamptz, handed_in int)
language sql stable security definer
set search_path = ''
as $$
  select t.id, t.name, c.id, c.name, c.opens_at, c.closes_at,
         (select count(*)::int from public.submissions s
           where s.context::text = 'competition' and s.context_ref = t.id::text)
    from public.competition_team_members m
    join public.competition_teams t on t.id = m.team_id
    join public.competitions c on c.id = t.competition_id
   where m.learner_id = public.current_learner()
     and c.format::text = 'build_remote' and c.status = 'open' and c.hidden_at is null
     and now() <= c.closes_at
     and (select count(*) from public.competition_switches w
           where w.key in ('competitions', 'remote_builds') and w.is_on) = 2
   order by c.closes_at
$$;
revoke all on function public.my_remote_builds() from public, anon;
grant execute on function public.my_remote_builds() to authenticated;

/** Remote builds are scored with the showcase rubric; otherwise as in migration 0118. */
create or replace function public.save_judge_scores(p_scores jsonb) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  s jsonb;
  c public.competitions;
  v_team uuid;
  v_at timestamptz;
  v_head boolean;
  v_last timestamptz;
  v_missions boolean;
  v_rubric boolean;
  v_saved int := 0;
begin
  if jsonb_typeof(p_scores) <> 'array' or jsonb_array_length(p_scores) > 200 then
    raise exception 'send up to 200 scores at a time' using errcode = '22023';
  end if;
  for s in select * from jsonb_array_elements(p_scores) loop
    select * into c from public.competitions where id = (s ->> 'competition')::uuid;
    if not found or not public.can_judge(c.id) then
      raise exception 'you don''t judge this competition' using errcode = '42501';
    end if;
    if c.format::text not in ('robot_timed', 'robot_showcase', 'robot_missions', 'build_remote')
       or c.status <> 'open' then
      raise exception 'this competition has no judged runs' using errcode = '22023';
    end if;
    v_missions := c.format::text = 'robot_missions';
    v_rubric := c.format::text in ('robot_showcase', 'build_remote');
    select t.id into v_team from public.competition_teams t
     where t.id = (s ->> 'team')::uuid and t.competition_id = c.id;
    if v_team is null then
      raise exception 'this team isn''t in this competition' using errcode = '22023';
    end if;
    -- A remote build is judged from its hand-in: a team that hasn't handed in has nothing to score.
    if c.format::text = 'build_remote' and not exists (select 1 from public.submissions x
         where x.context::text = 'competition' and x.context_ref = v_team::text) then
      raise exception 'this team hasn''t handed in its build' using errcode = '22023';
    end if;
    v_head := coalesce((s ->> 'head')::boolean, false) and public.is_head_judge(c.id);
    v_at := (s ->> 'judged_at')::timestamptz;
    -- Judges score during the event; a head judge may decide a run afterwards (the grace days).
    -- A remote build is judged after hand-ins close, inside the grace days, by every judge.
    v_last := c.closes_at;
    if v_head or c.format::text = 'build_remote' then
      v_last := v_last + public.competition_grace();
    end if;
    if v_at is null or v_at < c.opens_at - interval '1 day' or v_at > v_last
       or v_at > now() + interval '2 minutes' then
      raise exception 'this score was made outside the competition''s dates' using errcode = '22023';
    end if;
    if now() > c.closes_at + public.competition_grace() then
      raise exception 'this competition closed more than 7 days ago' using errcode = '22023';
    end if;
    if c.format = 'robot_timed' and not coalesce((s ->> 'did_not_finish')::boolean, false)
       and (s ->> 'time_ms') is null then
      raise exception 'a timed run needs its time' using errcode = '22023';
    end if;
    if v_rubric and public.rubric_points(s -> 'rubric') is null then
      raise exception 'score all four criteria from 0 to 5' using errcode = '22023';
    end if;
    if v_missions and public.competition_sheet(c.id, public.team_bracket(v_team)) is null then
      raise exception 'this event has no score sheet' using errcode = '22023';
    end if;
    if v_missions
       and public.mission_points(public.competition_sheet(c.id, public.team_bracket(v_team)), s -> 'counts') is null then
      raise exception 'enter whole counts within the score sheet''s limits' using errcode = '22023';
    end if;
    begin
      insert into public.competition_scores as x
        (id, competition_id, team_id, judge_id, head, run, time_ms, penalties, did_not_finish,
         rubric, counts, judged_at)
      values (
        (s ->> 'id')::uuid, c.id, v_team, public.current_adult(), v_head,
        case when c.format::text = 'build_remote' then 1
             else coalesce((s ->> 'run')::smallint, 1) end,
        case when c.format = 'robot_timed' then (s ->> 'time_ms')::int end,
        case when c.format = 'robot_timed' then coalesce((s ->> 'penalties')::smallint, 0) else 0 end,
        c.format = 'robot_timed' and coalesce((s ->> 'did_not_finish')::boolean, false),
        case when v_rubric then s -> 'rubric' end,
        case when v_missions then s -> 'counts' end,
        v_at)
      on conflict (team_id, run, judge_id) do update
        set time_ms = excluded.time_ms, penalties = excluded.penalties,
            did_not_finish = excluded.did_not_finish, rubric = excluded.rubric,
            counts = excluded.counts,
            head = excluded.head, judged_at = excluded.judged_at, received_at = now()
        where x.id = excluded.id or x.judged_at <= excluded.judged_at;
      exception when unique_violation then
        null; -- this phone id is already saved (for another run): nothing to change
    end;
    v_saved := v_saved + 1;
  end loop;
  return v_saved;
end
$$;
