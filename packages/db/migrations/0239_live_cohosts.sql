-- Live help sessions LS-4c (spec docs/specs/live-sessions.md FR-13, FR-23): the host picks a
-- co-host from a short list and can take the role back; the class's own teachers and coaches can
-- switch the studio's lists from nicknames to first name + surname initial.
--
-- Threat notes:
--   * The co-host list shows display names only, never emails: the session's class staff and its
--     school's or club's staff, and (for a public session) verified coaches, who are a
--     vetted pool that already shows their display names to the learners they host.
--   * Taking the role back removes the person's rights at once (every studio call checks
--     live_runs) and their connection to the room (the session service ends it).
--   * Names never pass through here. live_class_learners gives the class's own staff the learner
--     ids behind the identities in their class's session, so the studio can match them with the
--     names the certificate service shows them (M5 FR-22a, logged there). A volunteer host who is
--     not on the class's staff gets nothing, so the switch is never offered to them (FR-23).

alter table public.live_log drop constraint live_log_action_check;
alter table public.live_log add constraint live_log_action_check check (action in ('scheduled',
  'cancelled', 'joined', 'admitted', 'removed', 'left', 'locked', 'unlocked', 'cohost', 'ended',
  'settings', 'flagged', 'shown', 'hidden', 'mic_on', 'mic_off', 'muted_all', 'cohost_removed'));

/** Who the host may invite as co-host (FR-13): display names only, never the host. */
create function public.live_cohost_choices(p_session uuid)
returns table (user_id uuid, name text, kind text, invited boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare s public.live_sessions;
begin
  select * into s from public.live_sessions x where x.id = p_session;
  if s.id is null or s.host is distinct from public.current_adult() then
    raise exception 'Only the host invites a co-host' using errcode = '42501';
  end if;
  return query
    with people as (
      select cs.user_id, 'staff'::text as kind from public.class_staff cs where cs.class_id = s.class_id
      union
      select os.user_id, 'staff' from public.organisation_staff os
       where os.organisation_id = public.live_org(s)
      union
      select c.user_id, 'coach' from public.live_coaches c
       where s.audience = 'public' and c.verified_at is not null and c.revoked_at is null
    )
    select p.user_id, a.display_name,
           case when bool_or(p.kind = 'staff') then 'staff' else 'coach' end,
           exists (select 1 from public.live_cohosts h
                    where h.session_id = p_session and h.user_id = p.user_id)
      from people p join public.adults a on a.user_id = p.user_id
     where p.user_id <> s.host
     group by p.user_id, a.display_name
     order by a.display_name
     limit 200;
end
$$;

/**
 * The host takes the co-host role back. Returns the room and the person's identity in it (if they
 * joined), so the session service can end their connection.
 */
create function public.live_cohost_remove(p_session uuid, p_user uuid)
returns table (room text, identity text)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me text;
  v_them text;
begin
  if not exists (select 1 from public.live_sessions s
                  where s.id = p_session and s.host = public.current_adult()) then
    raise exception 'Only the host invites a co-host' using errcode = '42501';
  end if;
  delete from public.live_cohosts c where c.session_id = p_session and c.user_id = p_user;
  if not found then raise exception 'Not a co-host'; end if;
  update public.live_people x set status = 'removed', left_at = now()
   where x.session_id = p_session and x.user_id = p_user and x.role = 'cohost'
         and x.status in ('waiting', 'admitted')
  returning x.identity into v_them;
  select y.identity into v_me from public.live_people y
   where y.session_id = p_session and y.user_id = public.current_adult();
  insert into public.live_log (session_id, actor, action, target)
    values (p_session, v_me, 'cohost_removed', v_them);
  return query select s.room, v_them from public.live_sessions s where s.id = p_session;
end
$$;

/**
 * The class whose names the caller may switch on in this session (FR-23): the session's class,
 * only for that class's own teachers and coaches; null for anyone else, so the switch is not
 * offered to them.
 */
create function public.live_names_class(p_session uuid) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  return (select s.class_id from public.live_sessions s
            join public.class_staff cs on cs.class_id = s.class_id
                                      and cs.user_id = public.current_adult()
           where s.id = p_session);
end
$$;

/** The learner ids behind the identities in a class's session (FR-23), for the same people. */
create function public.live_class_learners(p_session uuid)
returns table (identity text, learner_id uuid)
language plpgsql stable security definer
set search_path = ''
as $$
declare v_class uuid := public.live_names_class(p_session);
begin
  if v_class is null then return; end if;
  return query select x.identity, x.learner_id from public.live_people x
    join public.class_learners cl on cl.class_id = v_class and cl.learner_id = x.learner_id
   where x.session_id = p_session and x.role = 'learner';
end
$$;

revoke all on function public.live_cohost_choices(uuid), public.live_cohost_remove(uuid, uuid),
  public.live_names_class(uuid), public.live_class_learners(uuid) from public, anon, authenticated;
grant execute on function public.live_cohost_choices(uuid), public.live_cohost_remove(uuid, uuid),
  public.live_names_class(uuid), public.live_class_learners(uuid) to authenticated;
