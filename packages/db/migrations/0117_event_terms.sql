-- Event builder EV-f part 3d (owner decisions 2026-12-07; docs/specs/event-builder.md EV-10): event
-- terms and conditions. Robots For All keeps one event terms document, versioned; the owner
-- publishes each version from the back office once the lawyer has signed it off (the note says
-- so). An organiser may add its own extra terms to an event while it is a draft. Every adult who
-- registers a team (a teacher's class team, a guest team's coach) accepts the current versions
-- of both, once per event, and the server checks it before a new team is saved. Until a terms
-- version is published nothing is asked, so today's competitions keep working. Guest teams stay
-- behind the guest_teams legal switch. Walk-in teams are added by the organiser on the day.

create table public.event_terms (
  version smallint primary key check (version between 1 and 999),
  body text not null check (char_length(btrim(body)) between 50 and 20000),
  lawyer_note text not null check (char_length(btrim(lawyer_note)) between 3 and 500),
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz not null default now()
);
alter table public.event_terms enable row level security;
revoke all on public.event_terms from public, anon, authenticated;

alter table public.competitions
  add column extra_terms text check (char_length(btrim(extra_terms)) between 20 and 5000),
  add column extra_terms_version smallint not null default 0 check (extra_terms_version between 0 and 999);

create table public.competition_terms_accepted (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  terms_version smallint not null references public.event_terms (version),
  extra_version smallint not null,
  accepted_at timestamptz not null default now(),
  primary key (competition_id, user_id, terms_version, extra_version)
);
alter table public.competition_terms_accepted enable row level security;
revoke all on public.competition_terms_accepted from public, anon, authenticated;

/** The current published version of our event terms, or null before the first. */
create function public.event_terms_version() returns smallint
language sql stable security definer
set search_path = ''
as $$
  select max(version) from public.event_terms
$$;

/** The owner publishes a new version, after the lawyer's sign-off (the note records it). */
create function public.publish_event_terms(p_body text, p_note text) returns smallint
language plpgsql security definer
set search_path = ''
as $$
declare v smallint;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner publishes the event terms' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'say when and how the lawyer signed these terms off' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_body, ''))) < 50 then
    raise exception 'the terms need at least 50 letters' using errcode = '22023';
  end if;
  v := coalesce(public.event_terms_version(), 0) + 1;
  insert into public.event_terms (version, body, lawyer_note, published_by)
  values (v, btrim(p_body), btrim(p_note), auth.uid());
  perform public.write_audit('events.terms_published', 'event_terms:' || v, null,
    jsonb_build_object('version', v, 'note', btrim(p_note)), null);
  return v;
end
$$;

