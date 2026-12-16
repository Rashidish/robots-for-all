-- Live help sessions, the session service's database (live sessions spec §10.2, LS-2a; FR-1,
-- FR-3, FR-13 to FR-15, FR-18, FR-21; §8). The media server (ADR-0022) only carries the video;
-- who may join, as what, the waiting room, attendance and the log live here.
--   * Behind the `live_sessions` legal switch (which checks apply to volunteers working with
--     children: lawyer review §3.2) and the `live_sessions` module. The server checks both.
--   * Hosts: a teacher or coach of the class (or staff of the school or club) for its own
--     learners, or a verified volunteer coach (live_coaches, verified in the back office, LS-7).
--     A public session needs a verified coach.
--   * Learners join only if enrolled in the audience (or, for a public session, signed in with
--     a parent's consent on record); they wait until the host admits them (waiting room on by
--     default). Observers: a parent of an enrolled learner, or a teacher of the class (FR-21),
--     never in the waiting room, never publishing.
--   * Everyone in a session gets a random identity; the media server never sees a name other than
--     a nickname (learners) or the adult's display name.
--   * The log holds attendance and moderation actions (Q&A comes with LS-3), kept 12 months
--     after the session ends (§8), longer only while a report is open (LS-7).

insert into public.legal_switches (key, about, review_ref) values
  ('live_sessions',
   'Live help sessions: verified coaches teach enrolled learners by video (coach camera only, learners never on camera), with a waiting room, observers and kept logs (live sessions spec §8).',
   'Live help sessions with volunteer coaches (lawyer review §3.2)');
-- The module waits for the legal switch too (migration 0178: the legal switch comes first).
update public.modules set legal_key = 'live_sessions' where id = 'live_sessions';

/** Platform defaults for the two streaming toggles (§4a) and the size of a session. */
create table public.live_settings (
  id boolean primary key default true check (id),
  view_choice boolean not null default true,
  adaptive boolean not null default true,
  max_learners int not null default 50 check (max_learners between 1 and 200),
  updated_at timestamptz not null default now()
);
insert into public.live_settings default values;

/** Volunteer coaches cleared to host (LS-7 fills in the checks; §8). */
create table public.live_coaches (
  user_id uuid primary key references auth.users (id) on delete cascade,
  verified_at timestamptz,
  verified_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  note text check (note is null or char_length(note) <= 500)
);

create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  host uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 120),
  lesson_ids text[] not null default '{}' check (cardinality(lesson_ids) <= 5),
  grade int check (grade is null or grade between 0 and 12),
  starts_at timestamptz not null,
  duration_minutes int not null check (duration_minutes between 15 and 180),
  max_learners int not null check (max_learners between 1 and 200),
  audience text not null check (audience in ('class', 'organisation', 'public')),
  class_id uuid references public.classes (id) on delete cascade,
  organisation_id uuid references public.organisations (id) on delete cascade,
  view_choice boolean not null,
  adaptive boolean not null,
  waiting_room boolean not null default true,
  locked boolean not null default false,
  /** The media server's room name: random, never the title. */
  room text not null unique default replace(gen_random_uuid()::text, '-', ''),
  cancelled_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  check ((audience = 'class') = (class_id is not null)),
  check (audience <> 'organisation' or organisation_id is not null)
);
create index live_sessions_starts on public.live_sessions (starts_at);

