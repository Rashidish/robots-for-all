-- Live session recording LS-REC1 (spec docs/specs/live-sessions.md §4b, FR-24 to FR-29, FR-32;
-- lawyer review §3.17; owner 2026-12-25): the database side. The media server's egress of the
-- coach's tracks, the buttons and notices, and the back-office pages come in LS-REC2 to LS-REC4.
--
--   * Everything is behind the `live_recording` legal switch (off until the lawyer signs off),
--     on top of the `live_sessions` legal switch and module the session already needs.
--   * Recording is allowed only where the back office says so (FR-25): a rule for the platform,
--     a kind of session (its audience), an organisation or one session; the most specific rule
--     wins; no rule means not allowed. A rule may say *always record*: recording then starts when
--     the coach is in the session and nobody in it can stop it. A rule may also say Robots For
--     All may reuse the recordings (the organisation's software contract, FR-28 use 3).
--   * The host, a co-host or the class's (or organisation's) staff start and stop it (FR-24).
--   * Only the coach is recorded (FR-26): `live_recording_sources` names the host's identity and
--     the phone cameras the host added, nothing else; learners and observers are never sources.
--   * Three users (FR-28): each recording gets a copy per use (safeguarding always; the
--     organisation when the session has one; Robots For All only when a rule allows reuse), each
--     with its own access rule; every opening is in the audit log.
--   * Retention per use (FR-29): set by the owner in the back office; defaults are the
--     suggestions in lawyer review §3.17 (safeguarding 90 days, organisation 12 months, Robots For
--     All as licensed), for the lawyer to confirm. A daily job deletes copies past their time;
--     a safeguarding copy is kept while a report on the session is open, and is never reused.
--
-- Threat notes:
--   * No learner is ever a source; the check is in the database and again in the Worker
--     (packages/live recordedTracks) so a wrong identity can't add a learner's microphone.
--   * Anyone in a session (and anyone who may join it) can ask whether it is being recorded, so
--     every screen can show the notice (FR-27); nobody else learns anything about it.
--   * A recording outlives its session's 12-month log (a recording keeps its own title,
--     organisation and coach); deleting the session never deletes a copy still in its time.
--   * Opening a copy needs the right person for its use and is audited with the reason.

insert into public.legal_switches (key, about, review_ref) values
  ('live_recording',
   'Live session recording: only the coach is recorded (cameras, screen, code, voice), never learners; a notice on every screen; copies for safeguarding, the organisation and Robots For All (live sessions spec §4b).',
   'Live session recording (lawyer review §3.17)');

alter table public.live_log drop constraint live_log_action_check;
alter table public.live_log add constraint live_log_action_check check (action in ('scheduled',
  'cancelled', 'joined', 'admitted', 'removed', 'left', 'locked', 'unlocked', 'cohost', 'ended',
  'settings', 'flagged', 'shown', 'hidden', 'mic_on', 'mic_off', 'muted_all', 'cohost_removed',
  'camera_added', 'camera_removed', 'reported', 'recording_on', 'recording_off'));

/** Where recording is allowed (FR-25). The most specific rule wins: session, organisation, kind, platform. */
create table public.live_recording_rules (
  id bigint generated always as identity primary key,
  scope text not null check (scope in ('platform', 'audience', 'organisation', 'session')),
  audience text check (audience is null or audience in ('class', 'organisation', 'public')),
  organisation_id uuid references public.organisations (id) on delete cascade,
  session_id uuid references public.live_sessions (id) on delete cascade,
  allow boolean not null,
  always boolean not null default false,
  /** Robots For All may reuse these recordings under the software contract (FR-28, FR-30). */
  reuse boolean not null default false,
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  check (allow or not (always or reuse)),
  check ((scope = 'audience') = (audience is not null)),
  check ((scope = 'organisation') = (organisation_id is not null)),
  check ((scope = 'session') = (session_id is not null))
);
create unique index live_recording_rules_one on public.live_recording_rules
  (scope, coalesce(audience, ''), coalesce(organisation_id::text, ''), coalesce(session_id::text, ''));

