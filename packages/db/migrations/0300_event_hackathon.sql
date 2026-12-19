-- Event builder EV-k3e (docs/specs/event-builder.md EV-58): the hackathon block, with its own
-- module (EV-50) and price item (EV-47). Demo slots come next (EV-k3f).
--
-- The brief: the organiser's challenge in a few words (at most 1,000 letters; blocked words
--   refused) and the hand-in window (from, until), inside the event's dates.
-- Team forming: learners stay with their own class (no mixing children across schools). Each
--   learner picks what they like doing most (build, code, design or present; a choice, never
--   text); the class's teacher sees their class's choices and makes balanced teams with the
--   existing team set-up (save_competition_team), the page suggesting a split.
-- Hand-in through the submission kit: a team member hands in the team's project (photos, code,
--   notes) as for a remote build challenge (hand_in_competition), but only inside the hand-in
--   window and while the block is on; judges see the hand-ins as before (competition_hand_ins).

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_hackathon', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_hackathon', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_hackathon');
insert into public.event_services (id, kind, module) values ('hackathon', 'block', 'event_hackathon');

alter table public.competitions
  add column hackathon_brief text check (char_length(hackathon_brief) <= 1000),
  add column hackathon_opens_at timestamptz,
  add column hackathon_closes_at timestamptz,
  add constraint competitions_hackathon_window check (
    (hackathon_opens_at is null) = (hackathon_closes_at is null)
    and (hackathon_closes_at is null or hackathon_closes_at > hackathon_opens_at));

create table public.event_hackathon_strengths (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  strength text not null check (strength in ('build', 'code', 'design', 'present')),
  set_at timestamptz not null default now(),
  primary key (competition_id, learner_id)
);
alter table public.event_hackathon_strengths enable row level security;
revoke all on public.event_hackathon_strengths from public, anon, authenticated;

/** Only the event's organiser changes the brief, and only while the block is on. */
create function public.hackathon_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser changes its hackathon' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_hackathon') then
    raise exception 'the hackathon is switched off for this event' using errcode = '42501';
  end if;
end
$$;

/** Is the hand-in window open now? */
create function public.hackathon_open(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select c.hackathon_opens_at <= now() and now() <= c.hackathon_closes_at
                     from public.competitions c where c.id = p_comp), false)
     and public.event_module_on(p_comp, 'event_hackathon')
$$;

/** The caller's classes that may enter this event (for team forming). */
create function public.hackathon_my_classes(p_comp uuid) returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(s.class_id order by s.class_id), '{}')
    from public.class_staff s
   where public.current_adult() is not null and s.user_id = public.current_adult()
     and public.class_may_enter(p_comp, s.class_id)
$$;

/**
 * The hackathon for its organiser, the teachers of classes that may enter, and learners who can
 * see the event: the brief and window; a learner's own strength, team and hand-ins; a teacher's
 * classes with each learner's nickname, strength and team. Null for anyone else.
 */
