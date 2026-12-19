-- Learn your way LW-b2 (docs/specs/learn-your-way.md LW-10): *Where should I start?* keeps only
-- its suggested level and the kit choice on the profile (spec §10: the age band and the other
-- answers are never stored). Settings, not profile facts, on the same row as the learning style;
-- a quiz before any choice of way leaves the way empty.

alter table public.lesson_way_settings alter column way drop not null;
alter table public.lesson_way_settings
  add column start_level text
    check (start_level in ('explorer', 'builder', 'maker', 'innovator', 'entrepreneur')),
  add column kit text check (kit in ('cardboard', 'phone', 'microbit', 'motor'));

/** The signed-in person's way into lessons, its default (LW-3), and their quiz level and kit. */
create or replace function public.my_lesson_way() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_row public.lesson_way_settings;
begin
  if v_learner is not null then
    select * into v_row from public.lesson_way_settings s where s.learner_id = v_learner;
    return jsonb_build_object(
      'chosen', v_row.way,
      'level', v_row.start_level,
      'kit', v_row.kit,
      'default', case when exists (
          select 1 from public.class_learners cl
            join public.classes c on c.id = cl.class_id
            join public.organisations o on o.id = c.organisation_id
           where cl.learner_id = v_learner and o.kind::text = 'school')
        then 'school' else 'you' end);
  end if;
  if v_adult is not null then
    select * into v_row from public.lesson_way_settings s where s.user_id = v_adult;
    return jsonb_build_object(
      'chosen', v_row.way,
      'level', v_row.start_level,
      'kit', v_row.kit,
      'default', case when exists (
          select 1 from public.organisation_staff st
            join public.organisations o on o.id = st.organisation_id
           where st.user_id = v_adult and o.kind::text = 'school')
        then null else 'you' end);
  end if;
  return jsonb_build_object('chosen', null, 'default', null, 'level', null, 'kit', null);
end
$$;

/** Keep the start quiz's suggested level and kit (LW-10); nothing else from the quiz. */
create function public.set_my_start(p_level text, p_kit text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
begin
  if p_level is null or p_level not in ('explorer', 'builder', 'maker', 'innovator', 'entrepreneur')
  then
    raise exception 'unknown level' using errcode = '22023';
  end if;
  if p_kit is null or p_kit not in ('cardboard', 'phone', 'microbit', 'motor') then
    raise exception 'unknown kit' using errcode = '22023';
  end if;
  if v_learner is not null then
    insert into public.lesson_way_settings (learner_id, start_level, kit)
    values (v_learner, p_level, p_kit)
    on conflict (learner_id) do update
      set start_level = excluded.start_level, kit = excluded.kit, updated_at = now();
  elsif v_adult is not null then
    insert into public.lesson_way_settings (user_id, start_level, kit)
    values (v_adult, p_level, p_kit)
    on conflict (user_id) do update
      set start_level = excluded.start_level, kit = excluded.kit, updated_at = now();
  else
    raise exception 'sign in to keep where you start' using errcode = '42501';
  end if;
end
$$;

revoke all on function public.set_my_start(text, text) from public, anon;
grant execute on function public.set_my_start(text, text) to authenticated;
