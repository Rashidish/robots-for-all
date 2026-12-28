-- Allowances AL-d1 (docs/specs/allowances.md AL-14; MOD-27): the usage report. For each of the
-- six allowance limits (migration 0538), the schools and clubs at or over the value in use for
-- them, by kind of organisation, school quintile and province. Counts of organisations only: no
-- names, no people, no learner data. It shows where to set prices and what to ask sponsors for.
-- Read by owners on back office Modules → Allowances; it works whether the switch is on or off
-- (while off, it shows who a switch-on would reach), and it changes nothing.
--
-- How each one is measured for an organisation:
--   * teachers: adults on any of its classes' staff;
--   * grades: its classes' bands (a club group's age range counts as its band);
--   * teachers per grade, classes per teacher, learners per class: its fullest grade, teacher or
--     class, against the organisation's value (a value an admin narrowed for one class or teacher
--     is theirs to watch);
--   * learners: learners in its classes plus enrolments waiting for a parent.

create function public.allowance_org_usage()
returns table (organisation_id uuid, limit_id text, used bigint, cap bigint)
language sql stable security definer
set search_path = ''
as $$
  with orgs as (
    select o.id from public.organisations o where o.kind::text in ('school', 'club')
  ), cls as (
    select c.id, c.organisation_id as org,
           public.allowance_band(c.grade_band, c.age_from, c.age_to) as band
      from public.classes c join orgs on orgs.id = c.organisation_id
  ), staff as (
    select cls.org, cls.band, cls.id as class_id, s.user_id
      from cls join public.class_staff s on s.class_id = cls.id
  ), used as (
    select o.id as org, 'accounts.teachers_per_organisation' as limit_id,
           (select count(distinct st.user_id) from staff st where st.org = o.id) as used
      from orgs o
    union all
    select o.id, 'accounts.grades_per_organisation',
           (select count(distinct c.band) from cls c where c.org = o.id)
      from orgs o
    union all
    select o.id, 'accounts.teachers_per_grade',
           coalesce((select max(x.n) from (select count(distinct st.user_id) as n from staff st
                                             where st.org = o.id group by st.band) x), 0)
      from orgs o
    union all
    select o.id, 'accounts.classes_per_teacher',
           coalesce((select max(x.n) from (select count(*) as n from staff st
                                             where st.org = o.id group by st.user_id) x), 0)
      from orgs o
    union all
    select o.id, 'accounts.learners_per_class',
           coalesce((select max(x.n) from (
             select (select count(*) from public.class_learners cl where cl.class_id = c.id)
                  + (select count(*) from public.pending_enrolments p where p.class_id = c.id) as n
               from cls c where c.org = o.id) x), 0)
      from orgs o
    union all
    select o.id, 'accounts.learners_per_organisation',
           (select count(distinct cl.learner_id) from public.class_learners cl
              join cls c on c.id = cl.class_id where c.org = o.id)
         + (select count(*) from public.pending_enrolments p
              join cls c on c.id = p.class_id where c.org = o.id)
      from orgs o
  )
  select u.org, u.limit_id, u.used::bigint, public.module_limit_value(u.limit_id, u.org)
    from used u
$$;
revoke all on function public.allowance_org_usage() from public, anon, authenticated;

/**
 * The report (AL-14): per allowance and group (kind, quintile, province), how many schools and
 * clubs there are, how many are at their allowance and how many over it (over only after a
 * value was lowered: nothing is taken away, AL-9). Owners only.
 */
create function public.allowance_usage()
returns table (limit_id text, org_kind text, quintile int, province text, organisations bigint,
  at_allowance bigint, over_allowance bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query
    select u.limit_id, o.kind::text, o.quintile, o.province, count(*)::bigint,
           count(*) filter (where u.used = u.cap)::bigint,
           count(*) filter (where u.used > u.cap)::bigint
      from public.allowance_org_usage() u
      join public.organisations o on o.id = u.organisation_id
     group by u.limit_id, o.kind, o.quintile, o.province
     order by u.limit_id, o.kind::text, o.quintile nulls last, o.province nulls last;
end
$$;
revoke all on function public.allowance_usage() from public, anon;
grant execute on function public.allowance_usage() to authenticated;
