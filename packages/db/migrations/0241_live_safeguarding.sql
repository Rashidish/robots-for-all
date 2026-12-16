-- Live help sessions LS-7a (spec docs/specs/live-sessions.md §8, FR-14, FR-15, §10.7): coach
-- verification, reports, opening a session's log on request, and keeping logs while a report is
-- open.
--
--   * An adult applies to coach and agrees to the code of conduct. A coach verifier records each
--     check from the list (identity, police clearance, the two registers, training) with the date
--     it was done, then verifies. Only dates are kept: never a document, an ID number or a
--     certificate number. The list and how long each check lasts are the owner's to change once
--     the lawyer confirms them (§8); a check that runs out makes the coach unverified again.
--   * Any participant reports a problem (FR-14). Reports go to support and moderators, who
--     close them with an outcome. A session with an open report is never purged.
--   * The log is opened only on request (§8): by support or the data protection officer, with a
--     reason, and every opening is written to the audit log.
--
-- Threat notes:
--   * Verifiers can't verify themselves; every check, verification and revocation is audited.
--   * Revoking a coach cancels the public sessions they were going to host.
--   * A report carries the reporter's session identity only; who that is appears only when the
--     log is opened, on request.

alter table public.live_log drop constraint live_log_action_check;
alter table public.live_log add constraint live_log_action_check check (action in ('scheduled',
  'cancelled', 'joined', 'admitted', 'removed', 'left', 'locked', 'unlocked', 'cohost', 'ended',
  'settings', 'flagged', 'shown', 'hidden', 'mic_on', 'mic_off', 'muted_all', 'cohost_removed',
  'camera_added', 'camera_removed', 'reported'));

alter table public.live_coaches add column applied_at timestamptz;

/** The checks a coach needs (§8). The owner changes the list once the lawyer confirms it. */
create table public.live_check_kinds (
  key text primary key check (key ~ '^[a-z_]{2,40}$'),
  about text not null check (char_length(about) between 3 and 300),
  required boolean not null default true,
  /** How long a check lasts before it must be done again; null: until the owner sets it. */
  valid_months int check (valid_months is null or valid_months between 1 and 120),
  sort int not null default 0
);

insert into public.live_check_kinds (key, about, sort) values
  ('identity', 'Identity seen on an ID document (the document and its number are not kept).', 1),
  ('police_clearance', 'A police clearance certificate seen (only the date is kept).', 2),
  ('nrso', 'Not on the National Register for Sex Offenders.', 3),
  ('child_protection', 'Not on Part B of the Child Protection Register.', 4),
  ('code_of_conduct', 'Agreed to the coach code of conduct.', 5),
  ('training', 'Finished the safeguarding training module.', 6);

/** When each check was done: dates only. */
create table public.live_coach_checks (
  user_id uuid not null references public.live_coaches (user_id) on delete cascade,
  kind text not null references public.live_check_kinds (key) on delete cascade,
  done_on date not null,
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  primary key (user_id, kind)
);

/** Problems reported in a session (FR-14). */
create table public.live_reports (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.live_sessions (id) on delete cascade,
  /** The reporter's session identity, never a name. */
  reporter text not null,
  kind text not null check (kind in ('safety', 'behaviour', 'content', 'technical', 'other')),
  body text check (body is null or char_length(body) between 1 and 500),
  status text not null default 'open' check (status in ('open', 'closed')),
  outcome text check (outcome is null or char_length(outcome) between 3 and 500),
  closed_by uuid references auth.users (id) on delete set null,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (session_id, reporter) references public.live_people (session_id, identity)
    on delete cascade
);
create index live_reports_open on public.live_reports (status, created_at);

alter table public.live_check_kinds enable row level security;
alter table public.live_coach_checks enable row level security;
alter table public.live_reports enable row level security;
revoke all on public.live_check_kinds, public.live_coach_checks, public.live_reports
  from public, anon, authenticated;

/** Is a check past its time. */
create function public.live_check_expired(p_done date, p_months int) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_months is not null and p_done + make_interval(months => p_months) < current_date
$$;

/** Every required check done and in date. */
create function public.live_checks_complete(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.live_check_kinds k
      left join public.live_coach_checks c on c.kind = k.key and c.user_id = p_user
     where k.required and (c.done_on is null or public.live_check_expired(c.done_on, k.valid_months)))
$$;

/** A required check recorded for this coach that has run out. */
create function public.live_check_lapsed(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.live_coach_checks c
    join public.live_check_kinds k on k.key = c.kind
   where c.user_id = p_user and k.required and public.live_check_expired(c.done_on, k.valid_months))
$$;