create function public.event_hackathon(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_edit boolean := public.confirms_results(p_comp);
  v_on boolean := public.event_module_on(p_comp, 'event_hackathon');
  v_learner uuid := public.current_learner();
  v_classes uuid[] := public.hackathon_my_classes(p_comp);
  v_team public.competition_teams;
begin
  select * into c from public.competitions where id = p_comp;
  if not found then return null; end if;
  if not (v_edit or cardinality(v_classes) > 0
          or (v_learner is not null and public.can_see_competition(p_comp))) then
    return null;
  end if;
  if v_learner is not null then
    select t.* into v_team from public.competition_teams t
      join public.competition_team_members m on m.team_id = t.id
     where t.competition_id = p_comp and m.learner_id = v_learner;
  end if;
  return jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'on', v_on,
    'can_edit', v_edit,
    'brief', case when v_on then c.hackathon_brief end,
    'opens_at', case when v_on then c.hackathon_opens_at end,
    'closes_at', case when v_on then c.hackathon_closes_at end,
    'event_opens_at', c.opens_at,
    'event_closes_at', c.closes_at,
    'hand_in_open', public.hackathon_open(p_comp),
    'team_min', c.team_min,
    'team_max', c.team_max,
    'is_learner', v_learner is not null,
    'my_strength', case when v_on and v_learner is not null then
      (select s.strength from public.event_hackathon_strengths s
        where s.competition_id = p_comp and s.learner_id = v_learner) end,
    'my_team', case when v_on and v_team.id is not null then jsonb_build_object(
      'id', v_team.id, 'name', v_team.name,
      'handed_in', (select count(*)::int from public.submissions x
                     where x.context::text = 'competition' and x.context_ref = v_team.id::text))
      end,
    'handed_in_teams', case when v_on and v_edit then
      (select count(distinct x.context_ref)::int from public.submissions x
        join public.competition_teams t on t.id::text = x.context_ref
       where x.context::text = 'competition' and t.competition_id = p_comp) end,
    'teams', case when v_on and v_edit then
      (select count(*)::int from public.competition_teams t where t.competition_id = p_comp) end,
    'classes', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
        'id', k.id, 'name', k.name,
        'learners', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', l.id, 'nickname', l.nickname,
            'strength', (select s.strength from public.event_hackathon_strengths s
                          where s.competition_id = p_comp and s.learner_id = l.id),
            'team', (select t.name from public.competition_team_members m
                       join public.competition_teams t on t.id = m.team_id
                      where m.competition_id = p_comp and m.learner_id = l.id))
            order by lower(l.nickname)), '[]')
            from public.class_learners cl join public.learners l on l.id = cl.learner_id
           where cl.class_id = k.id))
        order by k.name), '[]')
        from public.classes k where k.id = any (v_classes))
      else '[]'::jsonb end);
end
$$;

/** The events with a hackathon the caller runs, teaches for or takes part in (for card links). */
create function public.events_with_hackathon() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.id), '{}')
    from public.competitions c
   where c.hackathon_opens_at is not null
     and c.status = 'open' and c.hidden_at is null
     and public.event_module_on(c.id, 'event_hackathon')
     and (public.confirms_results(c.id)
          or (public.current_learner() is not null and public.can_see_competition(c.id))
          or cardinality(public.hackathon_my_classes(c.id)) > 0)
$$;

/** The organiser sets the brief and the hand-in window (both inside the event's dates). */
create function public.save_hackathon(p_comp uuid, p_brief text, p_opens timestamptz,
  p_closes timestamptz) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_brief text := nullif(btrim(coalesce(p_brief, '')), '');
begin
  perform public.hackathon_guard(p_comp);
  select * into c from public.competitions where id = p_comp;
  if v_brief is not null and char_length(v_brief) > 1000 then
    raise exception 'a brief has at most 1000 letters' using errcode = '22023';
  end if;
  if v_brief is not null and public.words_flagged(v_brief) then
    raise exception 'the brief has words we can''t show' using errcode = '22023';
  end if;
  if (p_opens is null) <> (p_closes is null) or p_closes <= p_opens then
    raise exception 'hand-ins close after they open' using errcode = '22023';
  end if;
  if p_opens is not null and (p_opens < c.opens_at or p_closes > c.closes_at) then
    raise exception 'hand-ins fall inside the event''s dates' using errcode = '22023';
  end if;
  update public.competitions
     set hackathon_brief = v_brief, hackathon_opens_at = p_opens, hackathon_closes_at = p_closes
   where id = p_comp;
  perform public.write_audit('events.hackathon', 'competition:' || p_comp, null,
    jsonb_build_object('opens_at', p_opens, 'closes_at', p_closes), null);
end
$$;

