-- Access and profile AP-d1 (docs/specs/access-and-profile.md AP-14): a lost or broken device.
-- Nothing is lost, because it is all on the profile; the learner signs in on the new device, and a
-- parent or teacher signs the old one out in one tap.
--   * A learner session made after a device was recorded (migration 0407) carries `dv`, that
--     device's hash (apps/signin). current_learner() refuses a session whose device was signed out
--     after the session was made, or whose device is no longer on the learner's list. Sessions
--     without `dv` (older pages, "Learn as", a device the database didn't answer for) are ended only
--     by "sign out everywhere" (session_version, migration 0017), as before.
--   * Signing in again on that device later (with the picture PIN) works: the new session is newer
--     than the sign-out.
--   * learner_device_list: the learner's parents, teachers and coaches see each device as a number
--     with when it was first and last used, and whether it is signed out; never the hash.
--   * sign_out_learner_device: one tap for one device; the adult who did it is kept on the row.
-- Public class.

alter table public.learner_devices
  add column id bigint generated always as identity,
  add column signed_out_at timestamptz,
  add column signed_out_by uuid references auth.users (id) on delete set null;
create unique index learner_devices_id on public.learner_devices (id);

/** The learner of this session, or null; a token from before a "sign out everywhere", or from a
 * device signed out since (AP-d1), is refused. */
create or replace function public.current_learner() returns uuid
language sql stable security definer
set search_path = ''
as $$
  select l.id from public.learners l
   where auth.jwt() ->> 'kind' = 'learner'
     and l.id = nullif(auth.jwt() ->> 'learner_id', '')::uuid
     and l.session_version = coalesce(nullif(auth.jwt() ->> 'sv', '')::int, 0)
     and (coalesce(auth.jwt() ->> 'dv', '') = ''
          or exists (
            select 1 from public.learner_devices d
             where d.learner_id = l.id
               and d.device_hash = auth.jwt() ->> 'dv'
               and (d.signed_out_at is null
                    or to_timestamp(coalesce(nullif(auth.jwt() ->> 'iat', '')::bigint, 0))
                         > d.signed_out_at)))
$$;

/** A learner's devices for their parents, teachers and coaches: newest use first. */
create function public.learner_device_list(p_learner uuid)
returns table (device bigint, first_seen_on date, last_seen_on date, signed_out boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not (public.is_guardian(p_learner) or public.staff_sees_learner(p_learner)) then
    raise exception 'only the learner''s teacher, coach or parent can do that' using errcode = '42501';
  end if;
  return query
    select d.id, d.first_seen_at::date, d.last_seen_at::date,
           d.signed_out_at is not null and d.signed_out_at >= d.last_seen_at
      from public.learner_devices d
     where d.learner_id = p_learner
     order by d.last_seen_at desc, d.first_seen_at desc;
end
$$;

/** One tap: sign this learner out on one device. Signing in there again later still works. */
create function public.sign_out_learner_device(p_learner uuid, p_device bigint) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not (public.is_guardian(p_learner) or public.staff_sees_learner(p_learner)) then
    raise exception 'only the learner''s teacher, coach or parent can do that' using errcode = '42501';
  end if;
  update public.learner_devices
     set signed_out_at = now(), signed_out_by = auth.uid()
   where learner_id = p_learner and id = p_device;
  if not found then
    raise exception 'no such device' using errcode = 'P0002';
  end if;
end
$$;

/** A new sign-in on a device marks it used again, after any sign-out. */
create or replace function public.learner_device_seen(p_learner uuid, p_device_hash text) returns boolean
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
           || 'wasn''t them, sign that phone out under Your children, or ask their teacher to '
           || 'reset their picture PIN.', 300),
         'en'
    from public.learner_guardians g join public.learners l on l.id = g.learner_id
   where g.learner_id = p_learner;
  return true;
end
$$;
revoke all on function public.learner_device_seen(uuid, text) from public, anon, authenticated;
grant execute on function public.learner_device_seen(uuid, text) to service_role;

revoke all on function public.learner_device_list(uuid), public.sign_out_learner_device(uuid, bigint)
  from public, anon;
grant execute on function public.learner_device_list(uuid), public.sign_out_learner_device(uuid, bigint)
  to authenticated;
