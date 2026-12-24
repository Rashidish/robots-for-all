-- Access and profile AP-c4 (docs/specs/access-and-profile.md AP-16): *I forgot*. A learner who
-- can't remember their picture PIN taps *I forgot* on the sign-in screen; each parent (in their
-- inbox) and each teacher or coach of the learner's classes (in the staff inbox) gets one notice
-- with a one-tap *Reset*, so the child need not find them.
--   * The learner sign-in service (apps/signin) finds the learner as it does for a sign-in (class
--     code and nickname, robot name or picture name), rate-limited the same way, and calls
--     forgot_learner_pin. It answers the phone the same whether or not anyone was found.
--   * One ask at a time: while an ask is open, tapping again sends nothing; after 24 hours a new
--     tap asks again. An ask closes when an adult resets the PIN (from a notice or the class
--     sign-in list) or the learner signs in with their PIN after all. Asks older than 7 days are
--     no longer offered for a reset and go after 30.
--   * A reset is the existing reset_learner_pin (the learner chooses new pictures with the class
--     code next time): only the learner's parents and the staff who see them may do it.
--   * The notices name only the nickname (and, for staff, the class). Teachers' notices are capped
--     at 20 a day each. Nothing about the phone is kept.
-- Public class.

alter type public.parent_message_kind add value if not exists 'pin_forgotten';

create table public.pin_reset_asks (
  id bigint generated always as identity primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  asked_at timestamptz not null default now(),
  closed_at timestamptz,
  -- reset: an adult reset the PIN; remembered: the learner signed in with it after all.
  closed_how text check (closed_how in ('reset', 'remembered')),
  check ((closed_at is null) = (closed_how is null))
);
create index pin_reset_asks_learner on public.pin_reset_asks (learner_id, asked_at desc);
alter table public.pin_reset_asks enable row level security;
revoke all on public.pin_reset_asks from public, anon, authenticated;

alter table public.parent_messages
  add column pin_ask_id bigint references public.pin_reset_asks (id) on delete cascade;

alter table public.staff_messages drop constraint staff_messages_kind_check;
alter table public.staff_messages
  add constraint staff_messages_kind_check check (kind in ('running_low', 'pin_forgotten'));
alter table public.staff_messages
  add column pin_ask_id bigint references public.pin_reset_asks (id) on delete cascade,
  add column class_id uuid references public.classes (id) on delete cascade,
  add constraint staff_messages_pin_ask check (kind <> 'pin_forgotten' or pin_ask_id is not null);

/** An ask can still be answered with a reset: open, and asked in the last 7 days. */
create function public.pin_ask_open(p_ask bigint) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.pin_reset_asks a
                  where a.id = p_ask and a.closed_at is null
                    and a.asked_at > now() - interval '7 days')
$$;
revoke all on function public.pin_ask_open(bigint) from public, anon, authenticated;

/** Close the learner's open asks (internal). */
create function public.close_pin_asks(p_learner uuid, p_how text) returns void
language sql security definer
set search_path = ''
as $$
  update public.pin_reset_asks set closed_at = now(), closed_how = p_how
   where learner_id = p_learner and closed_at is null
$$;
revoke all on function public.close_pin_asks(uuid, text) from public, anon, authenticated;

/**
 * The sign-in service: the learner tapped *I forgot* (service role only). Returns true when the
 * parents and teachers were told; false when there is nothing to reset (no PIN yet) or an ask
 * from the last 24 hours is still open.
 */
create function public.forgot_learner_pin(p_learner uuid) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.learners;
  v_ask bigint;