/** How long each use keeps a copy (FR-29); null: until the owner takes it down (as licensed). */
create table public.live_recording_retention (
  use text primary key check (use in ('safeguarding', 'organisation', 'platform')),
  days int check (days is null or days between 1 and 3650),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  check (use <> 'safeguarding' or days is not null)
);
insert into public.live_recording_retention (use, days) values
  ('safeguarding', 90), ('organisation', 365), ('platform', null);

create table public.live_recordings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid references public.live_sessions (id) on delete set null,
  /** Kept with the recording, which can outlive the session's log. */
  title text not null,
  organisation_id uuid references public.organisations (id) on delete set null,
  coach uuid references auth.users (id) on delete set null,
  always boolean not null default false,
  reuse boolean not null default false,
  started_at timestamptz not null default now(),
  started_by uuid references auth.users (id) on delete set null,
  stopped_at timestamptz,
  stopped_by uuid references auth.users (id) on delete set null,
  status text not null default 'recording'
    check (status in ('recording', 'processing', 'ready', 'failed'))
);
create unique index live_recordings_open on public.live_recordings (session_id)
  where stopped_at is null;

/** One copy per use (FR-28), each deleted when its time ends (FR-29). */
create table public.live_recording_copies (
  recording_id uuid not null references public.live_recordings (id) on delete cascade,
  use text not null check (use in ('safeguarding', 'organisation', 'platform')),
  delete_after timestamptz,
  deleted_at timestamptz,
  primary key (recording_id, use)
);

alter table public.live_recording_rules enable row level security;
alter table public.live_recording_retention enable row level security;
alter table public.live_recordings enable row level security;
alter table public.live_recording_copies enable row level security;
revoke all on public.live_recording_rules, public.live_recording_retention,
  public.live_recordings, public.live_recording_copies from public, anon, authenticated;

/** Who sets the rules and retention: the owner (super admins hold every role). */
create function public.live_recording_admin() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('owner')
$$;

/** The rule that applies to a session (FR-25): allowed, always, reuse. Off while the switch is. */
create function public.live_recording_policy(p_session uuid) returns table (allowed boolean,
  always boolean, reuse boolean)
language sql stable security definer
set search_path = ''
as $$
  select coalesce(r.allow, false) and public.legal_switch_on('live_recording'),
         coalesce(r.always, false) and public.legal_switch_on('live_recording'),
         coalesce(r.reuse, false)
    from public.live_sessions s
    left join lateral (
      select x.allow, x.always, x.reuse from public.live_recording_rules x
       where (x.scope = 'session' and x.session_id = s.id)
          or (x.scope = 'organisation' and x.organisation_id = public.live_org(s))
          or (x.scope = 'audience' and x.audience = s.audience)
          or x.scope = 'platform'
       order by case x.scope when 'session' then 0 when 'organisation' then 1
                             when 'audience' then 2 else 3 end
       limit 1) r on true
   where s.id = p_session
$$;

/** May the caller start or stop recording (FR-24): the host, a co-host, or the class's staff. */
create function public.live_may_record(s public.live_sessions) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.live_runs(s.id)
      or (s.class_id is not null and public.is_class_staff(s.class_id))
      or (s.audience = 'organisation' and public.is_org_staff(s.organisation_id))
$$;

/** Starts a recording (the policy was checked by the caller). */
create function public.live_recording_begin(s public.live_sessions, p_by uuid, p_always boolean,
  p_reuse boolean) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  insert into public.live_recordings (session_id, title, organisation_id, coach, always, reuse,
      started_by)
    values (s.id, s.title, public.live_org(s), s.host, p_always, p_reuse, p_by)
    on conflict (session_id) where stopped_at is null do nothing
    returning id into v_id;
  if v_id is not null then
    insert into public.live_log (session_id, actor, action, detail)
      values (s.id, (select y.identity from public.live_people y
                      where y.session_id = s.id and y.user_id = p_by),
              'recording_on', jsonb_build_object('always', p_always));
  end if;
  return v_id;
end
$$;

