-- Sign-in without a card, part 2 (access and profile AP-12; AP-c2): a Junior learner (Grades R to 2)
-- has a picture name, two pictures and four number tiles (stored as e.g. lion-frog-4721), so a
-- child who can't read yet signs in on any phone with it and the picture PIN. Every Junior learner
-- gets one when added (and learners already in Grades R to 2 got one); a parent or guardian, or the
-- staff who see the learner, can choose the two pictures once with the child (the number tiles stay
-- unless that pair and number are taken). It stays when the learner moves up and gets a robot name.
--
-- Like the robot name it is never shown publicly: only the learner's parents and guardians and the
-- staff who see the learner can read it, through the functions below; app roles get no column
-- grant. The sign-in service looks a learner up by it only when the learner may sign in at all.

alter table public.learners add column picture_name text
  check (picture_name is null or picture_name ~ '^[a-z]{2,10}-[a-z]{2,10}-[0-9]{4}$');
create unique index learners_picture_name on public.learners (picture_name);

/** The pictures a picture name is made from (ids the site draws; not the PIN pictures). */
create function public.picture_name_pictures() returns text[]
language sql immutable
set search_path = ''
as $$
  select array['lion', 'elephant', 'giraffe', 'zebra', 'monkey', 'frog', 'turtle', 'penguin',
    'owl', 'butterfly', 'dog', 'snail']
$$;

/** A picture name no learner has yet, with these two pictures if given. */
create function public.new_picture_name(p_first text default null, p_second text default null)
returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  w text[] := public.picture_name_pictures();
  v text;
  tries int := 0;
begin
  loop
    tries := tries + 1;
    if tries > 200 then
      raise exception 'no free picture name with those pictures' using errcode = '23505';
    end if;
    v := coalesce(p_first, w[1 + floor(random() * cardinality(w))::int]) || '-'
      || coalesce(p_second, w[1 + floor(random() * cardinality(w))::int]) || '-'
      || lpad(floor(random() * 10000)::int::text, 4, '0');
    exit when not exists (select 1 from public.learners where picture_name = v);
  end loop;
  return v;
end
$$;
revoke all on function public.new_picture_name(text, text) from public, anon, authenticated;

/** Grades R to 2 get a picture name when added or moved; it stays after that. */
create function public.learners_picture_name() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.picture_name is null and new.grade < 3 then
    new.picture_name := public.new_picture_name();
  end if;
  return new;
end
$$;
create trigger learners_picture_name before insert or update of grade on public.learners
  for each row execute function public.learners_picture_name();

-- Learners already in Grades R to 2.
do $$
declare
  r record;
begin
  for r in select id from public.learners where grade < 3 and picture_name is null loop
    update public.learners set picture_name = public.new_picture_name() where id = r.id;
  end loop;
end
$$;

/** Who may read or choose a learner's picture name: their parents and the staff who see them. */
create function public.require_sees_learner(p_learner uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not (public.is_guardian(p_learner) or public.staff_sees_learner(p_learner)) then
    raise exception 'only the learner''s teacher, coach or parent sees that' using errcode = '42501';
  end if;
end
$$;
revoke all on function public.require_sees_learner(uuid) from public, anon, authenticated;

/** A learner's picture name, for their parents and guardians and the staff who see them. */
create function public.learner_picture_name(p_learner uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_sees_learner(p_learner);
  return (select picture_name from public.learners where id = p_learner);
end
$$;
revoke all on function public.learner_picture_name(uuid) from public, anon;
grant execute on function public.learner_picture_name(uuid) to authenticated;

/** A parent's or guardian's own children's picture names. */
create function public.my_children_picture_names()
returns table (learner_id uuid, picture_name text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  return query
    select l.id, l.picture_name
      from public.learner_guardians g join public.learners l on l.id = g.learner_id
     where g.user_id = public.current_adult() and l.picture_name is not null;
end
$$;
revoke all on function public.my_children_picture_names() from public, anon;
grant execute on function public.my_children_picture_names() to authenticated;

/**
 * The two pictures, chosen with the child by a parent or guardian or the staff who see them. The
 * number tiles stay unless that pair and number are taken; returns the new picture name.
 */
create function public.set_picture_name(p_learner uuid, p_first text, p_second text)
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  old text;
  v text;
begin
  perform public.require_sees_learner(p_learner);
  if not (p_first = any(public.picture_name_pictures())
          and p_second = any(public.picture_name_pictures())) then
    raise exception 'choose two of the pictures' using errcode = '22023';
  end if;
  select picture_name into old from public.learners where id = p_learner for update;
  if old is null then
    raise exception 'only Junior learners have a picture name' using errcode = '22023';
  end if;
  v := p_first || '-' || p_second || '-' || right(old, 4);
  if v = old then
    return old;
  end if;
  if exists (select 1 from public.learners where picture_name = v) then
    v := public.new_picture_name(p_first, p_second);
  end if;
  update public.learners set picture_name = v where id = p_learner;
  perform public.write_audit('learner.picture_name', p_learner::text,
    jsonb_build_object('picture_name', old), jsonb_build_object('picture_name', v), null);
  return v;
end
$$;
revoke all on function public.set_picture_name(uuid, text, text) from public, anon;
grant execute on function public.set_picture_name(uuid, text, text) to authenticated;

/**
 * For the sign-in service: the learner with this picture name, if they may sign in now (the record
 * consent and a parent or guardian not locked), with what is needed to check the PIN.
 */
create function public.learner_for_picture_sign_in(p_picture_name text)
returns table (learner_id uuid, nickname text, avatar text, pin_hash text,
  locked_until timestamptz, session_version int)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.nickname, l.avatar, l.pin_hash, l.locked_until, l.session_version
    from public.learners l
   where l.picture_name = lower(btrim(p_picture_name))
     and public.has_consent(l.id, 'record')
     and exists (select 1 from public.learner_guardians g
                   left join public.adults a on a.user_id = g.user_id
                  where g.learner_id = l.id
                    and (a.locked_until is null or a.locked_until <= now()))
$$;
revoke all on function public.learner_for_picture_sign_in(text) from public, anon, authenticated;
grant execute on function public.learner_for_picture_sign_in(text) to service_role;