begin
  select * into v from public.learners where id = p_learner for update;
  if not found or v.pin_hash is null then return false; end if;
  if exists (select 1 from public.pin_reset_asks a
              where a.learner_id = p_learner and a.closed_at is null
                and a.asked_at > now() - interval '24 hours') then
    return false;
  end if;
  -- An older open ask is replaced by the new one.
  update public.pin_reset_asks set closed_at = now(), closed_how = 'remembered'
   where learner_id = p_learner and closed_at is null;
  delete from public.pin_reset_asks
   where learner_id = p_learner and asked_at < now() - interval '30 days';
  insert into public.pin_reset_asks (learner_id) values (p_learner) returning id into v_ask;
  insert into public.parent_messages (user_id, kind, learner_id, body, language, pin_ask_id)
  select g.user_id, 'pin_forgotten', p_learner,
         left(v.nickname || ' can''t remember their picture PIN. Tap Reset so they can choose new '
           || 'pictures.', 300),
         'en', v_ask
    from public.learner_guardians g
   where g.learner_id = p_learner;
  insert into public.staff_messages (user_id, organisation_id, kind, pin_ask_id, class_id)
  select distinct on (s.user_id) s.user_id, c.organisation_id, 'pin_forgotten', v_ask, c.id
    from public.class_learners cl
    join public.classes c on c.id = cl.class_id
    join public.class_staff s on s.class_id = cl.class_id
   where cl.learner_id = p_learner
     and public.has_consent(p_learner, 'record') and public.has_consent(p_learner, 'class', c.id)
     and (select count(*) from public.staff_messages m
           where m.user_id = s.user_id and m.kind = 'pin_forgotten'
             and m.at > now() - interval '1 day') < 20
   order by s.user_id, c.name;
  return true;
end
$$;
revoke all on function public.forgot_learner_pin(uuid) from public, anon, authenticated;
grant execute on function public.forgot_learner_pin(uuid) to service_role;

