-- Sign-in without a card, part 1 (access and profile AP-12; AP-c1): every learner from Grade 3
-- has a robot name, a word and four digits (e.g. Rhino-4721), given when the learner is added and
-- when they move up into Grade 3. With it and the picture PIN they sign in on any phone, without
-- a class code or a printed card (the class code, nickname list and QR card stay as backups).
--
-- The robot name is not a secret (the picture PIN is), but it is never shown publicly: only the
-- learner, their parents and guardians, and the staff who already see the learner can read it,
-- through the functions below; app roles get no column grant. The sign-in service looks a learner
-- up by it only when the learner may sign in at all (the record consent, and a parent or guardian
-- whose account is not locked, as for the class roster). Grades R to 2 get a picture name instead
-- (AP-c2). Names are compared without case.

alter table public.learners add column robot_name text
  check (robot_name is null or robot_name ~ '^[A-Z][a-z]{2,11}-[0-9]{4}$');
create unique index learners_robot_name on public.learners (lower(robot_name));

/** The words a robot name is made from: animals from home, easy to say and spell. */
create function public.robot_name_words() returns text[]
language sql immutable
set search_path = ''
as $$
  select array['Rhino', 'Zebra', 'Kudu', 'Eland', 'Gecko', 'Heron', 'Otter', 'Ibis', 'Falcon',
    'Eagle', 'Crane', 'Hippo', 'Lion', 'Impala', 'Springbok', 'Meerkat', 'Giraffe', 'Turtle',
    'Penguin', 'Dolphin', 'Whale', 'Oryx', 'Nyala', 'Gazelle', 'Robin', 'Hornbill', 'Weaver',
    'Sunbird', 'Cheetah', 'Leopard', 'Buffalo', 'Badger', 'Tortoise', 'Owl', 'Kingfisher',
    'Pangolin', 'Duiker', 'Seal', 'Bushbuck', 'Elephant']
$$;

/** A robot name no learner has yet. */
create function public.new_robot_name() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  w text[] := public.robot_name_words();
  v text;
begin
  loop
    v := w[1 + floor(random() * cardinality(w))::int] || '-'
      || lpad(floor(random() * 10000)::int::text, 4, '0');
    exit when not exists (select 1 from public.learners where lower(robot_name) = lower(v));
  end loop;
  return v;
end
$$;
revoke all on function public.new_robot_name() from public, anon, authenticated;

/** Grade 3 and up get a robot name when added or moved up; it never changes after that. */
create function public.learners_robot_name() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.robot_name is null and new.grade >= 3 then
    new.robot_name := public.new_robot_name();
  end if;
  return new;
end
$$;
create trigger learners_robot_name before insert or update of grade on public.learners
  for each row execute function public.learners_robot_name();

-- Learners already in Grade 3 and up.
do $$
declare
  r record;
begin
  for r in select id from public.learners where grade >= 3 and robot_name is null loop
    update public.learners set robot_name = public.new_robot_name() where id = r.id;
  end loop;
end
$$;

/** The signed-in learner's own robot name (shown on their own page only). */
create function public.my_robot_name() returns text
language sql stable security definer
set search_path = ''
as $$
  select robot_name from public.learners where id = public.current_learner()
$$;
revoke all on function public.my_robot_name() from public, anon;
grant execute on function public.my_robot_name() to authenticated;

/** A learner's robot name, for their parents and guardians and the staff who see them. */
create function public.learner_robot_name(p_learner uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not (public.is_guardian(p_learner) or public.staff_sees_learner(p_learner)) then
    raise exception 'only the learner''s teacher, coach or parent sees that' using errcode = '42501';
  end if;
  return (select robot_name from public.learners where id = p_learner);
end
$$;
revoke all on function public.learner_robot_name(uuid) from public, anon;
grant execute on function public.learner_robot_name(uuid) to authenticated;

/** A parent's or guardian's own children's robot names (Grade R to 2 have none yet). */
create function public.my_children_robot_names()
returns table (learner_id uuid, robot_name text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  return query
    select l.id, l.robot_name
      from public.learner_guardians g join public.learners l on l.id = g.learner_id
     where g.user_id = public.current_adult() and l.robot_name is not null;
end
$$;
revoke all on function public.my_children_robot_names() from public, anon;
grant execute on function public.my_children_robot_names() to authenticated;

/**
 * For the sign-in service: the learner with this robot name, if they may sign in now (the record
 * consent and a parent or guardian not locked), with what is needed to check the PIN.
 */
create function public.learner_for_robot_sign_in(p_robot_name text)
returns table (learner_id uuid, nickname text, avatar text, pin_hash text,
  locked_until timestamptz, session_version int)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.nickname, l.avatar, l.pin_hash, l.locked_until, l.session_version
    from public.learners l
   where lower(l.robot_name) = lower(btrim(p_robot_name))
     and public.has_consent(l.id, 'record')
     and exists (select 1 from public.learner_guardians g
                   left join public.adults a on a.user_id = g.user_id
                  where g.learner_id = l.id
                    and (a.locked_until is null or a.locked_until <= now()))
$$;
revoke all on function public.learner_for_robot_sign_in(text) from public, anon, authenticated;
grant execute on function public.learner_for_robot_sign_in(text) to service_role;
