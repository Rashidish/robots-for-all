-- Teacher courses TPD-5b (docs/specs/teacher-pd.md §7, PD-9, PD-10): endorsement, the SACE export
-- and the SACE reviewer.
--   * course_endorsements: the SACE status of each course (draft, applied, endorsed with PD points
--     and dates, lapsed), kept by the PD manager or an owner, every change audited. The dates that
--     print "SACE-endorsed" on certificates stay in course.json (changed by a reviewed pull request).
--   * sace_export_rows: for the certificate service only, as the PD manager: the locked SACE numbers
--     of teachers who finished a course in the chosen days. The service opens them (ADR-0015) and
--     builds the file; the database never sees a number in the clear. Every export is audited.
--   * A read-only role, sace_reviewer (PD-10), reads the courses and the course reports (counts and
--     feedback averages only), never comments, reflections or SACE numbers. Sign-ins are already
--     audited for every back-office account (auth.sign_in).

alter type public.admin_role add value if not exists 'sace_reviewer';

create table public.course_endorsements (
  course_id text primary key check (course_id ~ '^[a-z]+(-[a-z]+)*$'),
  status text not null default 'draft' check (status in ('draft', 'applied', 'endorsed', 'lapsed')),
  reference text check (char_length(reference) between 1 and 40),
  applied_on date,
  points smallint check (points between 1 and 60),
  valid_from date,
  valid_to date,
  notes text check (char_length(notes) between 1 and 500),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  constraint course_endorsements_endorsed check (
    status <> 'endorsed' or (points is not null and valid_from is not null and valid_to is not null)
  ),
  constraint course_endorsements_dates check (valid_from is null or valid_to is null or valid_from <= valid_to)
);
alter table public.course_endorsements enable row level security;
revoke all on public.course_endorsements from public, anon, authenticated;

/** A PD manager, an owner or the SACE reviewer (with MFA), else an error. */
create function public.require_course_reader() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('pd_manager') or public.has_role('owner')
          or public.has_role('sace_reviewer')) then
    raise exception 'course reports need the PD manager or SACE reviewer role' using errcode = '42501';
  end if;
  return auth.uid();
end
$$;

