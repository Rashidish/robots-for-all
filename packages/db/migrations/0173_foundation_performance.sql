-- Foundations FO-g2 (spec docs/specs/foundations.md FO-32, FO-34): the performance report on
-- demand, for any period, centre or programme.
--
-- Counted live from the foundation's own records (classes, programmes, answer sheets, lessons done,
-- badges, staff counts, reports, drafts, kit requests) and the nightly counts for checks and paper
-- use. Counts and percentages only, never a learner's name: a count of learners from 1 to 9 is
-- returned as null and shown as "fewer than 10", and a percentage over fewer than 10 learners is
-- not returned. Facilitators keep their own per-learner view of their classes (M5, FO-34); this
-- report is for the foundation's admin and for us.
--
-- Attendance (FO-32) is counted once facilitators record it; there is no attendance record yet.

/** A learner count as the report shows it: null for 1 to 9 ("fewer than 10"). */
create function public.foundation_small(p_n numeric) returns bigint
language sql immutable as $$
  select case when p_n between 1 and 9 then null else p_n::bigint end
$$;

/** A percentage of a group of learners, or null when the group is under 10. */
create function public.foundation_pct(p_part bigint, p_whole bigint) returns int
language sql immutable as $$
  select case when p_whole < 10 or p_whole is null then null
              else round(100.0 * least(p_part, p_whole) / p_whole)::int end
$$;