/** Stops a recording and makes its copies, each with its time (FR-28, FR-29). */
create function public.live_recording_end(p_session uuid, p_by uuid) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare r public.live_recordings;
begin
  update public.live_recordings set stopped_at = now(), stopped_by = p_by, status = 'processing'
   where session_id = p_session and stopped_at is null
   returning * into r;
  if r.id is null then return false; end if;
  insert into public.live_recording_copies (recording_id, use, delete_after)
    select r.id, t.use, case when t.days is null then null
                             else r.stopped_at + make_interval(days => t.days) end
      from public.live_recording_retention t
     where t.use = 'safeguarding'
        or (t.use = 'organisation' and r.organisation_id is not null)
        or (t.use = 'platform' and r.reuse);
  insert into public.live_log (session_id, actor, action)
    values (p_session, (select y.identity from public.live_people y
                         where y.session_id = p_session and y.user_id = p_by),
            'recording_off');
  return true;
end
$$;

/**
 * The record button (FR-24): on or off. Refused where recording isn't allowed, outside the
 * session's time, and (to stop) when the back office says always record (FR-25).
 */
create function public.live_record(p_session uuid, p_on boolean) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.live_sessions;
  p record;
begin
  select * into s from public.live_sessions where id = p_session;
  if s.id is null or not public.live_may_record(s) then
    raise exception 'Not your session' using errcode = '42501';
  end if;
  select * into p from public.live_recording_policy(p_session);
  if not coalesce(p.allowed, false) or not public.live_open(public.live_org(s)) then
    raise exception 'live sessions: recording isn''t allowed for this session' using errcode = '42501';
  end if;
  if p_on then
    if s.cancelled_at is not null or s.ended_at is not null
       or now() < s.starts_at - interval '15 minutes'
       or now() > s.starts_at + make_interval(mins => s.duration_minutes + 30) then
      raise exception 'live sessions: this session isn''t open' using errcode = '42501';
    end if;
    perform public.live_recording_begin(s, public.current_adult(), p.always, p.reuse);
  else
    if p.always then
      raise exception 'live sessions: this session is always recorded' using errcode = '42501';
    end if;
    perform public.live_recording_end(p_session, public.current_adult());
  end if;
  return p_on;
end
$$;

/** Always record (FR-25): starts when the coach is in the session. */
create function public.live_recording_on_join() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.live_sessions;
  p record;
begin
  if new.role = 'coach' and new.status = 'admitted' then
    select * into s from public.live_sessions where id = new.session_id;
    select * into p from public.live_recording_policy(new.session_id);
    if p.always and s.ended_at is null and s.cancelled_at is null then
      perform public.live_recording_begin(s, new.user_id, true, p.reuse);
    end if;
  end if;
  return new;
end
$$;
create trigger live_recording_on_join after insert or update of status, role
  on public.live_people for each row execute function public.live_recording_on_join();

/** A session that ends or is cancelled stops its recording. */
create function public.live_recording_on_end() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (new.ended_at is not null and old.ended_at is null)
     or (new.cancelled_at is not null and old.cancelled_at is null) then
    perform public.live_recording_end(new.id, public.current_adult());
  end if;
  return new;
end
$$;
create trigger live_recording_on_end after update of ended_at, cancelled_at
  on public.live_sessions for each row execute function public.live_recording_on_end();

/**
 * The notice (FR-27): for anyone in the session or who may join it. `recording` while it is
 * recorded; `may_record` so the pre-join screen can say it may be; `always` when it will be.
 * Nothing for anyone else.
 */
