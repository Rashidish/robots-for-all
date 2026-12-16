-- Live help sessions LS-5a (spec docs/specs/live-sessions.md FR-5, FR-6, §10.2): an old phone as
-- one of the coach's cameras. The host or a co-host asks for a code; the studio shows it as a QR
-- code; the phone's page (/live/cam/, no sign-in) hands it to the session service, which claims
-- it here and gives the phone a token that can only publish video into this session's room.
--
-- Threat notes:
--   * A code is 192 random bits, stored only as its SHA-256, works once and for 5 minutes, and
--     only while the session is open and live sessions are on for it. The phone never signs in
--     and nothing about it is stored but the camera's name and a random identity.
--   * Claiming needs no account (the phone has none), so it is granted to anon; everything it
--     returns is the room, a random identity and the camera's name.
--   * The phone's token can publish a camera only: no mic, no data, and it receives nothing.
--   * The host or a co-host removes a phone at any time; a lost phone needs a new code.

alter table public.live_log drop constraint live_log_action_check;
alter table public.live_log add constraint live_log_action_check check (action in ('scheduled',
  'cancelled', 'joined', 'admitted', 'removed', 'left', 'locked', 'unlocked', 'cohost', 'ended',
  'settings', 'flagged', 'shown', 'hidden', 'mic_on', 'mic_off', 'muted_all', 'cohost_removed',
  'camera_added', 'camera_removed'));

/** Phone cameras (FR-6): one row per code. */
create table public.live_cams (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.live_sessions (id) on delete cascade,
  made_by uuid references auth.users (id) on delete set null,
  name text not null check (char_length(name) between 1 and 24),
  code_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  claimed_at timestamptz,
  identity text unique check (identity is null or identity ~ '^[0-9a-f]{18}$'),
  removed_at timestamptz
);

alter table public.live_cams enable row level security;
revoke all on public.live_cams from public, anon, authenticated;

/** At most this many phone cameras waiting or in use in one session. */
create function public.live_cam_limit() returns int language sql immutable as $$ select 3 $$;

/** A new single-use code for a phone camera (FR-6), for the host or a co-host. */
create function public.live_cam_new(p_session uuid, p_name text)
returns table (id bigint, code text, expires_at timestamptz)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id bigint;
  v_exp timestamptz := now() + interval '5 minutes';
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  if exists (select 1 from public.live_sessions s where s.id = p_session
              and (s.ended_at is not null or s.cancelled_at is not null)) then
    raise exception 'The session has ended';
  end if;
  if char_length(v_name) not between 1 and 24 then raise exception 'Name the camera'; end if;
  if (select count(*) from public.live_cams c where c.session_id = p_session and c.removed_at is null
        and (c.claimed_at is not null or c.expires_at > now())) >= public.live_cam_limit() then
    raise exception 'Too many phone cameras';
  end if;
  insert into public.live_cams (session_id, made_by, name, code_hash, expires_at)
    values (p_session, public.current_adult(), v_name, sha256(convert_to(v_code, 'UTF8')), v_exp)
    returning live_cams.id into v_id;
  insert into public.live_log (session_id, actor, action)
    values (p_session, (select y.identity from public.live_people y
                         where y.session_id = p_session and y.user_id = public.current_adult()),
            'camera_added');
  return query select v_id, v_code, v_exp;
end
$$;

/**
 * The phone hands its code over (through the session service): once, within 5 minutes, while
 * the session is open. Returns what the phone's token needs.
 */
create function public.live_cam_claim(p_code text)
returns table (room text, identity text, name text, view_choice boolean, adaptive boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.live_cams;
  s public.live_sessions;
  v_identity text := substr(replace(gen_random_uuid()::text, '-', ''), 1, 18);
begin
  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then raise exception 'Not a camera code'; end if;
  select * into c from public.live_cams x
   where x.code_hash = sha256(convert_to(p_code, 'UTF8')) for update;
  if c.id is null or c.claimed_at is not null or c.removed_at is not null or c.expires_at <= now() then
    raise exception 'This code has expired. Ask for a new one.';
  end if;
  select * into s from public.live_sessions x where x.id = c.session_id;
  if s.ended_at is not null or s.cancelled_at is not null then raise exception 'The session has ended'; end if;
  if not public.live_open(public.live_org(s)) then raise exception 'Live sessions are not on'; end if;
  update public.live_cams x set claimed_at = now(), identity = v_identity where x.id = c.id;
  return query select s.room, v_identity, c.name, s.view_choice, s.adaptive;
end
$$;

/** The session's phone cameras, for the studio. */
create function public.live_cams_of(p_session uuid)
returns table (id bigint, name text, expires_at timestamptz, claimed boolean, identity text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  return query select c.id, c.name, c.expires_at, c.claimed_at is not null, c.identity
    from public.live_cams c
   where c.session_id = p_session and c.removed_at is null
     and (c.claimed_at is not null or c.expires_at > now())
   order by c.id;
end
$$;

/** Remove a phone camera (or an unused code). Returns the room and the phone's identity, if any. */
create function public.live_cam_remove(p_session uuid, p_id bigint)
returns table (room text, identity text)
language plpgsql security definer
set search_path = ''
as $$
declare v_identity text;
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  update public.live_cams c set removed_at = now()
   where c.id = p_id and c.session_id = p_session and c.removed_at is null
  returning c.identity into v_identity;
  if not found then raise exception 'No such camera'; end if;
  insert into public.live_log (session_id, actor, action, target)
    values (p_session, (select y.identity from public.live_people y
                         where y.session_id = p_session and y.user_id = public.current_adult()),
            'camera_removed', v_identity);
  return query select s.room, v_identity from public.live_sessions s where s.id = p_session;
end
$$;

revoke all on function public.live_cam_limit(), public.live_cam_new(uuid, text),
  public.live_cam_claim(text), public.live_cams_of(uuid), public.live_cam_remove(uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.live_cam_new(uuid, text), public.live_cams_of(uuid),
  public.live_cam_remove(uuid, bigint) to authenticated;
grant execute on function public.live_cam_claim(text) to anon;
