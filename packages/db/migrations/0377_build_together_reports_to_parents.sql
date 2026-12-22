-- Build together BT-D4 (docs/specs/build-together.md §2a, BT-27): a voice report goes to the
-- parents of the children in the room and to Robots For All's safeguarding team, never only to
-- parents.
--
--   * Report still ends voice for the room for good and logs who reported (0258). Now each
--     guardian of a child in the room at that moment (the rooms service sends who is present; only
--     the circle's own learners count) and of a reporting child gets an inbox message, kind
--     'room_report'. The message names no other child and no words: nothing is ever recorded.
--   * The safeguarding team is told by email through the notify service, at the address an owner
--     sets in the back office (Build together → Safeguarding). Until it is set, reports wait and
--     the back office says so; a report set aside for a week still shows in the back office list.
--     The email holds when, which kind of room and organisation, whether a learner or an adult
--     reported and how many parents were told: never a name.
--
-- Threat notes:
--   * Only the rooms service (service role) files a report, and the database keeps only the
--     present learners who belong to the room's circle, so a forged list can't message other
--     families.
--   * Setting the address is for owners and audited without the address itself.

alter type public.parent_message_kind add value if not exists 'room_report';

alter table public.room_settings add column safeguarding_email text
  check (safeguarding_email is null
         or (char_length(safeguarding_email) <= 254
             and safeguarding_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));
alter table public.room_voice_reports
  add column parents_told int not null default 0,
  add column mailed_at timestamptz;

/** Where voice reports are emailed (owners). Audited without the address. */
create function public.set_room_safeguarding_email(p_email text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before boolean;
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets where reports go' using errcode = '42501';
  end if;
  select safeguarding_email is not null into v_before from public.room_settings where id = 1;
  update public.room_settings
     set safeguarding_email = v_email, updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform public.write_audit('rooms.safeguarding_email', 'build_together',
    jsonb_build_object('set', v_before), jsonb_build_object('set', v_email is not null), null);
end
$$;
revoke all on function public.set_room_safeguarding_email(text) from public, anon;
grant execute on function public.set_room_safeguarding_email(text) to authenticated;

/** The address and how many reports wait for it, for the back office (owners and support). */
create function public.room_safeguarding_settings() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('support')) then
    raise exception 'only owners and support see this' using errcode = '42501';
  end if;
  return (select jsonb_build_object(
      'email', s.safeguarding_email,
      'waiting', (select count(*) from public.room_voice_reports v where v.mailed_at is null))
    from public.room_settings s where s.id = 1);
end
$$;
revoke all on function public.room_safeguarding_settings() from public, anon;
grant execute on function public.room_safeguarding_settings() to authenticated;

drop function public.room_voice_report(uuid, uuid, uuid);

/**
 * Report (BT-16, BT-27): voice ends for the room for good; the report is logged; the parents of
 * the children present (and of a reporting child) get an inbox message. The rooms service only.
 */
create function public.room_voice_report(p_room uuid, p_learner uuid, p_user uuid,
  p_present uuid[] default '{}') returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.room_log;
  v_told int;
begin
  if (p_learner is null) = (p_user is null) then
    raise exception 'one person reports' using errcode = '22023';
  end if;
  select * into r from public.room_log where id = p_room;
  if not found then
    raise exception 'no such room' using errcode = '22023';
  end if;
  update public.room_log set voice_ended_at = coalesce(voice_ended_at, now()) where id = p_room;
  with children as (
    select cl.learner_id
      from public.room_circle_learners(r.circle_kind, r.circle_id) cl
     where cl.learner_id = any (coalesce(p_present, '{}') || p_learner)
  ), told as (
    insert into public.parent_messages (user_id, kind, learner_id, body, language)
    select distinct on (g.user_id, g.learner_id)
           g.user_id, 'room_report'::text::public.parent_message_kind, g.learner_id,
           'Build together', 'en'
      from public.learner_guardians g join children c on c.learner_id = g.learner_id
    returning user_id
  )
  select count(distinct user_id)::int into v_told from told;
  insert into public.room_voice_reports (room_id, reported_by_learner, reported_by_user,
    parents_told)
    values (p_room, p_learner, p_user, v_told);
end
$$;
revoke all on function public.room_voice_report(uuid, uuid, uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.room_voice_report(uuid, uuid, uuid, uuid[]) to service_role;

/** Reports to email to the safeguarding team now (the notify service). Service role only. */
create function public.room_report_mail_due()
returns table (id uuid, email text, reported_at timestamptz, circle_kind text,
  organisation text, reported_by text, parents_told int)
language sql stable security definer
set search_path = ''
as $$
  select v.id, s.safeguarding_email, v.reported_at, r.circle_kind, o.name,
         case when v.reported_by_learner is not null then 'learner' else 'adult' end,
         v.parents_told
    from public.room_voice_reports v
    join public.room_log r on r.id = v.room_id
    join public.organisations o on o.id = r.organisation_id
    cross join public.room_settings s
   where s.id = 1 and s.safeguarding_email is not null and v.mailed_at is null
     and v.reported_at > now() - interval '7 days'
   order by v.reported_at
   limit 30
$$;
revoke all on function public.room_report_mail_due() from public, anon, authenticated;
grant execute on function public.room_report_mail_due() to service_role;

/** The notify service reports a report emailed. Service role only. */
create function public.room_report_mailed(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.room_voice_reports set mailed_at = coalesce(mailed_at, now()) where id = p_id
$$;
revoke all on function public.room_report_mailed(uuid) from public, anon, authenticated;
grant execute on function public.room_report_mailed(uuid) to service_role;