/**
 * A volunteer coach cleared to host: verified, not revoked, and no check run out. (A check the
 * owner adds later is asked for at the next verification, not taken away from coaches at once.)
 */
create or replace function public.live_verified_coach(p_user uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.live_coaches c
    where c.user_id = p_user and c.verified_at is not null and c.revoked_at is null)
    and not public.live_check_lapsed(p_user)
$$;

/** An adult applies to coach and agrees to the code of conduct (§8). */
create function public.live_coach_apply(p_agree boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.current_adult();
begin
  if v_user is null then
    raise exception 'live sessions: sign in as an adult to coach' using errcode = '42501';
  end if;
  if p_agree is not true then
    raise exception 'live sessions: coaches agree to the code of conduct' using errcode = '22023';
  end if;
  if exists (select 1 from public.live_coaches where user_id = v_user and revoked_at is not null) then
    raise exception 'live sessions: ask support about coaching again' using errcode = '42501';
  end if;
  insert into public.live_coaches (user_id, applied_at) values (v_user, now())
    on conflict (user_id) do update set applied_at = coalesce(public.live_coaches.applied_at, now());
  insert into public.live_coach_checks (user_id, kind, done_on, recorded_by)
    select v_user, 'code_of_conduct', current_date, v_user
     where exists (select 1 from public.live_check_kinds where key = 'code_of_conduct')
    on conflict (user_id, kind) do update set done_on = current_date, recorded_by = v_user,
      recorded_at = now();
end
$$;

/** The caller's own coaching status, for their page. */
create function public.live_coach_status() returns table (applied_at timestamptz,
  verified boolean, revoked boolean, kind text, about text, required boolean, done boolean)
language sql stable security definer
set search_path = ''
as $$
  select c.applied_at, public.live_verified_coach(c.user_id), c.revoked_at is not null,
         k.key, k.about, k.required,
         ch.done_on is not null and not public.live_check_expired(ch.done_on, k.valid_months)
    from public.live_coaches c
    cross join public.live_check_kinds k
    left join public.live_coach_checks ch on ch.user_id = c.user_id and ch.kind = k.key
   where c.user_id = public.current_adult()
   order by k.sort, k.key
$$;

create function public.live_is_verifier() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('coach_verifier') or public.has_role('support')
$$;

/** The back office's coach list (coach verifiers and support). */
create function public.live_coach_queue() returns table (user_id uuid, display_name text,
  applied_at timestamptz, verified_at timestamptz, revoked_at timestamptz, checks_done int,
  checks_needed int, verified boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  return query
    select c.user_id, a.display_name, c.applied_at, c.verified_at, c.revoked_at,
           (select count(*)::int from public.live_coach_checks ch
              join public.live_check_kinds k on k.key = ch.kind
             where ch.user_id = c.user_id and k.required
               and not public.live_check_expired(ch.done_on, k.valid_months)),
           (select count(*)::int from public.live_check_kinds k where k.required),
           public.live_verified_coach(c.user_id)
      from public.live_coaches c
      left join public.adults a on a.user_id = c.user_id
     order by (c.revoked_at is not null), (c.verified_at is not null), c.applied_at nulls last
     limit 500;
end
$$;

/** One coach's checks, for the verifier. */
create function public.live_coach_checks_of(p_user uuid) returns table (kind text, about text,
  required boolean, done_on date, expires_on date, recorded_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  return query
    select k.key, k.about, k.required, ch.done_on,
           case when k.valid_months is null or ch.done_on is null then null
                else (ch.done_on + make_interval(months => k.valid_months))::date end,
           ch.recorded_at
      from public.live_check_kinds k
      left join public.live_coach_checks ch on ch.kind = k.key and ch.user_id = p_user
     order by k.sort, k.key;
end
$$;

/** A verifier records that a check was done, and when (dates only, nothing else kept). */
create function public.live_coach_record(p_user uuid, p_kind text, p_done date) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'another verifier records your own checks' using errcode = '42501';
  end if;
  if not exists (select 1 from public.live_coaches where user_id = p_user) then
    raise exception 'live sessions: this person hasn''t applied to coach' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.live_check_kinds where key = p_kind) then
    raise exception 'live sessions: no such check' using errcode = '22023';
  end if;
  if p_done is null or p_done > current_date or p_done < current_date - interval '10 years' then
    raise exception 'live sessions: the date must be in the last 10 years' using errcode = '22023';
  end if;
  insert into public.live_coach_checks (user_id, kind, done_on, recorded_by)
    values (p_user, p_kind, p_done, auth.uid())
    on conflict (user_id, kind) do update set done_on = excluded.done_on,
      recorded_by = excluded.recorded_by, recorded_at = now();
  perform public.write_audit('live.coach_check', 'user:' || p_user, null,
    jsonb_build_object('kind', p_kind, 'done_on', p_done), null);
end
$$;

/** A verifier clears a coach once every required check is done and in date. */
create function public.live_coach_verify(p_user uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'another verifier verifies you' using errcode = '42501';
  end if;
  if not public.live_checks_complete(p_user) then
    raise exception 'live sessions: a required check is missing or out of date' using errcode = '22023';
  end if;
  update public.live_coaches set verified_at = now(), verified_by = auth.uid(), revoked_at = null
   where user_id = p_user;
  if not found then
    raise exception 'live sessions: this person hasn''t applied to coach' using errcode = 'P0002';
  end if;
  perform public.write_audit('live.coach_verified', 'user:' || p_user, null, null, null);
end
$$;

/** A verifier stops a coach; their public sessions still to come are cancelled. */
create function public.live_coach_revoke(p_user uuid, p_note text) returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  if not public.live_is_verifier() then
    raise exception 'only a coach verifier or support' using errcode = '42501';
  end if;
  if p_note is null or char_length(btrim(p_note)) not between 3 and 500 then
    raise exception 'live sessions: say why, in 3 to 500 characters' using errcode = '22023';
  end if;
  update public.live_coaches set revoked_at = now(), note = btrim(p_note) where user_id = p_user;
  if not found then
    raise exception 'live sessions: this person hasn''t applied to coach' using errcode = 'P0002';
  end if;
  with gone as (
    update public.live_sessions s set cancelled_at = now()
     where s.host = p_user and s.audience = 'public' and s.cancelled_at is null
       and s.ended_at is null and s.starts_at > now()
    returning s.id
  ), logged as (
    insert into public.live_log (session_id, actor, action, detail)
      select g.id, 'back_office', 'cancelled', jsonb_build_object('why', 'coach_revoked') from gone g
    returning 1
  )
  select count(*) into n from logged;
  perform public.write_audit('live.coach_revoked', 'user:' || p_user, null,
    jsonb_build_object('cancelled', n, 'why', btrim(p_note)), null);
  return n;
end
$$;

/** Anyone in a session reports a problem (FR-14): three at most per person per session. */
create function public.live_report(p_session uuid, p_kind text, p_body text) returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_identity text;
  v_id bigint;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  select p.identity into v_identity from public.live_people p
   where p.session_id = p_session
     and ((p.learner_id is not null and p.learner_id = public.current_learner())
       or (p.user_id is not null and p.user_id = public.current_adult()));
  if v_identity is null then
    raise exception 'live sessions: only people in the session can report' using errcode = '42501';
  end if;
  if p_kind not in ('safety', 'behaviour', 'content', 'technical', 'other') then
    raise exception 'live sessions: choose what kind of problem' using errcode = '22023';
  end if;
  if (select count(*) from public.live_reports r
       where r.session_id = p_session and r.reporter = v_identity) >= 3 then
    raise exception 'live sessions: you have reported this session three times' using errcode = '54000';
  end if;
  insert into public.live_reports (session_id, reporter, kind, body)
    values (p_session, v_identity, p_kind, left(v_body, 500))
    returning id into v_id;
  insert into public.live_log (session_id, actor, action, target, detail)
    values (p_session, v_identity, 'reported', null, jsonb_build_object('report', v_id, 'kind', p_kind));
  return v_id;
end
$$;

create function public.live_is_safeguarding() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('support') or public.has_role('moderator')
      or public.has_role('data_protection_officer')
$$;

/** The reports queue (support, moderators, the data protection officer). */
create function public.live_reports_queue(p_open boolean) returns table (id bigint,
  session_id uuid, title text, starts_at timestamptz, host_name text, kind text, body text,
  status text, outcome text, created_at timestamptz, closed_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_is_safeguarding() then
    raise exception 'only support, moderators or the data protection officer' using errcode = '42501';
  end if;
  return query
    select r.id, s.id, s.title, s.starts_at, a.display_name, r.kind, r.body, r.status, r.outcome,
           r.created_at, r.closed_at
      from public.live_reports r
      join public.live_sessions s on s.id = r.session_id
      left join public.adults a on a.user_id = s.host
     where (r.status = 'open') = coalesce(p_open, true)
     order by r.created_at desc
     limit 200;
end
$$;

/** Closes a report with what was done. The session's log is then kept only for its 12 months. */
create function public.live_report_close(p_id bigint, p_outcome text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_is_safeguarding() then
    raise exception 'only support, moderators or the data protection officer' using errcode = '42501';
  end if;
  if p_outcome is null or char_length(btrim(p_outcome)) not between 3 and 500 then
    raise exception 'live sessions: say what was done, in 3 to 500 characters' using errcode = '22023';
  end if;
  update public.live_reports set status = 'closed', outcome = btrim(p_outcome),
         closed_by = auth.uid(), closed_at = now()
   where id = p_id and status = 'open';
  if not found then
    raise exception 'live sessions: no such open report' using errcode = 'P0002';
  end if;
  perform public.write_audit('live.report_closed', 'live_report:' || p_id, null,
    jsonb_build_object('outcome', btrim(p_outcome)), null);
end
$$;

/**
 * Opens a session's log on request (§8): a report or complaint, or a request from a parent, a
 * school, the learner or the law. Support or the data protection officer only, with the reason;
 * every opening is in the audit log. Gives the people (nickname or display name and role), the
 * log, the questions and the reports.
 */
create function public.live_log_open(p_session uuid, p_why text) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare v jsonb;
begin
  if not (public.has_role('support') or public.has_role('data_protection_officer')) then
    raise exception 'only support or the data protection officer' using errcode = '42501';
  end if;
  if p_why is null or char_length(btrim(p_why)) not between 10 and 300 then
    raise exception 'live sessions: say why the log is opened, in 10 to 300 characters'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.live_sessions where id = p_session) then
    raise exception 'live sessions: no such session (or its log is gone)' using errcode = 'P0002';
  end if;
  perform public.write_audit('live.log_opened', 'live_session:' || p_session, null,
    jsonb_build_object('why', btrim(p_why)), null);
  select jsonb_build_object(
    'session', (select jsonb_build_object('title', s.title, 'starts_at', s.starts_at,
                  'ended_at', s.ended_at, 'audience', s.audience,
                  'host', (select a.display_name from public.adults a where a.user_id = s.host))
                  from public.live_sessions s where s.id = p_session),
    'people', coalesce((select jsonb_agg(jsonb_build_object('identity', p.identity,
                  'role', p.role, 'status', p.status,
                  'name', coalesce(l.nickname, a.display_name),
                  'joined_at', p.joined_at, 'left_at', p.left_at) order by p.joined_at)
                  from public.live_people p
                  left join public.learners l on l.id = p.learner_id
                  left join public.adults a on a.user_id = p.user_id
                 where p.session_id = p_session), '[]'),
    'log', coalesce((select jsonb_agg(jsonb_build_object('at', g.at, 'actor', g.actor,
                  'action', g.action, 'target', g.target, 'detail', g.detail) order by g.at, g.id)
                  from public.live_log g where g.session_id = p_session), '[]'),
    'questions', coalesce((select jsonb_agg(jsonb_build_object('at', q.created_at,
                  'asker', q.asker, 'body', q.body, 'flag', q.flag) order by q.created_at)
                  from public.live_questions q where q.session_id = p_session), '[]'),
    'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'at', r.created_at,
                  'reporter', r.reporter, 'kind', r.kind, 'body', r.body, 'status', r.status,
                  'outcome', r.outcome) order by r.created_at)
                  from public.live_reports r where r.session_id = p_session), '[]')
  ) into v;
  return v;