/** The report's numbers (no checks): the checked call below and the monthly job (FO-33). */
create function public.foundation_performance_for(p_org uuid, p_from date, p_to date,
  p_centre uuid default null, p_programme uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from timestamptz := p_from::timestamptz;
  v_to timestamptz := (p_to + 1)::timestamptz;
  v jsonb := '{}';
  v_part jsonb;
begin
  drop table if exists fp_classes, fp_learners, fp_active;
  create temporary table fp_classes on commit drop as
    select c.id, c.centre_id from public.classes c
     where c.organisation_id = p_org
       and (p_centre is null or c.centre_id = p_centre)
       and (p_programme is null or exists (
             select 1 from public.foundation_programme_assignments a
              where a.programme_id = p_programme
                and (a.class_id = c.id or a.centre_id = c.centre_id)));
  create temporary table fp_learners on commit drop as
    select distinct cl.learner_id, k.id as class_id, k.centre_id
      from public.class_learners cl join fp_classes k on k.id = cl.class_id;
  -- A learner is active in the period with an answer sheet, a foundation lesson done or a badge.
  create temporary table fp_active on commit drop as
    select distinct l.learner_id, l.centre_id from fp_learners l
     where exists (select 1 from public.sheet_records r where r.learner_id = l.learner_id
                     and r.revoked_at is null and r.recorded_at >= v_from and r.recorded_at < v_to)
        or exists (select 1 from public.foundation_lessons_done d where d.learner_id = l.learner_id
                     and d.done_at >= v_from and d.done_at < v_to)
        or exists (select 1 from public.badge_awards b where b.learner_id = l.learner_id
                     and b.revoked_at is null and b.awarded_at >= v_from and b.awarded_at < v_to);

  -- Active learners and classes per centre.
  select coalesce(jsonb_agg(jsonb_build_object(
           'centre', ce.name,
           'classes', (select count(*) from fp_classes k where k.centre_id = ce.id),
           'learners', public.foundation_small(
             (select count(distinct l.learner_id) from fp_learners l where l.centre_id = ce.id)),
           'active', public.foundation_small(
             (select count(distinct a.learner_id) from fp_active a where a.centre_id = ce.id)))
         order by ce.name), '[]')
    into v_part
    from public.foundation_centres ce
   where ce.organisation_id = p_org and (p_centre is null or ce.id = p_centre);
  v := v || jsonb_build_object('centres', v_part,
    'totals', jsonb_build_object(
      'classes', (select count(*) from fp_classes),
      'learners', public.foundation_small((select count(distinct learner_id) from fp_learners)),
      'active', public.foundation_small((select count(distinct learner_id) from fp_active))));

  -- Programme progress: lessons done against the plan, per class (a lesson of ours counts when
  -- its answer sheet is in, a foundation lesson when it is marked done).
  select coalesce(jsonb_agg(row order by row->>'programme', row->>'class'), '[]') into v_part
    from (
      select jsonb_build_object(
               'programme', p.name,
               'class', c.name,
               'planned', planned.n,
               'learners', public.foundation_small(members.n),
               'done_pct', public.foundation_pct(done.n, members.n * planned.n)) as row
        from public.foundation_programmes p
        join public.foundation_programme_assignments a on a.programme_id = p.id
        join fp_classes k on k.id = a.class_id
             or (a.centre_id is not null and k.centre_id = a.centre_id)
        join public.classes c on c.id = k.id
        cross join lateral (select count(*) as n from public.foundation_programme_lessons pl
                             where pl.programme_id = p.id) planned
        cross join lateral (select count(*) as n from public.class_learners cl
                             where cl.class_id = k.id) members
        cross join lateral (
          select count(*) as n from public.class_learners cl
            join public.foundation_programme_lessons pl on pl.programme_id = p.id
           where cl.class_id = k.id
             and (exists (select 1 from public.sheet_records r
                           where r.learner_id = cl.learner_id and r.lesson_id = pl.lesson_id
                             and r.revoked_at is null and r.recorded_at < v_to)
                  or exists (select 1 from public.foundation_lessons_done d
                              where d.learner_id = cl.learner_id and d.lesson_id = pl.lesson_id
                                and d.done_at < v_to))) done
       where p.organisation_id = p_org and (p_programme is null or p.id = p_programme)
       group by p.id, p.name, c.id, c.name, planned.n, members.n, done.n
    ) x;
  v := v || jsonb_build_object('programmes', v_part);

  -- Learning: before-and-after check gains (nightly counts), badges and certificates.
  v := v || jsonb_build_object('learning', jsonb_build_object(
    'improved', public.foundation_small((select coalesce(sum(s.value), 0) from public.stats_daily s
       where s.organisation_id = p_org and s.measure = 'learning_gain'
         and s.day between p_from and p_to and p_centre is null and p_programme is null)),
    'badges', (select count(*) from public.badge_awards b join fp_learners l using (learner_id)
       where b.revoked_at is null and b.awarded_at >= v_from and b.awarded_at < v_to),
    'certificates', (select count(*) from public.certificate_codes cc
       join public.badge_awards b on b.id = cc.badge_award_id
       join fp_learners l on l.learner_id = b.learner_id
       where cc.revoked_at is null and cc.issued_on between p_from and p_to)));

  -- Facilitators: classes run, lessons taught (as counted by "I taught this").
  v := v || jsonb_build_object('facilitators', jsonb_build_object(
    'facilitators', (select count(distinct s.user_id) from public.class_staff s
       join fp_classes k on k.id = s.class_id),
    'classes_run', (select count(distinct s.class_id) from public.class_staff s
       join fp_classes k on k.id = s.class_id),
    'lessons_taught', (select count(*) from public.taught_counts t
       where t.taught_on between p_from and p_to and t.adult_id in (
         select s.user_id from public.class_staff s join fp_classes k on k.id = s.class_id))));

  -- The foundation's own lessons: use, problems reported, takedowns.
  v := v || jsonb_build_object('own_lessons', jsonb_build_object(
    'published', (select count(*) from public.foundation_lessons fl
       where fl.organisation_id = p_org and fl.status = 'published'),
    'lessons_used', (select count(distinct d.lesson_id) from public.foundation_lessons_done d
       join fp_learners l using (learner_id) where d.done_at >= v_from and d.done_at < v_to),
    'times_done', public.foundation_small((select count(*) from public.foundation_lessons_done d
       join fp_learners l using (learner_id) where d.done_at >= v_from and d.done_at < v_to)),
    'problems_reported', (select count(*) from public.foundation_lesson_reports r
       join public.foundation_lessons fl on fl.id = r.lesson_id
       where fl.organisation_id = p_org and r.created_at >= v_from and r.created_at < v_to),
    'taken_down', (select count(*) from public.foundation_lessons fl
       where fl.organisation_id = p_org and fl.taken_down_at >= v_from
         and fl.taken_down_at < v_to)));

  -- AI drafting, paper use and kits (the whole foundation).
  v := v || jsonb_build_object(
    'ai_drafting', jsonb_build_object(
      'drafts', (select count(*) from public.foundation_drafts d where d.organisation_id = p_org
         and d.created_at >= v_from and d.created_at < v_to),
      'cost_cents', (select coalesce(sum(d.cost_cents), 0) from public.foundation_drafts d
         where d.organisation_id = p_org and d.created_at >= v_from and d.created_at < v_to)),
    'paper', jsonb_build_object(
      'on_paper', public.foundation_small((select coalesce(sum(s.value), 0) from public.stats_daily s
         where s.organisation_id = p_org and s.measure = 'work_on_paper'
           and s.day between p_from and p_to)),
      'on_screen', public.foundation_small((select coalesce(sum(s.value), 0) from public.stats_daily s
         where s.organisation_id = p_org and s.measure = 'work_on_screen'
           and s.day between p_from and p_to))),
    'kits', jsonb_build_object(
      'requested', (select coalesce(sum(r.qty), 0) from public.kit_requests r
         where r.organisation_id = p_org and r.created_at >= v_from and r.created_at < v_to),
      'received', (select coalesce(sum(r.qty), 0) from public.kit_requests r
         where r.organisation_id = p_org and r.status = 'delivered'
           and r.reviewed_at >= v_from and r.reviewed_at < v_to)),
    'whole_foundation', p_centre is null and p_programme is null);

  return v;
end
$$;

/** The performance report on demand (FO-32): the foundation's admin, or an owner. */
create function public.foundation_performance(p_org uuid, p_from date, p_to date,
  p_centre uuid default null, p_programme uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    perform public.foundation_admin_check(p_org);
  end if;
  if not public.is_foundation_org(p_org) then
    raise exception 'not a foundation' using errcode = '22023';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'choose a period of at most 400 days' using errcode = '22023';
  end if;
  if p_centre is not null and not exists (
      select 1 from public.foundation_centres where id = p_centre and organisation_id = p_org) then
    raise exception 'not one of your centres' using errcode = '22023';
  end if;
  if p_programme is not null and not exists (
      select 1 from public.foundation_programmes where id = p_programme and organisation_id = p_org)
  then
    raise exception 'not one of your programmes' using errcode = '22023';
  end if;

  perform public.write_audit('foundation.performance_run', 'foundation:' || p_org, null,
    jsonb_build_object('from', p_from, 'to', p_to, 'centre', p_centre, 'programme', p_programme),
    null);
  return public.foundation_performance_for(p_org, p_from, p_to, p_centre, p_programme);
end
$$;

revoke all on function public.foundation_small(numeric), public.foundation_pct(bigint, bigint),
  public.foundation_performance_for(uuid, date, date, uuid, uuid),
  public.foundation_performance(uuid, date, date, uuid, uuid) from public, anon;
revoke all on function public.foundation_performance_for(uuid, date, date, uuid, uuid)
  from authenticated;
grant execute on function public.foundation_performance(uuid, date, date, uuid, uuid)
  to authenticated;