create function public.live_recording_notice(p_session uuid) returns table (recording boolean,
  may_record boolean, always boolean, may_control boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.live_sessions;
  p record;
begin
  select * into s from public.live_sessions where id = p_session;
  if s.id is null then return; end if;
  if not (public.live_my_status(p_session) is not null or public.live_may_record(s)
          or (public.current_learner() is not null
              and public.live_in_audience(s, public.current_learner()))
          or (public.current_adult() is not null and public.live_may_observe(s))) then
    return;
  end if;
  select * into p from public.live_recording_policy(p_session);
  return query select
    exists (select 1 from public.live_recordings r
             where r.session_id = p_session and r.stopped_at is null)
      and public.legal_switch_on('live_recording'),
    coalesce(p.allowed, false), coalesce(p.always, false),
    coalesce(p.allowed, false) and not coalesce(p.always, false) and public.live_may_record(s);
end
$$;

/**
 * What the egress records (FR-26), for the session service: the host's identity and the phone
 * cameras the host added. Never a learner, an observer or a co-host. Empty when not recording.
 */
create function public.live_recording_sources(p_session uuid) returns table (identity text,
  kind text)
language sql stable security definer
set search_path = ''
as $$
  select y.identity, 'coach' from public.live_people y
    join public.live_sessions s on s.id = y.session_id and s.host = y.user_id
   where y.session_id = p_session and y.role = 'coach' and y.status = 'admitted'
     and exists (select 1 from public.live_recordings r
                  where r.session_id = p_session and r.stopped_at is null)
     and public.legal_switch_on('live_recording')
  union all
  select c.identity, 'phone' from public.live_cams c
    join public.live_sessions s on s.id = c.session_id and s.host = c.made_by
   where c.session_id = p_session and c.identity is not null and c.removed_at is null
     and exists (select 1 from public.live_recordings r
                  where r.session_id = p_session and r.stopped_at is null)
     and public.legal_switch_on('live_recording')
$$;

/** May the caller open a copy for this use (FR-28). */
create function public.live_recording_may_open(r public.live_recordings, p_use text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case p_use
    when 'safeguarding' then public.live_is_safeguarding()
    when 'organisation' then r.organisation_id is not null
      and (public.is_org_staff(r.organisation_id) or r.coach = public.current_adult())
    when 'platform' then public.has_role('owner') or public.has_role('content_editor')
    else false end
$$;

/** The recordings the caller may open for a use, newest first. */
create function public.live_recordings_list(p_use text) returns table (id uuid, title text,
  organisation_id uuid, started_at timestamptz, stopped_at timestamptz, status text,
  always boolean, delete_after timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select r.id, r.title, r.organisation_id, r.started_at, r.stopped_at, r.status, r.always,
         c.delete_after
    from public.live_recordings r
    join public.live_recording_copies c on c.recording_id = r.id and c.use = p_use
   where c.deleted_at is null and public.legal_switch_on('live_recording')
     and public.live_recording_may_open(r, p_use)
   order by r.started_at desc
   limit 200
$$;

/**
 * Opens a copy (FR-28): the right person for its use, with a reason for safeguarding; written to
 * the audit log every time. The replay link comes with the media (LS-REC2).
 */
create function public.live_recording_open(p_recording uuid, p_use text, p_why text)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.live_recordings;
  c public.live_recording_copies;
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
begin
  if not public.legal_switch_on('live_recording') then
    raise exception 'live sessions: recording is off' using errcode = '42501';
  end if;
  select * into r from public.live_recordings where id = p_recording;
  select * into c from public.live_recording_copies
   where recording_id = p_recording and use = p_use and deleted_at is null;
  if r.id is null or c.recording_id is null or not public.live_recording_may_open(r, p_use) then
    raise exception 'live sessions: no such recording for you' using errcode = '42501';
  end if;
  if p_use = 'safeguarding' and (v_why is null or char_length(v_why) not between 3 and 500) then
    raise exception 'live sessions: say why, in 3 to 500 characters' using errcode = '22023';
  end if;
  perform public.write_audit('live.recording_opened', 'live_recording:' || r.id, null,
    jsonb_build_object('use', p_use, 'why', left(v_why, 500)), null);
  return jsonb_build_object('id', r.id, 'title', r.title, 'use', p_use, 'status', r.status,
    'started_at', r.started_at, 'stopped_at', r.stopped_at, 'delete_after', c.delete_after);
end
$$;

/** The back office sets a rule (FR-25): owner only, audited. */
create function public.live_recording_rule_set(p_scope text, p_audience text, p_org uuid,
  p_session uuid, p_allow boolean, p_always boolean, p_reuse boolean) returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare v_id bigint;
begin
  if not public.live_recording_admin() then
    raise exception 'only the owner' using errcode = '42501';
  end if;
  delete from public.live_recording_rules x
   where x.scope = p_scope and x.audience is not distinct from p_audience
     and x.organisation_id is not distinct from p_org and x.session_id is not distinct from p_session;
  insert into public.live_recording_rules (scope, audience, organisation_id, session_id, allow,
      always, reuse, set_by)
    values (p_scope, p_audience, p_org, p_session, p_allow, coalesce(p_always, false),
            coalesce(p_reuse, false), auth.uid())
    returning id into v_id;
  perform public.write_audit('live.recording_rule', 'live_recording_rule:' || v_id, null,
    jsonb_build_object('scope', p_scope, 'audience', p_audience, 'organisation', p_org,
      'session', p_session, 'allow', p_allow, 'always', p_always, 'reuse', p_reuse), null);
  return v_id;
end
$$;

/** Removes a rule (the next one down applies). */
create function public.live_recording_rule_clear(p_id bigint) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_recording_admin() then
    raise exception 'only the owner' using errcode = '42501';
  end if;
  delete from public.live_recording_rules where id = p_id;
  if not found then raise exception 'live sessions: no such rule' using errcode = 'P0002'; end if;
  perform public.write_audit('live.recording_rule_cleared', 'live_recording_rule:' || p_id,
    null, null, null);
end
$$;

/** The rules and retention, for the back office. */
create function public.live_recording_settings() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_recording_admin() then
    raise exception 'only the owner' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'switch_on', public.legal_switch_on('live_recording'),
    'rules', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'scope', x.scope,
        'audience', x.audience, 'organisation_id', x.organisation_id, 'session_id', x.session_id,
        'allow', x.allow, 'always', x.always, 'reuse', x.reuse, 'set_at', x.set_at)
        order by x.scope, x.set_at) from public.live_recording_rules x), '[]'),
    'retention', (select jsonb_object_agg(t.use, t.days) from public.live_recording_retention t));
