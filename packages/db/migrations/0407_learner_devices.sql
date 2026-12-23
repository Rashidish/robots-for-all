-- Access and profile AP-c3a (docs/specs/access-and-profile.md AP-13): a learner signing in on a new
-- device sends their parents a notice (a notice, not an approval, so the child is never blocked).
--   * The phone keeps a random device id in its own storage and sends it with each sign-in; the
--     learner sign-in service (apps/signin) hashes it and calls learner_device_seen. Only the hash
--     is kept, per learner, at most 10 (the oldest goes), and forgotten after 12 months unused.
--   * The very first device a learner signs in on sends nothing (that is how every learner starts);
--     every device after it sends one inbox notice to each parent, naming only the nickname.
--   * "Learn as" on a parent's own phone records nothing and sends nothing.
--   * The per-device limit itself is a Workers rate limit in the sign-in service (BY_DEVICE).
-- Public class.

create table public.learner_devices (
  learner_id uuid not null references public.learners (id) on delete cascade,
  -- SHA-256 of the phone's random id, made by the sign-in service (the id itself is never stored).
  device_hash text not null check (device_hash ~ '^[0-9a-f]{64}$'),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (learner_id, device_hash)
);
alter table public.learner_devices enable row level security;
revoke all on public.learner_devices from public, anon, authenticated;

/** The sign-in service: a learner signed in on this device. True when it was new and the parents
 * were told (service role only). */
create function public.learner_device_seen(p_learner uuid, p_device_hash text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_known boolean;
  v_any boolean;
begin
  if p_device_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'bad device' using errcode = '22023';
  end if;
  perform 1 from public.learners where id = p_learner for update;
  if not found then return false; end if;
  select exists (select 1 from public.learner_devices
                  where learner_id = p_learner and device_hash = p_device_hash) into v_known;
  if v_known then
    update public.learner_devices set last_seen_at = now()
     where learner_id = p_learner and device_hash = p_device_hash;
    return false;
  end if;
  select exists (select 1 from public.learner_devices where learner_id = p_learner) into v_any;
  insert into public.learner_devices (learner_id, device_hash) values (p_learner, p_device_hash);
  delete from public.learner_devices
   where learner_id = p_learner
     and device_hash not in (select device_hash from public.learner_devices
                              where learner_id = p_learner
                              order by last_seen_at desc, first_seen_at desc limit 10);
  if not v_any then return false; end if;
  insert into public.parent_messages (user_id, kind, learner_id, body, language)
  select g.user_id, 'notice', p_learner,
         left(l.nickname || ' signed in to Robots For All on a new phone or computer. If that '
           || 'wasn''t them, ask their teacher to reset their picture PIN.', 300),
         'en'
    from public.learner_guardians g join public.learners l on l.id = g.learner_id
   where g.learner_id = p_learner;
  return true;
end
$$;
revoke all on function public.learner_device_seen(uuid, text) from public, anon, authenticated;
grant execute on function public.learner_device_seen(uuid, text) to service_role;

/** The daily job: devices not seen for 12 months are forgotten (service role only). */
create function public.forget_old_learner_devices() returns int
language sql security definer
set search_path = ''
as $$
  with gone as (
    delete from public.learner_devices where last_seen_at < now() - interval '12 months'
    returning 1
  )
  select count(*)::int from gone
$$;
revoke all on function public.forget_old_learner_devices() from public, anon, authenticated;
grant execute on function public.forget_old_learner_devices() to service_role;
