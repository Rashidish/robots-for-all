-- Modules MOD-g4l (docs/specs/modules.md §5.8): teacher course certificates (teacher PD TPD-2,
-- migration 0044) are a sub-switch of the teacher courses module in the module register's mirror
-- (migration 0187), with its site switch course_certificates (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform: a teacher's course is their own, not an organisation's.
--   * Off, the database makes no new course certificate code, so the certificate service can't
--     print one; a teacher who already has a code still gets it (course_certificate_code returns
--     it before inserting), and every code already given still checks on /verify/. The courses,
--     the checks and the teacher's progress carry on; nothing is deleted.

insert into public.module_subs (id, module, feature) values
  ('teacher_courses.certificates', 'teacher_courses', 'course_certificates');

/** Refuses a new course certificate code while course certificates are off. */
create function public.course_certificates_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.course_id is null then return new; end if;
  if not public.module_sub_on('teacher_courses.certificates') then
    raise exception 'Course certificates are switched off for now' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger course_certificates_guard before insert on public.certificate_codes
  for each row execute function public.course_certificates_guard();

revoke all on function public.course_certificates_guard() from public, anon, authenticated;
