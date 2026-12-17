-- Build together voice for adults and families (docs/specs/build-together.md BT-B: BT-13 to
-- BT-17, BT-22). Push to talk goes through the live sessions media server (ADR-0022) with a token
-- from the rooms service; nothing is recorded, stored, transcribed or sent to AI (BT-15), so the
-- database keeps only switches, minutes and who reported when.
--
-- Who may talk (BT-14), decided here from who is in the room right now (the rooms service sends
-- the people present on every voice check):
--   * adults only, in any room of one circle (staff of one organisation, or a class's adults):
--     while the platform's adults voice switch is on;
--   * a parent with their own child: a family group's room, at least one adult present, and every
--     adult present a guardian of every child present: while the family voice switch is on;
--   * any other room with a child in it: refused until BT-C (children's voice, behind its own
--     legal switch). Never an adult alone with a child who isn't theirs.
-- The build_together_voice module (per organisation, class) applies on top, and so does every
-- Build together switch room_check already checks.
--
-- Report (BT-16): one tap ends voice for the rest of the room's life and logs who and when (no
-- audio). A room's voice time is capped (BT-17): build_together_voice.minutes_per_room, 30 by default.

alter table public.room_settings
  add column voice_adults boolean not null default false,
  add column voice_family boolean not null default false;

alter table public.room_log add column voice_ended_at timestamptz;

/** Who reported voice in which room, and when (BT-16). Never audio, never words. */
create table public.room_voice_reports (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.room_log (id) on delete cascade,
  reported_by_learner uuid references public.learners (id) on delete set null,
  reported_by_user uuid references auth.users (id) on delete set null,
  reported_at timestamptz not null default now()
);
create index room_voice_reports_at on public.room_voice_reports (reported_at);
alter table public.room_voice_reports enable row level security;
revoke all on public.room_voice_reports from public, anon, authenticated;

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
  ceiling, safety, levels, source) values
  ('build_together_voice.minutes_per_room', 'build_together_voice', null, 'size', 'minutes', 'class', null,
   'max', 30, 5, 120, false, array['platform', 'kind', 'organisation', 'unit'],
   'room_voice_check max_minutes');