/** A learner picks what they like doing most (or clears it), until they are in a team. */
create function public.set_hackathon_strength(p_comp uuid, p_strength text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_learner uuid := public.current_learner();
begin
  if v_learner is null then raise exception 'Sign in as a learner' using errcode = '42501'; end if;
  if not public.can_see_competition(p_comp)
     or not public.event_module_on(p_comp, 'event_hackathon') then
    raise exception 'this hackathon is not open to you' using errcode = '42501';
  end if;
  if not exists (select 1 from public.competitions c
                  where c.id = p_comp and c.status = 'open' and c.hidden_at is null
                    and now() <= c.closes_at) then
    raise exception 'this event is closed' using errcode = '22023';
  end if;
  if p_strength is null then
    delete from public.event_hackathon_strengths
     where competition_id = p_comp and learner_id = v_learner;
  elsif p_strength not in ('build', 'code', 'design', 'present') then
    raise exception 'pick build, code, design or present' using errcode = '22023';
  else
    insert into public.event_hackathon_strengths (competition_id, learner_id, strength)
      values (p_comp, v_learner, p_strength)
      on conflict (competition_id, learner_id)
      do update set strength = excluded.strength, set_at = now();
  end if;
end
$$;

-- Hand-ins: a remote build challenge as before (migration 0255), or an event whose hackathon is
-- on, inside its hand-in window.
create or replace function public.hand_in_competition(p_id text, p_team uuid, p_recorded_at timestamptz,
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
  if c.format::text = 'build_remote' then
    perform public.competition_switch_check(c.id);
    if c.status <> 'open' or c.hidden_at is not null or now() < c.opens_at or now() > c.closes_at then
      raise exception 'This challenge is not open for hand-ins' using errcode = '22023';
    end if;
  elsif public.event_module_on(c.id, 'event_hackathon') and c.hackathon_opens_at is not null then
    perform public.competition_switch_check(c.id);
    if c.status <> 'open' or c.hidden_at is not null or not public.hackathon_open(c.id) then
      raise exception 'This hackathon is not open for hand-ins' using errcode = '22023';
    end if;
  else
    raise exception 'Only a remote build challenge or a hackathon takes hand-ins'
      using errcode = '22023';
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

-- The hand-in page lists hackathons too, with their hand-in window as the dates.
create or replace function public.my_remote_builds()
returns table (team_id uuid, team text, competition_id uuid, competition text, opens_at timestamptz,
  closes_at timestamptz, handed_in int)
language sql stable security definer
set search_path = ''
as $$
  select * from (
    select t.id, t.name, c.id, c.name,
           case when c.format::text = 'build_remote' then c.opens_at else c.hackathon_opens_at end,
           case when c.format::text = 'build_remote' then c.closes_at else c.hackathon_closes_at end
             as closes,
           (select count(*)::int from public.submissions s
             where s.context::text = 'competition' and s.context_ref = t.id::text)
      from public.competition_team_members m
      join public.competition_teams t on t.id = m.team_id
      join public.competitions c on c.id = t.competition_id
     where m.learner_id = public.current_learner()
       and c.status = 'open' and c.hidden_at is null
       and ((c.format::text = 'build_remote' and now() <= c.closes_at
             and (select count(*) from public.competition_switches w
                   where w.key in ('competitions', 'remote_builds') and w.is_on) = 2)
         or (c.format::text <> 'build_remote' and c.hackathon_closes_at is not null
             and now() <= c.hackathon_closes_at
             and public.event_module_on(c.id, 'event_hackathon')
             and (select w.is_on from public.competition_switches w
                   where w.key = 'competitions')))
  ) x
   order by x.closes
$$;

revoke all on function public.hackathon_guard(uuid), public.hackathon_open(uuid),
  public.hackathon_my_classes(uuid), public.event_hackathon(uuid),
  public.events_with_hackathon(), public.save_hackathon(uuid, text, timestamptz, timestamptz),
  public.set_hackathon_strength(uuid, text) from public, anon, authenticated;
grant execute on function public.event_hackathon(uuid), public.events_with_hackathon(),
  public.save_hackathon(uuid, text, timestamptz, timestamptz),
  public.set_hackathon_strength(uuid, text) to authenticated;
revoke all on function public.hand_in_competition(text, uuid, timestamptz, jsonb, int),
  public.my_remote_builds() from public, anon;
grant execute on function public.hand_in_competition(text, uuid, timestamptz, jsonb, int),
  public.my_remote_builds() to authenticated;
