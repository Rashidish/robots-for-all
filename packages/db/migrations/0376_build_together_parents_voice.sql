-- Build together BT-D2 (build together §2a, BT-24 to BT-26 and BT-28; owner 2026-12-22): parents
-- are the one accountable adult for children's voice. The teacher's part goes: no per-room voice
-- switch (set_room_voice and class_room_voice are dropped), no listening in.
--
--   * Ask to talk (BT-24): the rooms service records a child's request for one room
--     (room_voice_ask) and each of the child's parents gets an inbox message with Yes and No
--     (answer_room_voice_ask). It is for this room only; unanswered it expires after 30 minutes,
--     and every request goes when the room closes. Only children whose parent said yes talk; the
--     others carry on with picture messages in the same room.
--   * room_voice_check says, for a children's room, which children present may talk (approved:
--     consent to the wording in use, a parent's yes for this room, today's minutes not used up).
--     Adults in the circle (a teacher) may be in the room but never get voice there.
--   * Parents listen muted (BT-25): room_voice_listen tells the rooms service which of the
--     parent's own children belong to the room's group; the service lets the parent listen only
--     while one of them is in the room. Parents don't join the room itself.
--   * The school, club or foundation keeps an off switch only (BT-28): children_voice_off.
--   * New consent wording (BT-26, version 2.0): the children_voice switch turns off and its
--     sign-off is cleared until the lawyer signs the new wording off (as BT-C1), and consents to
--     the old wording stop counting.

alter type public.parent_message_kind add value if not exists 'room_voice';

update public.legal_switches
   set about = 'Build together: children talk by push-to-talk voice in class and team rooms, each only after their own parent says yes for that room, with parents of children in the room listening muted; never recorded (build together BT-24 to BT-27).'
 where key = 'children_voice';

-- BT-26: the new wording. Done here rather than through set_children_voice_notice (which needs an
-- owner signed in): the switch goes off and its sign-off is cleared.
update public.room_settings set child_voice_notice = '2.0', child_voice_signed_notice = null
 where id = 1;
update public.legal_switches
   set is_on = false, lawyer_signed_off_at = null, lawyer_signed_off_by = null, lawyer_note = null,
       updated_at = now()
 where key = 'children_voice';

alter table public.organisations add column children_voice_off boolean not null default false;

drop function public.set_room_voice(uuid, boolean);
drop function public.class_room_voice(uuid);