/** Every published version, newest first, for the owner's back-office page. */
create function public.event_terms_history()
returns table (version smallint, body text, lawyer_note text, published_at timestamptz,
  accepted int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sees the event terms history' using errcode = '42501';
  end if;
  return query
    select t.version, t.body, t.lawyer_note, t.published_at,
           (select count(*)::int from public.competition_terms_accepted a
             where a.terms_version = t.version)
      from public.event_terms t order by t.version desc;
end
$$;

/** The organiser adds, changes or removes its own extra terms while the event is a draft. */
create function public.set_competition_extra_terms(p_id uuid, p_text text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare c public.competitions;
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  select * into c from public.competitions where id = p_id;
  if c.id is null or not public.runs_competition(p_id) then
    raise exception 'only this competition''s organisers set its terms' using errcode = '42501';
  end if;
  if c.status <> 'draft' then
    raise exception 'extra terms are set before the competition opens' using errcode = '22023';
  end if;
  if v_text is not null and char_length(v_text) not between 20 and 5000 then
    raise exception 'extra terms have 20 to 5000 letters' using errcode = '22023';
  end if;
  if v_text is not distinct from c.extra_terms then
    return;
  end if;
  update public.competitions
     set extra_terms = v_text, extra_terms_version = extra_terms_version + 1
   where id = p_id;
  perform public.write_audit('events.extra_terms', 'competition:' || p_id,
    jsonb_build_object('version', c.extra_terms_version),
    jsonb_build_object('version', c.extra_terms_version + 1, 'removed', v_text is null), null);
end
$$;

/** Whether this adult may register a team: nothing published yet, or the current terms accepted. */
create function public.event_terms_ok(p_id uuid, p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.event_terms_version() is null
      or exists (select 1 from public.competition_terms_accepted a
                   join public.competitions c on c.id = a.competition_id
                  where a.competition_id = p_id and a.user_id = p_user
                    and a.terms_version = public.event_terms_version()
                    and a.extra_version = c.extra_terms_version)
$$;

/**
 * The terms a registering adult reads: ours (current version) and the organiser's extra terms,
 * and whether this adult has accepted them. Null terms: nothing to accept yet.
 */
create function public.event_terms_for(p_id uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'version', t.version, 'body', t.body,
    'extra', c.extra_terms, 'extra_version', c.extra_terms_version,
    'accepted', public.event_terms_ok(c.id, auth.uid()))
    from public.competitions c
    left join public.event_terms t on t.version = public.event_terms_version()
   where c.id = p_id and c.hidden_at is null and c.status in ('draft', 'open')
$$;

/** The adult accepts the versions they read; refused if either has changed since. */
create function public.accept_event_terms(p_id uuid, p_version int, p_extra int) returns void
language plpgsql security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  select * into c from public.competitions where id = p_id and hidden_at is null and status = 'open';
  if c.id is null or auth.uid() is null then
    raise exception 'this competition isn''t taking teams' using errcode = '22023';
  end if;
  if public.event_terms_version() is null then
    raise exception 'there are no event terms to accept yet' using errcode = '22023';
  end if;
  if p_version is distinct from public.event_terms_version()
     or p_extra is distinct from c.extra_terms_version then
    raise exception 'the terms have changed: read them again' using errcode = '22023';
  end if;
  insert into public.competition_terms_accepted (competition_id, user_id, terms_version, extra_version)
  values (p_id, auth.uid(), p_version, p_extra)
  on conflict do nothing;
end
$$;

-- A new class team waits for its teacher to accept the terms.
create or replace function public.save_competition_team(
  p_team uuid, p_competition uuid, p_class uuid, p_name text, p_members uuid[]
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_name text := btrim(coalesce(p_name, ''));
  v_team uuid := p_team;
  v_count int := coalesce(cardinality(p_members), 0);
  v_min int;
begin
  select * into c from public.competitions where id = p_competition;
  if not found or c.status <> 'open' or c.hidden_at is not null or now() > c.closes_at then
    raise exception 'teams can be made only while the competition is open' using errcode = '22023';
  end if;
  -- Event terms (EV-f part 3d): a new team's teacher has accepted the current terms first.
  if p_team is null and not public.event_terms_ok(p_competition, auth.uid()) then
    raise exception 'accept the event''s terms and conditions first' using errcode = '22023';
  end if;
  if not public.is_class_staff(p_class) then
    raise exception 'you don''t teach this class' using errcode = '42501';
  end if;
  if not public.class_may_enter(p_competition, p_class) then
    raise exception 'this class can''t enter this competition' using errcode = '42501';
  end if;
  -- Simulator formats: teams only when the size allows (one learner enters alone). Real-robot
  -- formats: every entrant is a team, of one learner or more, so judges can pick it.
  v_min := case when public.is_robot_format(c.format) then c.team_min
                else greatest(c.team_min, 2) end;
  if c.team_max < 2 and not public.is_robot_format(c.format) then
    raise exception 'this competition is for one learner at a time' using errcode = '22023';
  end if;
  if v_count < v_min or v_count > c.team_max then
    raise exception 'a team here has % to % learners', v_min, c.team_max using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_members) m
              where not exists (select 1 from public.class_learners l
                                 where l.class_id = p_class and l.learner_id = m)) then
    raise exception 'every member must be in the class' using errcode = '22023';
  end if;
  if char_length(v_name) not between 2 and 30 then
    raise exception 'a team name has 2 to 30 letters' using errcode = '22023';
  end if;
  if v_team is null then
    insert into public.competition_teams (competition_id, class_id, name, needs_check, created_by)
    values (p_competition, p_class, v_name, public.words_flagged(v_name), public.current_adult())
    returning id into v_team;
  else
    if exists (select 1 from public.competition_entries e where e.team_id = v_team) then
      raise exception 'this team has entered: its members can''t change' using errcode = '22023';
    end if;
    update public.competition_teams t
       set name = v_name, needs_check = t.needs_check or public.words_flagged(v_name)
     where t.id = v_team and t.competition_id = p_competition and t.class_id = p_class;
    if not found then
      raise exception 'no such team' using errcode = 'P0002';
    end if;
    delete from public.competition_team_members where team_id = v_team;
  end if;
  begin
    insert into public.competition_team_members (team_id, competition_id, learner_id)
    select v_team, p_competition, m from unnest(p_members) m;
  exception when unique_violation then
    raise exception 'a learner can be in only one team in a competition' using errcode = '22023';
  end;
  return v_team;
end
$$;

-- A guest team waits for its coach to accept the terms.
create or replace function public.register_guest_team(p_id uuid, p_coach uuid, p_code text, p_team jsonb,
  p_members jsonb, p_coach_name_enc bytea, p_key_version int)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_reg jsonb;
  v_fields text[];
  v_n int := jsonb_array_length(coalesce(p_members, '[]'::jsonb));
  v_years int[];
  v_category text;
  v_team uuid;
  v_status text;
  m jsonb;
  i int := 0;
begin
  perform public.guest_switch_check();
  select * into c from public.competitions
   where guest_code = upper(btrim(p_code)) and status = 'open' and hidden_at is null;
  if c.id is null then
    raise exception 'this registration link is not open' using errcode = '22023';
  end if;
  -- Event terms (EV-f part 3d): the coach has accepted the current terms first.
  if not public.event_terms_ok(c.id, p_coach) then
    raise exception 'accept the event''s terms and conditions first' using errcode = '22023';
  end if;
  v_reg := c.event_settings -> 'registration';
  if not coalesce((v_reg ->> 'guest_teams')::boolean, false) then
    raise exception 'this event doesn''t take guest teams' using errcode = '22023';
  end if;
  if now() > c.closes_at - make_interval(days => coalesce((v_reg ->> 'deadline_days')::int, 0)) then
    raise exception 'registration has closed' using errcode = '22023';
  end if;
  select array_agg(f) into v_fields from jsonb_array_elements_text(v_reg -> 'fields') f;
  if v_n < (v_reg ->> 'team_min')::int or v_n > least((v_reg ->> 'team_max')::int, 8) then
    raise exception 'a team here has % to % members', v_reg ->> 'team_min', v_reg ->> 'team_max'
      using errcode = '22023';
  end if;
  if (select count(*) from public.guest_teams g
       where g.competition_id = c.id and g.status in ('waiting', 'approved'))
     >= (v_reg ->> 'max_teams')::int then
    raise exception 'this event is full' using errcode = '22023';
  end if;
  -- Only the fields the template asks (EV-10): anything else is refused, not ignored. Gender is
  -- always asked (owner decision 2026-12-07): female or male, for the participation counts.
  for m in select * from jsonb_array_elements(p_members) loop
    if coalesce(m ->> 'gender', '') not in ('female', 'male') then
      raise exception 'each member''s gender is female or male' using errcode = '22023';
    end if;
    if (m ? 'name_enc') <> ('member_names' = any(v_fields))
       or (m ? 'birth_year') <> ('birth_year' = any(v_fields)) then
      raise exception 'each member gives exactly the fields this event asks' using errcode = '22023';
    end if;
  end loop;
  if (p_team ? 'school') <> ('school' = any(v_fields))
     or (p_team ? 'province') <> ('province' = any(v_fields))
     or (p_team ? 'robot_name') <> ('robot_name' = any(v_fields))
     or (p_coach_name_enc is not null) <> ('coach_name' = any(v_fields)) then
    raise exception 'the team gives exactly the fields this event asks' using errcode = '22023';
  end if;
  select array_agg((x ->> 'birth_year')::int) into v_years from jsonb_array_elements(p_members) x;
  if c.event_settings ? 'categories' then
    v_category := public.guest_category(c.event_settings, c.event_year, v_years);
    if v_category is null then
      raise exception 'no category fits this team (its oldest member decides)' using errcode = '22023';
    end if;
  end if;
  v_status := case when coalesce((v_reg ->> 'approval')::boolean, true) then 'waiting' else 'approved' end;
  insert into public.guest_teams (id, competition_id, name, category, school, province, robot_name,
      coach_user_id, coach_name_enc, key_version, status, needs_check, delete_after)
    values (p_id, c.id, btrim(p_team ->> 'name'), v_category, nullif(btrim(p_team ->> 'school'), ''),
      p_team ->> 'province', nullif(btrim(p_team ->> 'robot_name'), ''), p_coach,
      p_coach_name_enc, p_key_version, v_status,
      public.words_flagged(p_team ->> 'name') or public.words_flagged(p_team ->> 'robot_name'),
      (greatest(c.closes_at, now()) + interval '12 months')::date)
    returning id into v_team;
  for m in select * from jsonb_array_elements(p_members) loop
    i := i + 1;
    insert into public.guest_members (team_id, seat, name_enc, birth_year, gender)
      values (v_team, i, decode(m ->> 'name_enc', 'hex'), (m ->> 'birth_year')::int,
        (m ->> 'gender')::public.gender);
  end loop;
  insert into public.audit_log (action, target, after, user_id)
    values ('events.guest_registered', 'competition:' || c.id,
      jsonb_build_object('team', v_team, 'members', v_n), p_coach);
  return v_team;
end
$$;

revoke all on function public.event_terms_version(), public.publish_event_terms(text, text),
  public.event_terms_history(), public.set_competition_extra_terms(uuid, text),
  public.event_terms_ok(uuid, uuid), public.event_terms_for(uuid),
  public.accept_event_terms(uuid, int, int) from public, anon, authenticated;
grant execute on function public.publish_event_terms(text, text), public.event_terms_history(),
  public.set_competition_extra_terms(uuid, text), public.event_terms_for(uuid),
  public.accept_event_terms(uuid, int, int) to authenticated;