/** Who is in a session: a random identity each, their role and where they are. Attendance. */
create table public.live_people (
  session_id uuid not null references public.live_sessions (id) on delete cascade,
  identity text not null default substr(replace(gen_random_uuid()::text, '-', ''), 1, 18),
  learner_id uuid references public.learners (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  role text not null check (role in ('coach', 'cohost', 'learner', 'observer')),
  status text not null check (status in ('waiting', 'admitted', 'removed', 'left')),
  joined_at timestamptz not null default now(),
  admitted_at timestamptz,
  left_at timestamptz,
  primary key (session_id, identity),
  check ((learner_id is null) <> (user_id is null)),
  check ((role = 'learner') = (learner_id is not null))
);
create unique index live_people_learner on public.live_people (session_id, learner_id)
  where learner_id is not null;
create unique index live_people_adult on public.live_people (session_id, user_id)
  where user_id is not null;

/** Co-hosts the host invited (FR-13): a verified adult who may admit, mute and remove. */
create table public.live_cohosts (
  session_id uuid not null references public.live_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (session_id, user_id)
);

/** Attendance and moderation actions (FR-15). Identities, never names. */
create table public.live_log (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.live_sessions (id) on delete cascade,
  at timestamptz not null default now(),
  actor text,
  action text not null check (action in ('scheduled', 'cancelled', 'joined', 'admitted',
    'removed', 'left', 'locked', 'unlocked', 'cohost', 'ended', 'settings')),
  target text,
  detail jsonb
);
create index live_log_session on public.live_log (session_id, at);

alter table public.live_settings enable row level security;
alter table public.live_coaches enable row level security;
alter table public.live_sessions enable row level security;
alter table public.live_people enable row level security;
alter table public.live_cohosts enable row level security;
alter table public.live_log enable row level security;
revoke all on public.live_settings, public.live_coaches, public.live_sessions,
  public.live_people, public.live_cohosts, public.live_log from public, anon, authenticated;

/** A volunteer coach cleared to host and not revoked. */
create function public.live_verified_coach(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.live_coaches c
    where c.user_id = p_user and c.verified_at is not null and c.revoked_at is null)
$$;

/** The organisation a session belongs to (its class's, or its own); null for public. */
create function public.live_org(s public.live_sessions) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select c.organisation_id from public.classes c where c.id = s.class_id),
                  s.organisation_id)
$$;