/** A child's request to talk in one room, and their parent's answer (BT-24). Gone at close. */
create table public.room_voice_asks (
  room_id uuid not null references public.room_log (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  asked_at timestamptz not null default now(),
  expires_at timestamptz not null,
  answered_by uuid references auth.users (id) on delete set null,
  answered_at timestamptz,
  yes boolean,
  primary key (room_id, learner_id),
  check ((yes is null) = (answered_at is null))
);
alter table public.room_voice_asks enable row level security;
revoke all on public.room_voice_asks from public, anon, authenticated;

/** The room closed: every request for it goes (the parents' answers were for that room only). */
create function public.room_voice_asks_gone() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.room_voice_asks where room_id = new.id;
  return null;
end
$$;
revoke all on function public.room_voice_asks_gone() from public, anon, authenticated;
create trigger room_voice_asks_gone
  after update of closed_at on public.room_log
  for each row when (new.closed_at is not null and old.closed_at is null)
  execute function public.room_voice_asks_gone();

/** This child may talk in this room: consent to the wording in use, and a parent's yes. Internal. */
create function public.room_voice_approved(p_room uuid, p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_build_voice_consent(p_learner)
     and exists (select 1 from public.room_voice_asks a
                  where a.room_id = p_room and a.learner_id = p_learner and a.yes)
$$;
revoke all on function public.room_voice_approved(uuid, uuid) from public, anon, authenticated;

/**
 * The rooms service: a child in the room tapped Ask to talk. Says where the request stands:
 * yes, no, waiting (a parent was asked), consent (no parent consent to the wording in use),
 * children (children's voice is off), school (the school switched it off), closed. A new request,
 * or one that expired unanswered, sends each of the child's parents an inbox message.
 */
create function public.room_voice_ask(p_room uuid, p_learner uuid) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.room_log;
  a public.room_voice_asks;
begin
  select * into r from public.room_log where id = p_room and closed_at is null;
  if r.id is null or r.circle_kind = 'staff'
     or exists (select 1 from public.organisations o
                 where o.id = r.organisation_id and o.kind::text = 'family') then
    return jsonb_build_object('state', 'closed');
  end if;
  if not public.children_voice_on() then
    return jsonb_build_object('state', 'children');
  end if;
  if exists (select 1 from public.organisations o
              where o.id = r.organisation_id and o.children_voice_off) then
    return jsonb_build_object('state', 'school');
  end if;
  if not public.has_build_voice_consent(p_learner) then
    return jsonb_build_object('state', 'consent');
  end if;
  select * into a from public.room_voice_asks where room_id = p_room and learner_id = p_learner;
  if a.room_id is not null and (a.yes is not null or a.expires_at > now()) then
    return jsonb_build_object('state',
      case when a.yes then 'yes' when a.yes is not null then 'no' else 'waiting' end,
      'expires_at', a.expires_at);
  end if;
  insert into public.room_voice_asks (room_id, learner_id, asked_at, expires_at)
  values (p_room, p_learner, now(), now() + interval '30 minutes')
  on conflict (room_id, learner_id) do update
    set asked_at = excluded.asked_at, expires_at = excluded.expires_at
  returning * into a;
  insert into public.parent_messages (user_id, kind, learner_id, body, language)
  select g.user_id, 'room_voice'::text::public.parent_message_kind, p_learner, 'Build together', 'en'
    from public.learner_guardians g where g.learner_id = p_learner;
  return jsonb_build_object('state', 'waiting', 'expires_at', a.expires_at);
end
$$;
revoke all on function public.room_voice_ask(uuid, uuid) from public, anon, authenticated;
grant execute on function public.room_voice_ask(uuid, uuid) to service_role;

/** A parent answers their own child's request: Yes or No, for this room only. Audited. */
create function public.answer_room_voice_ask(p_room uuid, p_learner uuid, p_yes boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  a public.room_voice_asks;
begin
  if not public.is_guardian(p_learner) then
    raise exception 'only the child''s parent or guardian can answer' using errcode = '42501';
  end if;
  select * into a from public.room_voice_asks
   where room_id = p_room and learner_id = p_learner for update;
  if a.room_id is null
     or not exists (select 1 from public.room_log r where r.id = p_room and r.closed_at is null) then
    raise exception 'this room has closed' using errcode = '22023';
  end if;
  if a.yes is not null then
    raise exception 'already answered for this room' using errcode = '22023';
  end if;
  if a.expires_at <= now() then
    raise exception 'this request has expired: your child can ask again' using errcode = '22023';
  end if;
  update public.room_voice_asks
     set yes = coalesce(p_yes, false), answered_by = v_user, answered_at = now()
   where room_id = p_room and learner_id = p_learner;
  perform public.write_audit('rooms.voice_ask', 'room_log:' || p_room,
    null, jsonb_build_object('learner', p_learner, 'yes', coalesce(p_yes, false)), null);
end
$$;
revoke all on function public.answer_room_voice_ask(uuid, uuid, boolean) from public, anon;
grant execute on function public.answer_room_voice_ask(uuid, uuid, boolean) to authenticated;

/** The parent's open requests from their children, newest first, for the inbox's Yes and No. */
create function public.my_room_voice_asks()
returns table (room uuid, learner_id uuid, nickname text, asked_at timestamptz,
  expires_at timestamptz, yes boolean)
language sql stable security definer
set search_path = ''
as $$
  select a.room_id, a.learner_id, l.nickname, a.asked_at, a.expires_at, a.yes
    from public.room_voice_asks a
    join public.learner_guardians g on g.learner_id = a.learner_id
                                   and g.user_id = public.current_adult()
    join public.learners l on l.id = a.learner_id
    join public.room_log r on r.id = a.room_id and r.closed_at is null
   where a.yes is not null or a.expires_at > now()
   order by a.asked_at desc
$$;
revoke all on function public.my_room_voice_asks() from public, anon;
grant execute on function public.my_room_voice_asks() to authenticated;

/**
 * BT-25: a parent asks to listen. The reply is which of their own children belong to the room's
 * group, while children's voice may be on there; the rooms service lets them listen (muted) only
 * while one of those children is in the room, and everyone there sees "A parent is listening".
 */
create function public.room_voice_listen(p_room uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  r public.room_log;
  v_children uuid[];
begin
  select * into r from public.room_log where id = p_room and closed_at is null;
  if r.id is null or r.circle_kind = 'staff'
     or exists (select 1 from public.organisations o
                 where o.id = r.organisation_id and (o.kind::text = 'family' or o.children_voice_off))
     or not public.children_voice_on() then
    raise exception 'you can''t listen in this room' using errcode = '42501';
  end if;
  select coalesce(array_agg(g.learner_id), '{}') into v_children
    from public.learner_guardians g
    join public.room_circle_learners(r.circle_kind, r.circle_id) cl on cl.learner_id = g.learner_id
   where g.user_id = v_user;
  if cardinality(v_children) = 0 then
    raise exception 'you can listen only where your own child is' using errcode = '42501';
  end if;
  return jsonb_build_object('user', v_user, 'children', to_jsonb(v_children));
end
$$;
revoke all on function public.room_voice_listen(uuid) from public, anon;
grant execute on function public.room_voice_listen(uuid) to authenticated;

/**
 * BT-28: a school, club or foundation's admin switches children's voice off (or back on) for all
 * of its classes. It has no approval or listening role. Audited.
 */
create function public.set_children_voice_off(p_org uuid, p_off boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before boolean;
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin can do this' using errcode = '42501';
  end if;
  select children_voice_off into v_before from public.organisations where id = p_org;
  update public.organisations set children_voice_off = coalesce(p_off, true) where id = p_org;
  perform public.write_audit('rooms.children_voice_off', 'organisations:' || p_org,
    jsonb_build_object('off', v_before), jsonb_build_object('off', coalesce(p_off, true)), null);
end
$$;
revoke all on function public.set_children_voice_off(uuid, boolean) from public, anon;
grant execute on function public.set_children_voice_off(uuid, boolean) to authenticated;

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
  v_approved uuid[];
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
    -- Children in a class or team room (BT-D2): the room may have voice; each child talks only
    -- once their own parent said yes for this room (approved). The teacher has no part (BT-24).
    v_children := true;
    v_day_cap := public.module_limit_value('build_together_voice.child_minutes_day');
    if not public.children_voice_on() then
      v_why := 'children';
    elsif exists (select 1 from public.organisations o
                   where o.id = r.organisation_id and o.children_voice_off) then
      v_why := 'school';
    elsif exists (
        select 1 from unnest(v_adults) a
         where a not in (select user_id from public.room_circle_adults(r.circle_kind, r.circle_id))) then
      v_why := 'closed';
    else
      select coalesce(array_agg(distinct l), '{}') into v_approved
        from unnest(v_learners) l
       where public.room_voice_approved(p_room, l)
         and not exists (
           select 1 from public.room_voice_child_days d
            where d.learner_id = l
              and d.day = (now() at time zone 'Africa/Johannesburg')::date
              and d.minutes >= v_day_cap);
    end if;
  end if;
  if v_why is null and r.voice_minutes >= v_max then
    v_why := 'time';
  end if;
  return jsonb_build_object('allowed', v_why is null, 'why', v_why, 'max_minutes', v_max,
    'used_minutes', r.voice_minutes, 'children', v_children)
    || case when v_children
            then jsonb_build_object('approved', to_jsonb(coalesce(v_approved, '{}')))
            else '{}'::jsonb end;
end
$$;