end
$$;

/** The owner sets how long a use keeps its copies (FR-29); copies already made keep their time. */
create function public.live_recording_retention_set(p_use text, p_days int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_recording_admin() then
    raise exception 'only the owner' using errcode = '42501';
  end if;
  if p_use = 'safeguarding' and p_days is null then
    raise exception 'live sessions: safeguarding copies need a time' using errcode = '22023';
  end if;
  update public.live_recording_retention set days = p_days, updated_at = now(),
         updated_by = auth.uid()
   where use = p_use;
  if not found then raise exception 'live sessions: no such use' using errcode = '22023'; end if;
  perform public.write_audit('live.recording_retention', 'live_recording_use:' || p_use, null,
    jsonb_build_object('days', p_days), null);
end
$$;

/**
 * The daily job (FR-29): copies past their time are deleted (a safeguarding copy is kept while a
 * report on its session is open); a recording with no copy left goes. Returns copies deleted.
 */
create function public.live_recordings_purge() returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  update public.live_recording_copies c set deleted_at = now()
    from public.live_recordings r
   where r.id = c.recording_id and c.deleted_at is null
     and c.delete_after is not null and c.delete_after < now()
     and not (c.use = 'safeguarding' and exists (select 1 from public.live_reports x
               where x.session_id = r.session_id and x.status = 'open'));
  get diagnostics n = row_count;
  delete from public.live_recordings r
   where r.stopped_at is not null
     and not exists (select 1 from public.live_recording_copies c
                      where c.recording_id = r.id and c.deleted_at is null);
  return n;
end
$$;

revoke all on function public.live_recording_admin(), public.live_recording_policy(uuid),
  public.live_may_record(public.live_sessions),
  public.live_recording_begin(public.live_sessions, uuid, boolean, boolean),
  public.live_recording_end(uuid, uuid), public.live_record(uuid, boolean),
  public.live_recording_on_join(), public.live_recording_on_end(),
  public.live_recording_notice(uuid), public.live_recording_sources(uuid),
  public.live_recording_may_open(public.live_recordings, text), public.live_recordings_list(text),
  public.live_recording_open(uuid, text, text),
  public.live_recording_rule_set(text, text, uuid, uuid, boolean, boolean, boolean),
  public.live_recording_rule_clear(bigint), public.live_recording_settings(),
  public.live_recording_retention_set(text, int), public.live_recordings_purge()
  from public, anon, authenticated;
grant execute on function public.live_record(uuid, boolean), public.live_recording_notice(uuid),
  public.live_recordings_list(text), public.live_recording_open(uuid, text, text),
  public.live_recording_rule_set(text, text, uuid, uuid, boolean, boolean, boolean),
  public.live_recording_rule_clear(bigint), public.live_recording_settings(),
  public.live_recording_retention_set(text, int)
  to authenticated;
grant execute on function public.live_recording_sources(uuid), public.live_recordings_purge()
  to service_role;
