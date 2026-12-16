-- Build together voice for children (docs/specs/build-together.md BT-C: BT-14, BT-16, BT-17,
-- BT-18). Built now, off until a lawyer's confirmation is recorded.
--
--   * The `children_voice` legal switch (CLAUDE.md §7). The owner records the lawyer's
--     confirmation with the fields BT-18 asks for (record_children_voice_signoff: the tick, the
--     lawyer's name and firm, the date, an optional reference), then switches it on. Off works at
--     once: the rooms service checks on every voice token and every minute.
--   * The consent wording has a version (room_settings.child_voice_notice). The sign-off is for
--     that version: changing it turns the switch off and clears the sign-off, and parents'
--     consents to an older wording stop counting.
--   * A parent's consent per child (consent control `build_voice`).
--   * A teacher of the class turns voice on for one room (set_room_voice); never a learner.
--   * A daily cap per child (build_together_voice.child_minutes_day, 30 by default, platform).
--
-- room_voice_check (0258) again: a room with children that is not a family group's now asks all
-- of the above, else says why (children, teacher, consent, child_time). Family rooms and adults'
-- rooms are unchanged.

insert into public.legal_switches (key, about, review_ref) values
  ('children_voice',
   'Build together: children talk by push-to-talk voice in class and team rooms where a teacher turned voice on, with a parent''s consent, never recorded (build together BT-C, BT-18).',
   'Children''s live voice in Build together (build together BT-18)');

alter type public.consent_control add value if not exists 'build_voice';

alter table public.room_settings
  add column child_voice_notice text not null default '1.0'
    check (child_voice_notice ~ '^[0-9]+(\.[0-9]+)*$'),
  add column child_voice_signed_notice text;

alter table public.room_log
  add column voice_children_on boolean not null default false,
  add column voice_children_by uuid references auth.users (id) on delete set null;

/** Each child's talking minutes per day, for the daily cap (BT-17). Kept 7 days. */
create table public.room_voice_child_days (
  learner_id uuid not null references public.learners (id) on delete cascade,
  day date not null,
  minutes int not null default 0 check (minutes >= 0),
  primary key (learner_id, day)
);
alter table public.room_voice_child_days enable row level security;
revoke all on public.room_voice_child_days from public, anon, authenticated;

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
  ceiling, safety, levels, source) values
  ('build_together_voice.child_minutes_day', 'build_together_voice', null, 'quota', 'minutes',
   'child', 'day', 'max', 30, 0, 120, true, array['platform'], 'room_voice_check child_time');

/** Children's voice is on: the legal switch, signed off for the wording in use now. */
create function public.children_voice_on() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.legal_switch_on('children_voice')
     and coalesce((select child_voice_signed_notice = child_voice_notice
                      from public.room_settings where id = 1), false)
$$;
revoke all on function public.children_voice_on() from public;
grant execute on function public.children_voice_on() to anon, authenticated, service_role;

/** The consent wording's version, for the parent's page. */
create function public.children_voice_notice() returns text
language sql stable security definer
set search_path = ''
as $$ select child_voice_notice from public.room_settings where id = 1 $$;
revoke all on function public.children_voice_notice() from public;
grant execute on function public.children_voice_notice() to anon, authenticated;

/**
 * BT-18: the owner records the lawyer's confirmation. All of the tick, the name, the firm and the
 * date are needed; it is for the consent wording in use now. Audited (legal.signoff).
 */
create function public.record_children_voice_signoff(p_confirmed boolean, p_lawyer text,
  p_firm text, p_date date, p_reference text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_notice text;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner records the lawyer''s sign-off' using errcode = '42501';
  end if;
  if not coalesce(p_confirmed, false) then
    raise exception 'tick that a lawyer has confirmed children''s live voice and the consent wording'
      using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_lawyer, ''))) < 2 or char_length(btrim(coalesce(p_firm, ''))) < 2
     or char_length(p_lawyer) > 100 or char_length(p_firm) > 100
     or char_length(coalesce(p_reference, '')) > 100 then
    raise exception 'the lawyer''s name and firm, please' using errcode = '22023';
  end if;
  if p_date is null or p_date > current_date then
    raise exception 'the date of the lawyer''s confirmation, not in the future' using errcode = '22023';
  end if;
  select child_voice_notice into v_notice from public.room_settings where id = 1;
  perform public.record_legal_signoff('children_voice',
    format('A lawyer confirmed children''s live voice in Build together and the parent consent wording (version %s) meet POPIA: %s, %s, on %s%s.',
      v_notice, btrim(p_lawyer), btrim(p_firm), p_date,
      case when nullif(btrim(coalesce(p_reference, '')), '') is null then ''
           else ' (reference ' || btrim(p_reference) || ')' end));
  update public.room_settings set child_voice_signed_notice = v_notice where id = 1;
