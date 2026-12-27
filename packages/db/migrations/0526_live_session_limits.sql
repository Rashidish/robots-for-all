-- Modules MOD-g4ay, MOD-g4az, MOD-g4ba (docs/specs/modules.md §5.8, Live help sessions): people
-- per session, sessions at once and session length. A host scheduling a live help session could
-- book up to the platform's live_settings.max_learners (50, set nowhere else), any number of
-- sessions at the same time, and 15 to 180 minutes. They are now limits in the register, set from
-- Modules → Limits for the platform, a kind of organisation or one organisation (the class's
-- school or club, or the organisation the session is for; public sessions, which have none, read
-- the platform's value):
--   * live_sessions.people_per_session, 1 to 200, default 50 (today's value), replacing
--     live_settings.max_learners, which nothing reads any more (the column stays).
--   * live_sessions.sessions_at_once, 1 to 1 000, default 1 000: the organisation's sessions that
--     overlap the new one's time and are neither cancelled nor ended. Public sessions belong to
--     no organisation and aren't counted; the live server's own capacity (RS-6) still covers all.
--   * live_sessions.session_minutes, 15 to 180, default 180 (today's ceiling).
--   * Past a value, scheduling is refused in plain words (MOD-26), never squeezed in: a host who
--     asks for more learners than allowed is told so, where before the number was quietly cut.
--   * Sessions already scheduled keep their size and length, so nobody booked loses a place.
--   * Nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('live_sessions.people_per_session', 'live_sessions', null, 'size', 'people', 'organisation',
     null, 'max', 50, 1, 200, false, array['platform', 'kind', 'organisation'],
     'live_schedule, was live_settings.max_learners (0236)'),
    ('live_sessions.sessions_at_once', 'live_sessions', null, 'at_once', 'count', 'organisation',
     null, 'max', 1000, 1, 1000, false, array['platform', 'kind', 'organisation'],
     'live_schedule (0417)'),
    ('live_sessions.session_minutes', 'live_sessions', null, 'size', 'minutes', 'organisation',
     null, 'max', 180, 15, 180, false, array['platform', 'kind', 'organisation'],
     'live_sessions.duration_minutes (0236)');

/** The most learners one session may take here (MOD-g4ay). */
create function public.live_people_limit(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(200, greatest(1,
    public.module_limit_value('live_sessions.people_per_session', p_org)))::int
$$;

/** The most sessions this organisation may run at the same time (MOD-g4az). */
create function public.live_at_once_limit(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(1000, greatest(1,
    public.module_limit_value('live_sessions.sessions_at_once', p_org)))::int
$$;

/** The longest a session may be here, in minutes (MOD-g4ba). */
create function public.live_minutes_limit(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(180, greatest(15,
    public.module_limit_value('live_sessions.session_minutes', p_org)))::int
$$;

revoke all on function public.live_people_limit(uuid), public.live_at_once_limit(uuid),
  public.live_minutes_limit(uuid) from public, anon;
grant execute on function public.live_people_limit(uuid), public.live_at_once_limit(uuid),
  public.live_minutes_limit(uuid) to authenticated;

/**
 * A host schedules a session (FR-1), refused when the live server would be full (RS-6) or past
 * the organisation's limits (MOD-g4ay, MOD-g4az, MOD-g4ba).
 */
create or replace function public.live_schedule(p_title text, p_lessons text[], p_grade int,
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
  v_max int;
  v_most int;
  v_quota numeric;
  v_open int;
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
  -- Session length (MOD-g4ba): the value in use for the session's organisation.
  v_most := public.live_minutes_limit(v_org);
  if p_duration > v_most then
    raise exception 'live sessions: sessions here are at most % minutes', v_most
      using errcode = '22023';
  end if;
  -- People per session (MOD-g4ay): refused in plain words, never quietly cut.
  v_most := public.live_people_limit(v_org);
  if p_max > v_most then
    raise exception 'live sessions: at most % learners in one session here', v_most
      using errcode = '22023';
  end if;
  v_max := coalesce(p_max, v_most);
  -- RS-6: never more learners booked at once than the live server was tested to carry. One
  -- booking checked at a time, so two hosts can't both take the last places (nor the last
  -- session at once below).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('live_schedule'));
  v_quota := (select m.quota from public.telemetry_metrics m where m.id = 'services.live_learners');
  if v_quota is not null and public.live_booked(p_starts_at,
       p_starts_at + make_interval(mins => p_duration)) + v_max > v_quota then
    raise exception 'live sessions: the live server is full at that time';
  end if;
  -- Sessions at once (MOD-g4az): the organisation's sessions overlapping this one's time.
  if v_org is not null then
    v_most := public.live_at_once_limit(v_org);
    select count(*) into v_open
      from public.live_sessions s
      left join public.classes c on c.id = s.class_id
     where coalesce(s.organisation_id, c.organisation_id) = v_org
       and s.cancelled_at is null and s.ended_at is null
       and s.starts_at < p_starts_at + make_interval(mins => p_duration)
       and s.starts_at + make_interval(mins => s.duration_minutes) > p_starts_at;
    if v_open >= v_most then
      raise exception 'live sessions: your school or club already has % sessions at that time, the most it may run at once', v_open
        using errcode = '22023';
    end if;
  end if;
  insert into public.live_sessions (host, title, lesson_ids, grade, starts_at, duration_minutes,
      max_learners, audience, class_id, organisation_id, view_choice, adaptive)
    values (v_user, btrim(p_title), coalesce(p_lessons, '{}'), p_grade, p_starts_at, p_duration,
      v_max, p_audience,
      case when p_audience = 'class' then p_class end,
      case when p_audience = 'organisation' then p_org end,
      coalesce(p_view_choice, true) and v_set.view_choice,
      coalesce(p_adaptive, true) and v_set.adaptive)
    returning id into v_id;
  insert into public.live_log (session_id, actor, action) values (v_id, null, 'scheduled');
  return v_id;
end
$$;
