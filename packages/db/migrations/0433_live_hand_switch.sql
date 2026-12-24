-- Modules MOD-g4x (docs/specs/modules.md §5.8): learners raising a hand in a live help session
-- (live sessions FR-12; migration 0237) is a sub-switch of the live sessions module in the module
-- register's mirror (migration 0187), site switch live_hand, on (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same).
--
--   * Read for the platform, a kind and the session's organisation (live_org: the class's
--     organisation, or the organisation the session is for; a public session reads the platform).
--   * Off, a learner can't raise a hand (lowering one still works, so nobody is stuck with a hand
--     up), the coach's list of raised hands is empty, and live_hand_on tells the page to hide the
--     button. Questions in Q&A carry on. Nothing is deleted: hands already up come back when it is
--     switched on again, unless the coach lowered them.

insert into public.module_subs (id, module, feature) values
  ('live_sessions.hand_raise', 'live_sessions', 'live_hand');

/** Whether learners may raise a hand in this session (MOD-g4x). */
create function public.live_hand_on(p_session uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select public.module_sub_on('live_sessions.hand_raise', public.live_org(s))
                     from public.live_sessions s where s.id = p_session), false)
$$;

/** A learner raises or lowers their hand (FR-12, migration 0237); raising needs MOD-g4x on. */
create or replace function public.live_hand(p_session uuid, p_up boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_id text := public.live_admitted_learner(p_session);
begin
  if p_up and not public.live_hand_on(p_session) then
    raise exception 'live sessions: raising a hand is switched off for now' using errcode = '42501';
  end if;
  update public.live_people x
     set hand_up_at = case when p_up then coalesce(x.hand_up_at, now()) end,
         hand_changed_at = now()
   where x.session_id = p_session and x.identity = v_id
     and (x.hand_changed_at is null or x.hand_changed_at < now() - interval '3 seconds');
  if not found then raise exception 'live sessions: wait a moment'; end if;
end
$$;

/** Raised hands for the coach (migration 0237): none while raising a hand is off (MOD-g4x). */
create or replace function public.live_hands(p_session uuid) returns table (identity text,
  name text, up_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  if not public.live_hand_on(p_session) then return; end if;
  return query select x.identity, l.nickname, x.hand_up_at
    from public.live_people x join public.learners l on l.id = x.learner_id
   where x.session_id = p_session and x.status = 'admitted' and x.hand_up_at is not null
   order by x.hand_up_at;
end
$$;

revoke all on function public.live_hand_on(uuid), public.live_hand(uuid, boolean),
  public.live_hands(uuid) from public, anon, authenticated;
grant execute on function public.live_hand_on(uuid), public.live_hand(uuid, boolean),
  public.live_hands(uuid) to authenticated;