end
$$;
revoke all on function public.record_children_voice_signoff(boolean, text, text, date, text)
  from public, anon;
grant execute on function public.record_children_voice_signoff(boolean, text, text, date, text)
  to authenticated;

/**
 * The consent wording changed (a new version): children's voice turns off and its sign-off is
 * cleared, and parents' consents to the old wording stop counting. Owners only; audited.
 */
create function public.set_children_voice_notice(p_version text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before text;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner changes the consent wording''s version' using errcode = '42501';
  end if;
  if coalesce(p_version, '') !~ '^[0-9]+(\.[0-9]+)*$' then
    raise exception 'notice version?' using errcode = '22023';
  end if;
  select child_voice_notice into v_before from public.room_settings where id = 1;
  if v_before = p_version then return; end if;
  update public.room_settings set child_voice_notice = p_version, child_voice_signed_notice = null
   where id = 1;
  perform public.record_legal_signoff('children_voice', null);
  perform public.write_audit('rooms.child_voice_notice', 'build_together',
    jsonb_build_object('version', v_before), jsonb_build_object('version', p_version), null);
end
$$;
revoke all on function public.set_children_voice_notice(text) from public, anon;
grant execute on function public.set_children_voice_notice(text) to authenticated;

/** This child has a parent's consent to the wording in use now (or their own, as an adult). */
create function public.has_build_voice_consent(p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.consents c
    where c.learner_id = p_learner and c.control::text = 'build_voice' and c.withdrawn_at is null
      and c.notice_version = (select child_voice_notice from public.room_settings where id = 1))
$$;
revoke all on function public.has_build_voice_consent(uuid) from public, anon, authenticated;

/** A parent or guardian turns voice on or off for their child, with the wording's version. */
create function public.set_build_voice_consent(p_learner uuid, p_on boolean, p_notice text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not (public.is_guardian(p_learner)
          or exists (select 1 from public.learners l
                      where l.id = p_learner and l.self_user_id = v_user)) then
    raise exception 'only the child''s parent or guardian can change that' using errcode = '42501';
  end if;
  -- Any earlier consent goes first, so only one (for the wording agreed to) stays.
  update public.consents set withdrawn_at = now()
   where learner_id = p_learner and control::text = 'build_voice' and withdrawn_at is null;
  if p_on then
    if p_notice is distinct from public.children_voice_notice() then
      raise exception 'the consent wording has changed: read it again' using errcode = '22023';
    end if;
    insert into public.consents (learner_id, user_id, control, notice_version)
    values (p_learner, v_user, 'build_voice'::text::public.consent_control, p_notice);
  end if;
end
$$;
revoke all on function public.set_build_voice_consent(uuid, boolean, text) from public, anon;
grant execute on function public.set_build_voice_consent(uuid, boolean, text) to authenticated;

/** Whether voice is on for each of the parent's children, and whether the platform offers it. */
create function public.my_children_build_voice()
returns table (learner_id uuid, voice_on boolean)
language sql stable security definer
set search_path = ''
as $$
  select g.learner_id, public.has_build_voice_consent(g.learner_id)
    from public.learner_guardians g where g.user_id = public.current_adult()
$$;
revoke all on function public.my_children_build_voice() from public, anon;
grant execute on function public.my_children_build_voice() to authenticated;

/**
 * A teacher of the class (or the team's class) turns children's voice on or off for one open
 * room. Never a learner, never a family group (BT-B covers those). Audited.
 */
create function public.set_room_voice(p_room uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.room_log;
  v_adult uuid := public.current_adult();
begin
  select * into r from public.room_log where id = p_room and closed_at is null;
  if r.id is null then
    raise exception 'this room has closed' using errcode = '22023';
  end if;
  if v_adult is null or r.circle_kind = 'staff' or r.class_id is null
     or not exists (select 1 from public.class_staff s
                     where s.class_id = r.class_id and s.user_id = v_adult)
     or exists (select 1 from public.organisations o
                 where o.id = r.organisation_id and o.kind::text = 'family') then
    raise exception 'only the class''s teacher turns voice on for a room' using errcode = '42501';
  end if;
  update public.room_log
     set voice_children_on = coalesce(p_on, false), voice_children_by = v_adult
   where id = p_room;
  perform public.write_audit('rooms.child_voice_room', 'room_log:' || p_room,
    jsonb_build_object('on', r.voice_children_on), jsonb_build_object('on', coalesce(p_on, false)),
    null);
end
$$;
revoke all on function public.set_room_voice(uuid, boolean) from public, anon;
grant execute on function public.set_room_voice(uuid, boolean) to authenticated;

/** The rooms service adds a talking minute to the room and to each child present (BT-17). */
create function public.room_voice_minute(p_room uuid, p_learners uuid[]) returns int
language plpgsql security definer
set search_path = ''
as $$
declare v_used int;
begin
  update public.room_log set voice_minutes = voice_minutes + 1 where id = p_room
  returning voice_minutes into v_used;
  insert into public.room_voice_child_days (learner_id, day, minutes)
    select distinct l, (now() at time zone 'Africa/Johannesburg')::date, 1
      from unnest(coalesce(p_learners, '{}')) l
     where exists (select 1 from public.learners x where x.id = l)
  on conflict (learner_id, day) do update set minutes = public.room_voice_child_days.minutes + 1;
  delete from public.room_voice_child_days where day < current_date - 7;
  return coalesce(v_used, 0);
end
$$;
revoke all on function public.room_voice_minute(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.room_voice_minute(uuid, uuid[]) to service_role;

-- room_voice_check (0258) again: children in class and team rooms (BT-C).
create or replace function public.room_voice_check(p_room uuid, p_learners uuid[], p_adults uuid[])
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
  v_children boolean := false;
  v_max bigint;
  v_day_cap bigint;
  v_why text;
begin
  select * into r from public.room_log where id = p_room;
  select * into s from public.room_settings where id = 1;
  if r.id is null or not coalesce((public.room_check(p_room, v_learners) ->> 'open')::boolean, false) then
    return jsonb_build_object('allowed', false, 'why', 'closed', 'max_minutes', 0, 'used_minutes', 0,
      'children', false);
  end if;
  v_max := public.module_limit_value('build_together_voice.minutes_per_room', r.organisation_id,
    'class', r.class_id);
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
    if v_why is null and exists (
        select 1 from unnest(v_adults) a
         where a not in (select user_id from public.room_circle_adults(r.circle_kind, r.circle_id))) then
      v_why := 'closed';
    end if;
  elsif v_family then
    if not s.voice_family then
      v_why := 'switch';
    elsif cardinality(v_adults) = 0 then
      v_why := 'children';
    elsif exists (
        select 1 from unnest(v_adults) a cross join unnest(v_learners) l
         where not exists (select 1 from public.learner_guardians g
                            where g.user_id = a and g.learner_id = l)) then
      v_why := 'guardian';
    end if;
  else
    -- Children in a class or team room (BT-C).
    v_children := true;
    v_day_cap := public.module_limit_value('build_together_voice.child_minutes_day');
    if not public.children_voice_on() then
      v_why := 'children';
    elsif not r.voice_children_on then
      v_why := 'teacher';
    elsif exists (select 1 from unnest(v_learners) l where not public.has_build_voice_consent(l)) then
      v_why := 'consent';
    elsif exists (
        select 1 from unnest(v_adults) a
         where a not in (select user_id from public.room_circle_adults(r.circle_kind, r.circle_id))) then
      v_why := 'closed';
    elsif exists (
        select 1 from public.room_voice_child_days d
         where d.learner_id = any (v_learners)
           and d.day = (now() at time zone 'Africa/Johannesburg')::date
           and d.minutes >= v_day_cap) then
      v_why := 'child_time';
    end if;
  end if;
  if v_why is null and r.voice_minutes >= v_max then
    v_why := 'time';
  end if;
  return jsonb_build_object('allowed', v_why is null, 'why', v_why, 'max_minutes', v_max,
    'used_minutes', r.voice_minutes, 'children', v_children);
end
$$;
revoke all on function public.room_voice_check(uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.room_voice_check(uuid, uuid[], uuid[]) to service_role;

/** A class's open rooms with their children's voice setting, for the teacher (BT-C). */
create function public.class_room_voice(p_class uuid)
returns table (room uuid, voice_children_on boolean, voice_minutes int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.class_staff s
                  where s.class_id = p_class and s.user_id = public.current_adult()) then
    raise exception 'only the class''s teacher' using errcode = '42501';
  end if;
  return query
    select r.id, r.voice_children_on, r.voice_minutes
      from public.room_log r
     where r.class_id = p_class and r.closed_at is null and r.circle_kind in ('class', 'team');
end
$$;
revoke all on function public.class_room_voice(uuid) from public, anon;
grant execute on function public.class_room_voice(uuid) to authenticated;
