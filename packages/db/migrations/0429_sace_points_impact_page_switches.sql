-- Modules MOD-g4r and MOD-g4s (docs/specs/modules.md §5.8): two more sub-switches in the module
-- register's mirror (migration 0187), each with its site switch (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same).
--
-- MOD-g4r, SACE PD points (teacher PD PD-8, PD-9; migrations 0044, 0046), a sub-switch of the
-- teacher courses module, site switch sace_points:
--   * Read for the platform: a teacher's course is their own, not an organisation's.
--   * Off, the database takes no new or replaced SACE number (the certificate service's
--     save_sace_number fails, so the course page's form, hidden anyway, can't save one), and the
--     monthly SACE export gives no rows, so no PD points are reported. Numbers already saved stay
--     the teacher's: they can still remove theirs, and switching it on again reports as before.
--
-- MOD-g4s, the public impact page /impact/ (impact reporting IR-6), a sub-switch of the impact
-- reports module, site switch impact_page. The page is static, built from a reviewed snapshot,
-- so the site switch does the work and the database only mirrors it; reports stay.

insert into public.module_subs (id, module, feature) values
  ('teacher_courses.sace_points', 'teacher_courses', 'sace_points'),
  ('impact_reports.public_page', 'impact_reports', 'impact_page');

/** Refuses a new or replaced SACE number while SACE PD points are off. */
create function public.sace_points_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.module_sub_on('teacher_courses.sace_points') then
    raise exception 'SACE PD points are switched off for now' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger sace_points_guard before insert or update on public.teacher_sace_numbers
  for each row execute function public.sace_points_guard();

revoke all on function public.sace_points_guard() from public, anon, authenticated;

/**
 * The SACE export (PD-9, migration 0046), now giving no rows while SACE PD points are off. Still
 * audited with the days and the number of rows (0 while off), never the numbers.
 */
create or replace function public.sace_export_rows(p_from date, p_to date)
returns table (holder_id uuid, number bytea, key_version int, course_id text, completed_on date)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_count int;
  v_on boolean := public.module_sub_on('teacher_courses.sace_points');
begin
  perform public.require_pd_manager();
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 92 then
    raise exception 'choose up to three months, start day first' using errcode = '22023';
  end if;
  if v_on then
    select count(*) into v_count
      from public.certificate_codes c
      join public.teacher_sace_numbers s on s.user_id = c.holder_id
     where c.course_id is not null and c.issued_on between p_from and p_to;
  else
    v_count := 0;
  end if;
  perform public.write_audit('courses.sace_export', 'sace_export', null,
    jsonb_build_object('from', p_from, 'to', p_to, 'rows', v_count, 'switched_off', not v_on),
    null);
  if not v_on then return; end if;
  return query
  select c.holder_id, s.sace_number, s.key_version, c.course_id, c.issued_on
    from public.certificate_codes c
    join public.teacher_sace_numbers s on s.user_id = c.holder_id
   where c.course_id is not null and c.issued_on between p_from and p_to
   order by c.issued_on, c.course_id;
end
$$;
