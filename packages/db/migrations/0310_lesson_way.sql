-- Learn your way LW-a3 (docs/specs/learn-your-way.md LW-2, LW-3, LW-17): the learning style
-- setting on each profile (*I follow school grades* or *I learn at my own pace*), and the default
-- way into lessons for whoever is signed in. A setting, not a profile fact: no new personal data,
-- deleted with the account (spec §10).
--
-- Defaults (LW-3): a learner in a school class opens on For School; any other learner (a family,
-- a club, on their own) and an adult who is not on a school's staff open on For You; a school's
-- staff (teachers) see both buttons until they choose (null).

create table public.lesson_way_settings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete cascade,
  learner_id uuid unique references public.learners (id) on delete cascade,
  way text not null check (way in ('school', 'you')),
  updated_at timestamptz not null default now(),
  check ((user_id is null) <> (learner_id is null))
);
alter table public.lesson_way_settings enable row level security;
revoke all on public.lesson_way_settings from public, anon, authenticated;

/** The signed-in person's way into lessons: their own choice, and the default for them (LW-3). */
create function public.my_lesson_way() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
begin
  if v_learner is not null then
    return jsonb_build_object(
      'chosen', (select s.way from public.lesson_way_settings s where s.learner_id = v_learner),
      'default', case when exists (
          select 1 from public.class_learners cl
            join public.classes c on c.id = cl.class_id
            join public.organisations o on o.id = c.organisation_id
           where cl.learner_id = v_learner and o.kind::text = 'school')
        then 'school' else 'you' end);
  end if;
  if v_adult is not null then
    return jsonb_build_object(
      'chosen', (select s.way from public.lesson_way_settings s where s.user_id = v_adult),
      'default', case when exists (
          select 1 from public.organisation_staff st
            join public.organisations o on o.id = st.organisation_id
           where st.user_id = v_adult and o.kind::text = 'school')
        then null else 'you' end);
  end if;
  return jsonb_build_object('chosen', null, 'default', null);
end
$$;

/** Set the learning style (LW-17): it sets the default view, and can be changed at any time. */
create function public.set_my_lesson_way(p_way text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
begin
  if p_way is null or p_way not in ('school', 'you') then
    raise exception 'the way is school or you' using errcode = '22023';
  end if;
  if v_learner is not null then
    insert into public.lesson_way_settings (learner_id, way) values (v_learner, p_way)
    on conflict (learner_id) do update set way = excluded.way, updated_at = now();
  elsif v_adult is not null then
    insert into public.lesson_way_settings (user_id, way) values (v_adult, p_way)
    on conflict (user_id) do update set way = excluded.way, updated_at = now();
  else
    raise exception 'sign in to keep your learning style' using errcode = '42501';
  end if;
end
$$;

revoke all on function public.my_lesson_way(), public.set_my_lesson_way(text) from public, anon;
grant execute on function public.my_lesson_way(), public.set_my_lesson_way(text) to authenticated;