/** Are live sessions open here: the module for this organisation (its legal switch first). */
create function public.live_open(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_on('live_sessions', p_org)
$$;

/** May this adult host for this audience. */
create function public.live_may_host(p_audience text, p_class uuid, p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case p_audience
    when 'class' then public.is_class_staff(p_class)
      or public.live_verified_coach(public.current_adult())
    when 'organisation' then public.is_org_staff(p_org)
      or public.live_verified_coach(public.current_adult())
    else public.live_verified_coach(public.current_adult())
  end
$$;

/** Is the caller the host or a co-host of the session. */
create function public.live_runs(p_session uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.live_sessions s
                  where s.id = p_session and s.host = public.current_adult())
      or exists (select 1 from public.live_cohosts c
                  where c.session_id = p_session and c.user_id = public.current_adult())
$$;

/** Is a learner in a session's audience. */
create function public.live_in_audience(s public.live_sessions, p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case s.audience
    when 'class' then exists (select 1 from public.class_learners cl
      where cl.class_id = s.class_id and cl.learner_id = p_learner)
    when 'organisation' then exists (select 1 from public.class_learners cl
      join public.classes c on c.id = cl.class_id
      where c.organisation_id = s.organisation_id and cl.learner_id = p_learner)
    else public.has_consent(p_learner, 'record')
  end
$$;

/** May this adult observe (FR-21): a parent of a learner in the audience, or class staff. */
create function public.live_may_observe(s public.live_sessions) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (s.class_id is not null and public.is_class_staff(s.class_id))
      or (s.audience = 'organisation' and public.is_org_staff(s.organisation_id))
      or exists (select 1 from public.learner_guardians g
                  where g.user_id = public.current_adult()
                    and public.live_in_audience(s, g.learner_id))
$$;

/**
 * A host schedules a session (FR-1). The streaming toggles can only be turned off or kept as
 * the platform allows (§4a); the size is capped by the platform's maximum.
 */
create function public.live_schedule(p_title text, p_lessons text[], p_grade int,
  p_starts_at timestamptz, p_duration int, p_max int, p_audience text, p_class uuid,
  p_org uuid, p_view_choice boolean, p_adaptive boolean) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_set public.live_settings;
  v_org uuid;
  v_id uuid;
begin
  select * into v_set from public.live_settings;
  v_org := case when p_audience = 'class'
                then (select c.organisation_id from public.classes c where c.id = p_class)
                when p_audience = 'organisation' then p_org end;
  if not public.live_open(v_org) then
    raise exception 'live sessions: not on' using errcode = '42501';
  end if;
  if not public.live_may_host(p_audience, p_class, p_org) then
    raise exception 'live sessions: you can''t host for these learners' using errcode = '42501';
  end if;
  if p_starts_at < now() - interval '5 minutes' then
    raise exception 'live sessions: the start is in the past';
  end if;
  insert into public.live_sessions (host, title, lesson_ids, grade, starts_at, duration_minutes,
      max_learners, audience, class_id, organisation_id, view_choice, adaptive)
    values (v_user, btrim(p_title), coalesce(p_lessons, '{}'), p_grade, p_starts_at, p_duration,
      least(coalesce(p_max, v_set.max_learners), v_set.max_learners), p_audience,
      case when p_audience = 'class' then p_class end,
      case when p_audience = 'organisation' then p_org end,
      coalesce(p_view_choice, true) and v_set.view_choice,
      coalesce(p_adaptive, true) and v_set.adaptive)
    returning id into v_id;
  insert into public.live_log (session_id, actor, action) values (v_id, null, 'scheduled');
  return v_id;
end
$$;

/** The host cancels a session that hasn't ended. */
create function public.live_cancel(p_session uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.live_sessions set cancelled_at = now()
   where id = p_session and host = public.current_adult() and ended_at is null
     and cancelled_at is null;
  if not found then raise exception 'Not your session' using errcode = '42501'; end if;
  insert into public.live_log (session_id, action) values (p_session, 'cancelled');
end
$$;

/**
 * The session service asks, as the person, to join (FR-3, FR-21). Returns their identity, role,
 * status, the room and the name others see. Learners wait unless the waiting room is off;
 * a removed learner can't come back; a locked session takes no new learners.
 */
create function public.live_join(p_session uuid) returns table (identity text, role text,
  status text, room text, name text, view_choice boolean, adaptive boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.live_sessions;
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  p public.live_people;
  v_role text;
  v_name text;
begin
  select * into s from public.live_sessions where id = p_session;
  if s.id is null or s.cancelled_at is not null or s.ended_at is not null
     or now() < s.starts_at - interval '15 minutes'
     or now() > s.starts_at + make_interval(mins => s.duration_minutes + 30) then
    raise exception 'live sessions: this session isn''t open' using errcode = '42501';
  end if;
  if not public.live_open(public.live_org(s)) then
    raise exception 'live sessions: not on' using errcode = '42501';
  end if;
  if v_learner is not null then
    if not public.live_in_audience(s, v_learner) then
      raise exception 'live sessions: this session isn''t for you' using errcode = '42501';
    end if;
    select * into p from public.live_people x where x.session_id = s.id and x.learner_id = v_learner;
    if p.identity is null then
      if s.locked then raise exception 'live sessions: the session is locked'; end if;
      if (select count(*) from public.live_people x where x.session_id = s.id
            and x.role = 'learner' and x.status in ('waiting', 'admitted')) >= s.max_learners then
        raise exception 'live sessions: the session is full';
      end if;
      insert into public.live_people (session_id, learner_id, role, status, admitted_at)
        values (s.id, v_learner, 'learner',
                case when s.waiting_room then 'waiting' else 'admitted' end,
                case when s.waiting_room then null else now() end)
        returning * into p;
      insert into public.live_log (session_id, actor, action) values (s.id, p.identity, 'joined');
    elsif p.status = 'removed' then
      raise exception 'live sessions: you were removed from this session' using errcode = '42501';
    elsif p.status = 'left' then
      update public.live_people x set status = case when s.waiting_room then 'waiting'
          else 'admitted' end, left_at = null
       where x.session_id = s.id and x.identity = p.identity returning * into p;
      insert into public.live_log (session_id, actor, action) values (s.id, p.identity, 'joined');
    end if;
    v_name := (select l.nickname from public.learners l where l.id = v_learner);
  elsif v_adult is not null then
    v_role := case when s.host = v_adult then 'coach'
                   when exists (select 1 from public.live_cohosts c
                                 where c.session_id = s.id and c.user_id = v_adult) then 'cohost'
                   when public.live_may_observe(s) then 'observer' end;
    if v_role is null then
      raise exception 'live sessions: this session isn''t for you' using errcode = '42501';
    end if;
    insert into public.live_people (session_id, user_id, role, status, admitted_at)
      values (s.id, v_adult, v_role, 'admitted', now())
      on conflict (session_id, user_id) where user_id is not null
      do update set status = 'admitted', role = excluded.role, left_at = null
      returning * into p;
    insert into public.live_log (session_id, actor, action) values (s.id, p.identity, 'joined');
    v_name := (select a.display_name from public.adults a where a.user_id = v_adult);
  else
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  return query select p.identity, p.role, p.status, s.room, v_name, s.view_choice, s.adaptive;
end
$$;

/** The host or a co-host admits people from the waiting room (all when none are named). */
create function public.live_admit(p_session uuid, p_identities text[]) returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  with a as (
    update public.live_people x set status = 'admitted', admitted_at = now()
     where x.session_id = p_session and x.status = 'waiting'
       and (p_identities is null or x.identity = any (p_identities))
    returning x.identity)
  insert into public.live_log (session_id, actor, action, target)
    select p_session, (select y.identity from public.live_people y
                        where y.session_id = p_session and y.user_id = public.current_adult()),
           'admitted', a.identity from a;
  get diagnostics n = row_count;
  return n;
end
$$;

/**
 * The host or a co-host removes someone (FR-14); a removed learner can't rejoin. Returns the
 * room, so the session service can take them off the media server too.
 */
create function public.live_remove(p_session uuid, p_identity text) returns text
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  update public.live_people x set status = 'removed', left_at = now()
   where x.session_id = p_session and x.identity = p_identity and x.role in ('learner', 'observer');
  if not found then raise exception 'Not in this session'; end if;
  insert into public.live_log (session_id, actor, action, target)
    values (p_session, (select y.identity from public.live_people y
                         where y.session_id = p_session and y.user_id = public.current_adult()),
            'removed', p_identity);
  return (select s.room from public.live_sessions s where s.id = p_session);
end
$$;

/**
 * Lock or unlock (no new learners), turn the waiting room on or off, invite a co-host, end.
 * Returns the room, so the session service can close it on the media server at the end.
 */
create function public.live_control(p_session uuid, p_action text, p_user uuid default null)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare v_me text;
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  select y.identity into v_me from public.live_people y
   where y.session_id = p_session and y.user_id = public.current_adult();
  case p_action
    when 'lock' then update public.live_sessions set locked = true where id = p_session;
    when 'unlock' then update public.live_sessions set locked = false where id = p_session;
    when 'waiting_on' then update public.live_sessions set waiting_room = true where id = p_session;
    when 'waiting_off' then update public.live_sessions set waiting_room = false where id = p_session;
    when 'end' then
      update public.live_sessions set ended_at = now() where id = p_session and ended_at is null;
      update public.live_people x set status = 'left', left_at = now()
       where x.session_id = p_session and x.status in ('waiting', 'admitted');
    when 'cohost' then
      -- Only the host invites; a co-host is a verified adult: class staff or a verified coach.
      if not exists (select 1 from public.live_sessions s
                      where s.id = p_session and s.host = public.current_adult()) then
        raise exception 'Only the host invites a co-host' using errcode = '42501';
      end if;
      if not (public.live_verified_coach(p_user) or exists (
          select 1 from public.live_sessions s
            join public.class_staff cs on cs.class_id = s.class_id
           where s.id = p_session and cs.user_id = p_user)
        or exists (select 1 from public.live_sessions s
            join public.organisation_staff os on os.organisation_id = public.live_org(s)
           where s.id = p_session and os.user_id = p_user)) then
        raise exception 'A co-host must be a verified coach or staff of the class';
      end if;
      insert into public.live_cohosts values (p_session, p_user) on conflict do nothing;
    else raise exception 'Unknown action';
  end case;
  insert into public.live_log (session_id, actor, action)
    values (p_session, v_me, case p_action when 'lock' then 'locked' when 'unlock' then 'unlocked'
      when 'end' then 'ended' when 'cohost' then 'cohost' else 'settings' end);
  return (select s.room from public.live_sessions s where s.id = p_session);
end
$$;

/** A person leaves (their own row). */
create function public.live_leave(p_session uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_id text;
begin
  update public.live_people x set status = 'left', left_at = now()
   where x.session_id = p_session and x.status in ('waiting', 'admitted')
     and (x.learner_id = public.current_learner() or x.user_id = public.current_adult())
  returning x.identity into v_id;
  if v_id is not null then
    insert into public.live_log (session_id, actor, action) values (p_session, v_id, 'left');
  end if;
end
$$;

/** Where the caller is in a session now (the learner's page polls this while waiting). */
create function public.live_my_status(p_session uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select x.status from public.live_people x
   where x.session_id = p_session
     and (x.learner_id = public.current_learner() or x.user_id = public.current_adult())
$$;

/**
 * The host's and co-hosts' list of people (FR-23): nicknames for learners, display names for
 * adults; names never (the certificate service is never asked from here).
 */
create function public.live_people_in(p_session uuid) returns table (identity text, role text,
  status text, name text, joined_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  return query select x.identity, x.role, x.status,
      coalesce(l.nickname, a.display_name), x.joined_at
    from public.live_people x
    left join public.learners l on l.id = x.learner_id
    left join public.adults a on a.user_id = x.user_id
   where x.session_id = p_session order by x.joined_at;
end
$$;

/** My sessions (/live/): upcoming and running, for a learner, a host, a co-host or an observer. */
create function public.live_my_sessions() returns table (id uuid, title text,
  lesson_ids text[], starts_at timestamptz, duration_minutes int, my_role text)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.title, s.lesson_ids, s.starts_at, s.duration_minutes,
         case when s.host = public.current_adult() then 'coach'
              when exists (select 1 from public.live_cohosts c where c.session_id = s.id
                             and c.user_id = public.current_adult()) then 'cohost'
              when public.current_learner() is not null then 'learner'
              else 'observer' end
    from public.live_sessions s
   where s.cancelled_at is null and s.ended_at is null
     and s.starts_at + make_interval(mins => s.duration_minutes + 30) > now()
     and public.live_open(public.live_org(s))
     and (s.host = public.current_adult()
          or exists (select 1 from public.live_cohosts c where c.session_id = s.id
                       and c.user_id = public.current_adult())
          or (public.current_learner() is not null
              and public.live_in_audience(s, public.current_learner()))
          or (public.current_adult() is not null and public.live_may_observe(s)))
   order by s.starts_at
   limit 50
$$;

/** Keeps the log 12 months after a session ends (§8); run daily by the back office job. */
create function public.live_purge() returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  delete from public.live_sessions s
   where coalesce(s.ended_at, s.cancelled_at,
                  s.starts_at + make_interval(mins => s.duration_minutes)) < now() - interval '12 months';
  get diagnostics n = row_count;
  return n;
end
$$;

revoke all on function public.live_verified_coach(uuid), public.live_org(public.live_sessions),
  public.live_open(uuid), public.live_may_host(text, uuid, uuid), public.live_runs(uuid),
  public.live_in_audience(public.live_sessions, uuid), public.live_may_observe(public.live_sessions),
  public.live_schedule(text, text[], int, timestamptz, int, int, text, uuid, uuid, boolean, boolean),
  public.live_cancel(uuid), public.live_join(uuid), public.live_admit(uuid, text[]),
  public.live_remove(uuid, text), public.live_control(uuid, text, uuid), public.live_leave(uuid),
  public.live_my_status(uuid), public.live_people_in(uuid), public.live_my_sessions(),
  public.live_purge()
  from public, anon, authenticated;
grant execute on function
  public.live_schedule(text, text[], int, timestamptz, int, int, text, uuid, uuid, boolean, boolean),
  public.live_cancel(uuid), public.live_join(uuid), public.live_admit(uuid, text[]),
  public.live_remove(uuid, text), public.live_control(uuid, text, uuid), public.live_leave(uuid),
  public.live_my_status(uuid), public.live_people_in(uuid), public.live_my_sessions()
  to authenticated;
grant execute on function public.live_purge() to service_role;