/** Every course's SACE status (PD managers, owners and the SACE reviewer). */
create function public.course_endorsement_list()
returns table (
  course_id text, status text, reference text, applied_on date, points smallint,
  valid_from date, valid_to date, notes text, updated_at timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.require_course_reader();
  return query
  select e.course_id, e.status, e.reference, e.applied_on, e.points, e.valid_from, e.valid_to,
         e.notes, e.updated_at
    from public.course_endorsements e order by e.course_id;
end
$$;

/** Set a course's SACE status; PD managers and owners; audited with before and after. */
create function public.set_course_endorsement(
  p_course text, p_status text, p_reference text, p_applied_on date, p_points int,
  p_from date, p_to date, p_notes text
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_pd_manager(); v_before jsonb; v_after jsonb;
begin
  if p_course is null or p_course !~ '^[a-z]+(-[a-z]+)*$' then
    raise exception 'which course?' using errcode = '22023';
  end if;
  select to_jsonb(e) - 'updated_at' - 'updated_by' into v_before
    from public.course_endorsements e where e.course_id = p_course;
  insert into public.course_endorsements as e
    (course_id, status, reference, applied_on, points, valid_from, valid_to, notes, updated_by)
  values (p_course, p_status, nullif(btrim(coalesce(p_reference, '')), ''), p_applied_on, p_points,
          p_from, p_to, nullif(btrim(coalesce(p_notes, '')), ''), v_user)
  on conflict (course_id) do update
    set status = excluded.status, reference = excluded.reference,
        applied_on = excluded.applied_on, points = excluded.points,
        valid_from = excluded.valid_from, valid_to = excluded.valid_to, notes = excluded.notes,
        updated_at = now(), updated_by = v_user;
  select to_jsonb(e) - 'updated_at' - 'updated_by' into v_after
    from public.course_endorsements e where e.course_id = p_course;
  perform public.write_audit('courses.endorsement', 'course:' || p_course, v_before, v_after, null);
end
$$;

/**
 * The SACE export (PD-9), called by the certificate service as the PD manager: one row per
 * course certificate issued in days p_from to p_to to a teacher with a saved SACE number, with
 * the number still locked. Audited with the days and the number of rows, never the numbers.
 */
create function public.sace_export_rows(p_from date, p_to date)
returns table (holder_id uuid, number bytea, key_version int, course_id text, completed_on date)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_count int;
begin
  perform public.require_pd_manager();
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 92 then
    raise exception 'choose up to three months, start day first' using errcode = '22023';
  end if;
  select count(*) into v_count
    from public.certificate_codes c
    join public.teacher_sace_numbers s on s.user_id = c.holder_id
   where c.course_id is not null and c.issued_on between p_from and p_to;
  perform public.write_audit('courses.sace_export', 'sace_export', null,
    jsonb_build_object('from', p_from, 'to', p_to, 'rows', v_count), null);
  return query
  select c.holder_id, s.sace_number, s.key_version, c.course_id, c.issued_on
    from public.certificate_codes c
    join public.teacher_sace_numbers s on s.user_id = c.holder_id
   where c.course_id is not null and c.issued_on between p_from and p_to
   order by c.issued_on, c.course_id;
end
$$;

/**
 * Course numbers (migration 0045), now also for the SACE reviewer (PD-10): counts only.
 */
create or replace function public.course_report(p_from date, p_to date)
returns table (
  course_id text, module_id text, small boolean, people int, passes int,
  final_takers int, final_passed int, certificates int, feedback int,
  content numeric, method numeric, pace numeric, usefulness numeric
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare v_min int := public.course_min_group();
begin
  perform public.require_course_reader();
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'choose a start day on or before the end day' using errcode = '22023';
  end if;
  return query
  with pass as (
    select p.course_id as c, p.module_id as m, p.user_id as u from public.course_module_passes p
     where p.passed_on between p_from and p_to
  ), fin as (
    select f.course_id as c, count(distinct f.user_id)::int as takers,
           (count(distinct f.user_id) filter (where f.passed))::int as ok
      from public.course_final_checks f where f.taken_on between p_from and p_to
     group by f.course_id
  ), cert as (
    select k.course_id as c, count(*)::int as n from public.certificate_codes k
     where k.course_id is not null and k.issued_on between p_from and p_to
     group by k.course_id
  ), fb as (
    select f.course_id as c, f.module_id as m, count(*)::int as n,
           round(avg(f.content), 1) as a1, round(avg(f.method), 1) as a2,
           round(avg(f.pace), 1) as a3, round(avg(f.usefulness), 1) as a4
      from public.course_feedback f where f.given_on between p_from and p_to
     group by f.course_id, f.module_id
  ), crs as (
    select pass.c from pass union select fin.c from fin
    union select cert.c from cert union select fb.c from fb
  ), allrows as (
    select crs.c, null::text as m,
           (select count(distinct pass.u)::int from pass where pass.c = crs.c) as ppl,
           (select count(*)::int from pass where pass.c = crs.c) as n,
           coalesce(fin.takers, 0) as takers, coalesce(fin.ok, 0) as ok,
           coalesce(cert.n, 0) as certs, coalesce(fb.n, 0) as fbn,
           fb.a1, fb.a2, fb.a3, fb.a4
      from crs
      left join fin on fin.c = crs.c
      left join cert on cert.c = crs.c
      left join fb on fb.c = crs.c and fb.m is null
    union all
    select pass.c, pass.m, count(distinct pass.u)::int, count(*)::int, 0, 0, 0,
           coalesce(max(fb.n), 0), max(fb.a1), max(fb.a2), max(fb.a3), max(fb.a4)
      from pass
      left join fb on fb.c = pass.c and fb.m = pass.m
     group by pass.c, pass.m
  ), sized as (
    select a.*, greatest(a.ppl, a.takers, a.fbn) < v_min as tiny from allrows a
  )
  select s.c, s.m, s.tiny,
         case when s.tiny then null else s.ppl end,
         case when s.tiny then null else s.n end,
         case when s.tiny or s.m is not null then null else s.takers end,
         case when s.tiny or s.m is not null then null else s.ok end,
         case when s.tiny or s.m is not null then null else s.certs end,
         case when s.fbn < v_min then null else s.fbn end,
         case when s.fbn < v_min then null else s.a1 end,
         case when s.fbn < v_min then null else s.a2 end,
         case when s.fbn < v_min then null else s.a3 end,
         case when s.fbn < v_min then null else s.a4 end
    from sized s
   order by s.c, s.m nulls first;
end
$$;

revoke all on function public.require_course_reader(), public.course_endorsement_list(),
  public.set_course_endorsement(text, text, text, date, int, date, date, text),
  public.sace_export_rows(date, date) from public, anon;
grant execute on function public.course_endorsement_list(),
  public.set_course_endorsement(text, text, text, date, int, date, date, text),
  public.sace_export_rows(date, date) to authenticated;