end
$$;

/** Keeps the log 12 months after a session ends (§8), longer while a report is open. Daily. */
create or replace function public.live_purge() returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  delete from public.live_sessions s
   where coalesce(s.ended_at, s.cancelled_at,
                  s.starts_at + make_interval(mins => s.duration_minutes)) < now() - interval '12 months'
     and not exists (select 1 from public.live_reports r
                      where r.session_id = s.id and r.status = 'open');
  get diagnostics n = row_count;
  return n;
end
$$;

revoke all on function public.live_check_expired(date, int), public.live_checks_complete(uuid),
  public.live_check_lapsed(uuid),
  public.live_coach_apply(boolean), public.live_coach_status(), public.live_is_verifier(),
  public.live_coach_queue(), public.live_coach_checks_of(uuid),
  public.live_coach_record(uuid, text, date), public.live_coach_verify(uuid),
  public.live_coach_revoke(uuid, text), public.live_report(uuid, text, text),
  public.live_is_safeguarding(), public.live_reports_queue(boolean),
  public.live_report_close(bigint, text), public.live_log_open(uuid, text)
  from public, anon, authenticated;
grant execute on function public.live_coach_apply(boolean), public.live_coach_status(),
  public.live_coach_queue(), public.live_coach_checks_of(uuid),
  public.live_coach_record(uuid, text, date), public.live_coach_verify(uuid),
  public.live_coach_revoke(uuid, text), public.live_report(uuid, text, text),
  public.live_reports_queue(boolean), public.live_report_close(bigint, text),
  public.live_log_open(uuid, text)
  to authenticated;