/** The platform's voice switches (owners and super admins). Audited. */
create function public.set_build_together_voice(p_adults boolean, p_family boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare s public.room_settings;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner or super admin switches Build together voice' using errcode = '42501';
  end if;
  select * into s from public.room_settings where id = 1;
  update public.room_settings
     set voice_adults = coalesce(p_adults, voice_adults),
         voice_family = coalesce(p_family, voice_family),
         updated_at = now(), updated_by = auth.uid()
   where id = 1;
  perform public.write_audit('rooms.voice_switch', 'build_together',
    jsonb_build_object('adults', s.voice_adults, 'family', s.voice_family),
    jsonb_build_object('adults', coalesce(p_adults, s.voice_adults),
                       'family', coalesce(p_family, s.voice_family)), null);
end
$$;
revoke all on function public.set_build_together_voice(boolean, boolean) from public, anon;
grant execute on function public.set_build_together_voice(boolean, boolean) to authenticated;

/** The voice switches, for the back office and the editor's "voice is off" words. */
create function public.build_together_voice_settings() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('adults', voice_adults, 'family', voice_family)
    from public.room_settings where id = 1
$$;
revoke all on function public.build_together_voice_settings() from public, anon;
grant execute on function public.build_together_voice_settings() to authenticated, service_role;

/**
 * May the people in this room talk now? The rooms service asks on every voice token and on every
 * sync while voice is on, with the learners and adults present. `why` is null when allowed, else
 * one of: closed, module, switch, children, guardian, reported, time.
 */
create function public.room_voice_check(p_room uuid, p_learners uuid[], p_adults uuid[])
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  r public.room_log;
  s public.room_settings;
  v_learners uuid[] := coalesce(p_learners, '{}');
  v_adults uuid[] := coalesce(p_adults, '{}');
  v_family boolean;
  v_max bigint;
  v_why text;
begin
  select * into r from public.room_log where id = p_room;
  select * into s from public.room_settings where id = 1;
  if r.id is null or not coalesce((public.room_check(p_room, v_learners) ->> 'open')::boolean, false) then
    return jsonb_build_object('allowed', false, 'why', 'closed', 'max_minutes', 0, 'used_minutes', 0);
  end if;
  v_max := public.module_limit_value('build_together_voice.minutes_per_room', r.organisation_id, 'class',
    r.class_id);
  select exists (select 1 from public.organisations o
                  where o.id = r.organisation_id and o.kind::text = 'family') into v_family;

  if not public.module_on_at('build_together_voice', r.organisation_id, r.class_id) then
    v_why := 'module';
  elsif r.voice_ended_at is not null then
    v_why := 'reported';
  elsif cardinality(v_adults) = 0 and cardinality(v_learners) = 0 then
    v_why := 'switch';
  elsif cardinality(v_learners) = 0 then
    if not s.voice_adults then v_why := 'switch'; end if;
    -- Everyone present must be an adult of this circle (the service only admits them, but check).
    if v_why is null and exists (
        select 1 from unnest(v_adults) a
         where a not in (select user_id from public.room_circle_adults(r.circle_kind, r.circle_id))) then
      v_why := 'closed';
    end if;
  elsif not v_family then
    v_why := 'children';
  elsif not s.voice_family then
    v_why := 'switch';
  elsif cardinality(v_adults) = 0 then
    v_why := 'children';
  elsif exists (
      select 1 from unnest(v_adults) a cross join unnest(v_learners) l
       where not exists (select 1 from public.learner_guardians g
                          where g.user_id = a and g.learner_id = l)) then
    v_why := 'guardian';
  end if;
  if v_why is null and r.voice_minutes >= v_max then
    v_why := 'time';
  end if;
  return jsonb_build_object('allowed', v_why is null, 'why', v_why, 'max_minutes', v_max,
    'used_minutes', r.voice_minutes);
end
$$;
revoke all on function public.room_voice_check(uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.room_voice_check(uuid, uuid[], uuid[]) to service_role;

/** The rooms service adds the room's talking minutes as they pass (BT-17, BT-21). */
create function public.room_voice_used(p_room uuid, p_minutes int) returns int
language sql security definer
set search_path = ''
as $$
  update public.room_log
     set voice_minutes = voice_minutes + least(greatest(coalesce(p_minutes, 0), 0), 120)
   where id = p_room
  returning voice_minutes
$$;
revoke all on function public.room_voice_used(uuid, int) from public, anon, authenticated;
grant execute on function public.room_voice_used(uuid, int) to service_role;

/**
 * Report (BT-16): voice ends for the rest of the room's life, and who reported is logged. The
 * rooms service calls it with the member's id from their room ticket.
 */
create function public.room_voice_report(p_room uuid, p_learner uuid, p_user uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if (p_learner is null) = (p_user is null) then
    raise exception 'one person reports' using errcode = '22023';
  end if;
  if not exists (select 1 from public.room_log where id = p_room) then
    raise exception 'no such room' using errcode = '22023';
  end if;
  update public.room_log set voice_ended_at = coalesce(voice_ended_at, now()) where id = p_room;
  insert into public.room_voice_reports (room_id, reported_by_learner, reported_by_user)
    values (p_room, p_learner, p_user);
end
$$;
revoke all on function public.room_voice_report(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.room_voice_report(uuid, uuid, uuid) to service_role;

/**
 * Voice reports for the back office's monitoring (BT-22): when, which room and circle, and whether
 * a learner or an adult reported. Owners and support. Kept a year.
 */
create function public.room_voice_reports_list(p_days int default 30)
returns table (reported_at timestamptz, room_id uuid, circle_kind text, organisation text,
  reported_by text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('support')) then
    raise exception 'only owners and support see voice reports' using errcode = '42501';
  end if;
  return query
    select v.reported_at, v.room_id, r.circle_kind, o.name,
           case when v.reported_by_learner is not null then 'learner' else 'adult' end
      from public.room_voice_reports v
      join public.room_log r on r.id = v.room_id
      join public.organisations o on o.id = r.organisation_id
     where v.reported_at > now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 366))
     order by v.reported_at desc;
end
$$;
revoke all on function public.room_voice_reports_list(int) from public, anon;
grant execute on function public.room_voice_reports_list(int) to authenticated;

/** Reports older than a year are deleted by the daily job. */
create function public.forget_old_voice_reports() returns int
language sql security definer
set search_path = ''
as $$
  with gone as (
    delete from public.room_voice_reports where reported_at < now() - interval '1 year' returning 1
  )
  select count(*)::int from gone
$$;
revoke all on function public.forget_old_voice_reports() from public, anon, authenticated;
grant execute on function public.forget_old_voice_reports() to service_role;
