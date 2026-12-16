-- Live help sessions LS-4a (spec docs/specs/live-sessions.md FR-4, FR-14, FR-18, §10.4): what the
-- coach studio changes on the server. A learner's mic stays off until the host or a co-host allows
-- it (the session service then updates the learner's permission on the media server; the
-- learner's own token never carries it), "mute everyone" takes it back from all, and the host
-- turns the two streaming switches off or on for this session, never above the admin's limits.

/** The learner's mic is allowed (FR-4); off again once they leave or are removed. */
alter table public.live_people add column mic_on boolean not null default false;

alter table public.live_log drop constraint live_log_action_check;
alter table public.live_log add constraint live_log_action_check check (action in ('scheduled',
  'cancelled', 'joined', 'admitted', 'removed', 'left', 'locked', 'unlocked', 'cohost', 'ended',
  'settings', 'flagged', 'shown', 'hidden', 'mic_on', 'mic_off', 'muted_all'));

/**
 * Allow or stop one admitted learner's mic, or (identity null, p_on false) mute everyone. Returns
 * the room and the identities whose permission the session service must change.
 */
create function public.live_mic(p_session uuid, p_identity text, p_on boolean)
returns table (room text, identities text[])
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me text;
  v_ids text[];
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  if exists (select 1 from public.live_sessions s where s.id = p_session and s.ended_at is not null) then
    raise exception 'The session has ended';
  end if;
  if p_identity is null and p_on then raise exception 'Allow one learner at a time'; end if;
  select y.identity into v_me from public.live_people y
   where y.session_id = p_session and y.user_id = public.current_adult();
  with changed as (
    update public.live_people x set mic_on = p_on
     where x.session_id = p_session and x.role = 'learner' and x.status = 'admitted'
       and (p_identity is null or x.identity = p_identity)
       and (p_identity is not null or x.mic_on)
    returning x.identity)
  select coalesce(array_agg(c.identity order by c.identity), '{}') into v_ids from changed c;
  if p_identity is not null and cardinality(v_ids) = 0 then
    raise exception 'No such learner in the session';
  end if;
  insert into public.live_log (session_id, actor, action, target)
    values (p_session, v_me,
            case when p_identity is null then 'muted_all' when p_on then 'mic_on' else 'mic_off' end,
            p_identity);
  return query select s.room, v_ids from public.live_sessions s where s.id = p_session;
end
$$;

/**
 * The two streaming switches for this session (FR-18, §4a): the host turns them off or back on,
 * never above the admin's limits (live_settings). Returns what is now in force.
 */
create function public.live_session_set(p_session uuid, p_view_choice boolean, p_adaptive boolean)
returns table (view_choice boolean, adaptive boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me text;
  v_set public.live_settings;
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  select * into v_set from public.live_settings;
  select y.identity into v_me from public.live_people y
   where y.session_id = p_session and y.user_id = public.current_adult();
  update public.live_sessions s set
      view_choice = coalesce(p_view_choice, s.view_choice) and coalesce(v_set.view_choice, true),
      adaptive = coalesce(p_adaptive, s.adaptive) and coalesce(v_set.adaptive, true)
   where s.id = p_session and s.ended_at is null;
  if not found then raise exception 'The session has ended'; end if;
  insert into public.live_log (session_id, actor, action, detail)
    select p_session, v_me, 'settings',
           jsonb_build_object('view_choice', s.view_choice, 'adaptive', s.adaptive)
      from public.live_sessions s where s.id = p_session;
  return query select s.view_choice, s.adaptive from public.live_sessions s where s.id = p_session;
end
$$;

/** The studio's view of its session: its times and switches (host and co-hosts only). */
create function public.live_studio_state(p_session uuid) returns table (title text,
  starts_at timestamptz, duration_minutes int, audience text, locked boolean,
  waiting_room boolean, view_choice boolean, adaptive boolean, ended boolean, is_host boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  return query select s.title, s.starts_at, s.duration_minutes, s.audience, s.locked,
      s.waiting_room, s.view_choice, s.adaptive,
      s.ended_at is not null or s.cancelled_at is not null, s.host = public.current_adult()
    from public.live_sessions s where s.id = p_session;
end
$$;

/** Who has the mic now (the studio's attendance list shows it). */
create function public.live_mics(p_session uuid) returns setof text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  return query select x.identity from public.live_people x
   where x.session_id = p_session and x.status = 'admitted' and x.mic_on order by x.identity;
end
$$;

/**
 * My own mic (the session service asks as the learner when it makes a join token, so a learner
 * who reloads the page keeps the mic the coach allowed).
 */
create function public.live_my_mic(p_session uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select x.mic_on from public.live_people x
    where x.session_id = p_session and x.learner_id = public.current_learner()
      and x.status = 'admitted'), false)
$$;

/** A learner who leaves, is removed or waits again starts with the mic off. */
create function public.live_people_mic_reset() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then new.mic_on := false; end if;
  return new;
end
$$;
create trigger live_people_mic_reset before update of status on public.live_people
  for each row execute function public.live_people_mic_reset();

revoke all on function public.live_mic(uuid, text, boolean),
  public.live_session_set(uuid, boolean, boolean), public.live_mics(uuid),
  public.live_my_mic(uuid), public.live_studio_state(uuid), public.live_people_mic_reset()
  from public, anon, authenticated;
grant execute on function public.live_mic(uuid, text, boolean),
  public.live_session_set(uuid, boolean, boolean), public.live_mics(uuid),
  public.live_my_mic(uuid), public.live_studio_state(uuid)
  to authenticated;