/** A teacher, coach or parent resets a forgotten PIN (0010); now it also closes open asks. */
create or replace function public.reset_learner_pin(p_learner uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not (public.is_guardian(p_learner) or public.staff_sees_learner(p_learner)) then
    raise exception 'only the learner''s teacher, coach or parent can reset the PIN' using errcode = '42501';
  end if;
  update public.learners set pin_hash = null, pin_failures = 0, locked_until = null where id = p_learner;
  perform public.close_pin_asks(p_learner, 'reset');
end
$$;

/**
 * The one-tap *Reset* in a notice: resets the PIN of the ask's learner while the ask is open.
 * Returns false when the ask is already closed (reset by someone else, or remembered), so a second
 * tap never wipes pictures the learner has just chosen.
 */
create function public.reset_pin_for_ask(p_ask bigint) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid;
begin
  perform public.require_adult();
  select learner_id into v_learner from public.pin_reset_asks where id = p_ask for update;
  if v_learner is null then
    raise exception 'no such ask' using errcode = '22023';
  end if;
  if not (public.is_guardian(v_learner) or public.staff_sees_learner(v_learner)) then
    raise exception 'only the learner''s teacher, coach or parent can reset the PIN' using errcode = '42501';
  end if;
  if not public.pin_ask_open(p_ask) then return false; end if;
  perform public.reset_learner_pin(v_learner);
  return true;
end
$$;
revoke all on function public.reset_pin_for_ask(bigint) from public, anon;
grant execute on function public.reset_pin_for_ask(bigint) to authenticated;

/** Records a PIN attempt (0413): a right PIN also closes an open *I forgot* (remembered). */
create or replace function public.record_pin_attempt(p_learner uuid, p_ok boolean) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_locked timestamptz;
begin
  select locked_until into v_locked from public.learners where id = p_learner for update;
  if v_locked is not null and v_locked > now() then return false; end if;
  if p_ok then
    update public.learners set pin_failures = 0, locked_until = null where id = p_learner;
    perform public.close_pin_asks(p_learner, 'remembered');
    return true;
  end if;
  update public.learners
     set pin_failures = pin_failures + 1,
         locked_until = case when pin_failures + 1 >= 5 then now() + interval '5 minutes' end
   where id = p_learner;
  perform public.count_learner_sign_in_failure();
  return false;
end
$$;

/** The parent's inbox (0062), with pin_ask: the open *I forgot* ask a Reset button answers. */
drop function public.my_parent_messages();
create function public.my_parent_messages()
returns table (
  id uuid, kind public.parent_message_kind, nickname text, lesson_id text, body text,
  language text, created_at timestamptz, reply public.parent_reply, teacher_told boolean,
  can_reply boolean, can_tell_teacher boolean, pin_ask bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_latest uuid;
begin
  select m.id into v_latest from public.parent_messages m
   where m.user_id = v_user and m.kind = 'question'
   order by m.created_at desc, m.id desc limit 1;
  return query
  select m.id, m.kind, l.nickname, m.lesson_id, m.body, m.language, m.created_at, m.reply,
         m.teacher_told_at is not null,
         m.id = v_latest,
         m.id = v_latest and m.reply = 'help' and m.teacher_told_at is null
           and exists (select 1 from public.class_learners cl where cl.learner_id = m.learner_id),
         case when m.pin_ask_id is not null and public.pin_ask_open(m.pin_ask_id)
              then m.pin_ask_id end
    from public.parent_messages m
    left join public.learners l on l.id = m.learner_id
   where m.user_id = v_user
   order by m.created_at desc, m.id desc
   limit 20;
end
$$;
revoke all on function public.my_parent_messages() from public, anon;
grant execute on function public.my_parent_messages() to authenticated;

/**
 * The staff inbox (0389), with *I forgot* notices: the learner's nickname and class, open while
 * the ask is (pin_ask then names it for the Reset button), shown while the adult still sees the
 * learner. Running-low alerts as before.
 */
create or replace function public.my_staff_messages() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_me uuid := public.require_adult();
begin
  return jsonb_build_object(
    'staff', exists (select 1 from public.organisation_staff s where s.user_id = v_me)
             or exists (select 1 from public.class_staff s where s.user_id = v_me),
    'messages', coalesce((
      select jsonb_agg(x.r order by (x.r ->> 'at') desc)
        from (
          select y.r from (
            select jsonb_build_object(
                     'id', m.id, 'kind', m.kind, 'at', m.at, 'read', m.read_at is not null,
                     'organisation', o.name, 'organisation_id', o.id,
                     'item', jsonb_build_object('kind', i.kind, 'part', i.part, 'name', i.name,
                               'place', i.place, 'quantity', i.quantity),
                     'reorder_level', a.reorder_level,
                     'done', a.seen_at is not null or not i.low_alerted) as r, m.at
              from public.staff_messages m
              join public.organisations o on o.id = m.organisation_id
              join public.inventory_alerts a on a.id = m.alert_id
              join public.inventory_items i on i.id = a.item_id
             where m.user_id = v_me and m.kind = 'running_low'
               and m.at > now() - interval '90 days'
               and exists (select 1 from public.organisation_staff s
                            where s.organisation_id = m.organisation_id and s.user_id = v_me
                              and s.role = 'admin')
               and public.module_on('inventory', m.organisation_id)
            union all
            select jsonb_build_object(
                     'id', m.id, 'kind', m.kind, 'at', m.at, 'read', m.read_at is not null,
                     'organisation', o.name, 'organisation_id', o.id,
                     'nickname', l.nickname, 'class', c.name,
                     'pin_ask', case when public.pin_ask_open(m.pin_ask_id) then m.pin_ask_id end,
                     'done', not public.pin_ask_open(m.pin_ask_id)) as r, m.at
              from public.staff_messages m
              join public.organisations o on o.id = m.organisation_id
              join public.pin_reset_asks k on k.id = m.pin_ask_id
              join public.learners l on l.id = k.learner_id
              left join public.classes c on c.id = m.class_id
             where m.user_id = v_me and m.kind = 'pin_forgotten'
               and m.at > now() - interval '90 days'
               and public.staff_sees_learner(k.learner_id)
          ) y
          order by y.at desc
          limit 100) as x), '[]'::jsonb));
end
$$;
