-- Projects from different schools (event builder EV-93, EV-SF-g2c; owner 2026-12-25: the
-- two-teacher invite).
--
-- A team is made by one class's teacher from their own class (CPT-3). For a project of one or two
-- learners from the same or different schools and grades, the team's teacher gives a one-time
-- partner code; another teacher (of a class at a verified school that may enter, who has accepted
-- the event's terms) adds one of their own learners with it. Both organisations are verified.
-- Each teacher sees only the team's name and the other members' nicknames and grades: never their
-- class, school or anything else. Each partner learner is a team member like any other, so the
-- event's consents, passes, My event and certificates work as for every member. Either teacher
-- removes a partner learner until the team has entered.
--
-- Codes last 7 days, one per team; making a new one replaces the old. Every step is audited.

create table public.event_team_partner_codes (
  team_id uuid primary key references public.competition_teams (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{8}$'),
  made_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null default now() + interval '7 days'
);

create table public.event_team_partners (
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  class_id uuid not null references public.classes (id) on delete cascade,
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (team_id, learner_id)
);
create index event_team_partners_class on public.event_team_partners (class_id);

alter table public.event_team_partner_codes enable row level security;
alter table public.event_team_partners enable row level security;
revoke all on public.event_team_partner_codes, public.event_team_partners
  from public, anon, authenticated;

/** The class's school or club is verified. Internal. */
create function public.class_org_verified(p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.classes k
                   join public.organisations o on o.id = k.organisation_id
                  where k.id = p_class and o.verified_at is not null)
$$;

/** A team's members and partners may still change: open, not entered. Internal. */
create function public.team_partner_open(p_team uuid) returns public.competitions
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
begin
  select x.* into c from public.competitions x
    join public.competition_teams t on t.competition_id = x.id
   where t.id = p_team;
  if c.id is null then raise exception 'no such team' using errcode = 'P0002'; end if;
  if c.status <> 'open' or c.hidden_at is not null or now() > c.closes_at then
    raise exception 'teams can change only while the event is open' using errcode = '22023';
  end if;
  if exists (select 1 from public.competition_entries e where e.team_id = p_team) then
    raise exception 'this team has entered: its members can''t change' using errcode = '22023';
  end if;
  return c;
end
$$;

/** The team's teacher makes a one-time code for a teacher at another school. */
create function public.make_team_partner_code(p_team uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_class uuid;
  v_code text;
begin
  select class_id into v_class from public.competition_teams where id = p_team;
  if v_class is null or not public.is_class_staff(v_class) then
    raise exception 'you don''t teach this team''s class' using errcode = '42501';
  end if;
  c := public.team_partner_open(p_team);
  if not public.class_org_verified(v_class) then
    raise exception 'your school is verified first' using errcode = '42501';
  end if;
  if (select count(*) from public.competition_team_members m where m.team_id = p_team)
       >= c.team_max then
    raise exception 'this team is full' using errcode = '22023';
  end if;
  loop
    v_code := public.new_invite_code();
    exit when not exists (select 1 from public.event_team_partner_codes x where x.code = v_code);
  end loop;
  insert into public.event_team_partner_codes (team_id, code, made_by)
  values (p_team, v_code, public.current_adult())
  on conflict (team_id) do update
    set code = excluded.code, made_by = excluded.made_by,
        expires_at = now() + interval '7 days';
  perform public.write_audit('events.team_partner_code', 'team:' || p_team, null, null, null);
  return v_code;
end
$$;

/**
 * A teacher at another school adds one of their own learners to the team with its code. Their
 * class may enter the event, their school is verified and they have accepted the event's terms.
 */
create function public.join_team_partner(p_code text, p_class uuid, p_learner uuid) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  x public.event_team_partner_codes;
  c public.competitions;
  v_team_class uuid;
begin
  select * into x from public.event_team_partner_codes k
   where k.code = upper(btrim(coalesce(p_code, ''))) and k.expires_at > now();
  if x.team_id is null then raise exception 'no such partner code' using errcode = '22023'; end if;
  if not public.is_class_staff(p_class) then
    raise exception 'you don''t teach this class' using errcode = '42501';
  end if;
  select class_id into v_team_class from public.competition_teams where id = x.team_id;
  if v_team_class = p_class then
    raise exception 'this learner''s class made the team: add them there' using errcode = '22023';
  end if;
  c := public.team_partner_open(x.team_id);
  if not public.class_may_enter(c.id, p_class) then
    raise exception 'this class can''t enter this event' using errcode = '42501';
  end if;
  if not public.class_org_verified(p_class) or not public.class_org_verified(v_team_class) then
    raise exception 'both schools are verified first' using errcode = '42501';
  end if;
  if not public.event_terms_ok(c.id, auth.uid()) then
    raise exception 'accept the event''s terms and conditions first' using errcode = '22023';
  end if;
  if not exists (select 1 from public.class_learners l
                  where l.class_id = p_class and l.learner_id = p_learner) then
    raise exception 'the learner must be in your class' using errcode = '22023';
  end if;
  if (select count(*) from public.competition_team_members m where m.team_id = x.team_id)
       >= c.team_max then
    raise exception 'this team is full' using errcode = '22023';
  end if;
  begin
    insert into public.competition_team_members (team_id, competition_id, learner_id)
    values (x.team_id, c.id, p_learner);
  exception when unique_violation then
    raise exception 'a learner can be in only one team in an event' using errcode = '22023';
  end;
  insert into public.event_team_partners (team_id, competition_id, learner_id, class_id, added_by)
  values (x.team_id, c.id, p_learner, p_class, public.current_adult());
  delete from public.event_team_partner_codes where team_id = x.team_id;
  perform public.write_audit('events.team_partner_joined', 'team:' || x.team_id, null,
    jsonb_build_object('class', p_class), null);
  return x.team_id;
end
$$;

/**
 * Before joining, a teacher checks a partner code: the event and the team's name, so they can read
 * and accept the event's terms. Null for an unknown or old code, or a class that can't enter.
 */
create function public.team_partner_event(p_code text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('competition', c.id, 'event', c.name, 'team', t.name)
    from public.event_team_partner_codes k
    join public.competition_teams t on t.id = k.team_id
    join public.competitions c on c.id = t.competition_id
   where k.code = upper(btrim(coalesce(p_code, ''))) and k.expires_at > now()
     and public.current_adult() is not null
     and exists (select 1 from public.classes x
                  where public.is_class_staff(x.id) and x.id <> t.class_id
                    and public.class_may_enter(c.id, x.id))
$$;

/** Either teacher takes a partner learner off the team until it has entered. */
create function public.leave_team_partner(p_team uuid, p_learner uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  p public.event_team_partners;
begin
  select * into p from public.event_team_partners
   where team_id = p_team and learner_id = p_learner;
  if p.team_id is null then raise exception 'no such partner' using errcode = 'P0002'; end if;
  if not (public.is_class_staff(p.class_id)
          or public.is_class_staff((select class_id from public.competition_teams
                                     where id = p_team))) then
    raise exception 'you don''t teach either class' using errcode = '42501';
  end if;
  perform public.team_partner_open(p_team);
  delete from public.competition_team_members where team_id = p_team and learner_id = p_learner;
  delete from public.event_team_partners where team_id = p_team and learner_id = p_learner;
  perform public.write_audit('events.team_partner_left', 'team:' || p_team, null,
    jsonb_build_object('class', p.class_id), null);
end
$$;

/**
 * Teams the caller is on either side of: for the team's teacher, its code and partners; for a
 * partner's teacher, the team. Members show as nickname and grade only, with whether each is the
 * caller's own learner.
 */
create function public.my_team_partners() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'team', t.id, 'name', t.name, 'competition', c.id, 'event', c.name,
      'made_here', public.is_class_staff(t.class_id),
      'code', case when public.is_class_staff(t.class_id) then
                (select k.code from public.event_team_partner_codes k
                  where k.team_id = t.id and k.expires_at > now()) end,
      'full', (select count(*) from public.competition_team_members m where m.team_id = t.id)
              >= c.team_max,
      'entered', exists (select 1 from public.competition_entries e where e.team_id = t.id),
      'members', (select coalesce(jsonb_agg(jsonb_build_object(
                    'learner', l.id, 'nickname', l.nickname, 'grade', l.grade,
                    'partner', p.learner_id is not null,
                    'yours', case when p.learner_id is null then public.is_class_staff(t.class_id)
                                  else public.is_class_staff(p.class_id) end)
                    order by p.learner_id is not null, l.nickname), '[]')
                    from public.competition_team_members m
                    join public.learners l on l.id = m.learner_id
                    left join public.event_team_partners p
                      on p.team_id = m.team_id and p.learner_id = m.learner_id
                   where m.team_id = t.id))
      order by c.closes_at, t.name), '[]')
    from public.competition_teams t
    join public.competitions c on c.id = t.competition_id
   where c.status = 'open' and c.hidden_at is null
     and (exists (select 1 from public.event_team_partners p
                   where p.team_id = t.id and public.is_class_staff(p.class_id))
          or (public.is_class_staff(t.class_id)
              and (exists (select 1 from public.event_team_partners p where p.team_id = t.id)
                   or exists (select 1 from public.event_team_partner_codes k
                               where k.team_id = t.id and k.expires_at > now()))))
$$;

-- The team's teacher changing the team keeps its partner learners and counts them in its size.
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
  v_partners int := 0;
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
  if v_team is not null then
    select count(*) into v_partners from public.event_team_partners p where p.team_id = v_team;
  end if;
  -- Simulator formats: teams only when the size allows (one learner enters alone). Real-robot
  -- formats: every entrant is a team, of one learner or more, so judges can pick it.
  v_min := case when public.is_robot_format(c.format) then c.team_min
                else greatest(c.team_min, 2) end;
  if c.team_max < 2 and not public.is_robot_format(c.format) then
    raise exception 'this competition is for one learner at a time' using errcode = '22023';
  end if;
  if v_count + v_partners < v_min or v_count + v_partners > c.team_max then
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
    delete from public.competition_team_members m
     where m.team_id = v_team
       and not exists (select 1 from public.event_team_partners p
                        where p.team_id = v_team and p.learner_id = m.learner_id);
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

revoke all on function public.class_org_verified(uuid), public.team_partner_open(uuid)
  from public, anon, authenticated;
revoke all on function public.make_team_partner_code(uuid), public.join_team_partner(text, uuid, uuid),
  public.leave_team_partner(uuid, uuid), public.my_team_partners(),
  public.team_partner_event(text) from public, anon;
grant execute on function public.make_team_partner_code(uuid),
  public.join_team_partner(text, uuid, uuid), public.leave_team_partner(uuid, uuid),
  public.my_team_partners(), public.team_partner_event(text) to authenticated;
