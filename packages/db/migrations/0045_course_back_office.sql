-- Teacher courses TPD-5a (docs/specs/teacher-pd.md §7, PD-3): the back office for courses.
--   * Content → Courses: courses ("course", content/courses/<id>/course.json) and modules
--     ("course_module", content/courses/modules/<id>/index.md) are reviewed like Machines topics,
--     each with its own checklist and no build test. The rest of record_review is unchanged.
--   * A new role, pd_manager (or an owner), reads course reports and the flagged reflections.
--   * Course reports count people without naming them, and hide any number from fewer people
--     than the reports' minimum group size (at least 10, impact reporting §5).
--   * Flagged reflections (ones that may hold contact details, ID numbers or links) are the only
--     reflections a person reads (PD-3); the PD manager marks each one fine or removes its words.
--     Both are audited. Nothing here shows who wrote a reflection.

alter type public.admin_role add value if not exists 'pd_manager';

alter table public.content_reviews drop constraint if exists content_reviews_content_type_check;
alter table public.content_reviews
  add constraint content_reviews_content_type_check
  check (content_type in ('lesson', 'template', 'world', 'season', 'language', 'translation', 'badge', 'machine', 'electronics', 'electronics_map', 'course', 'course_module'));

create or replace function public.review_checklist_keys_for(p_type text) returns text[]
language sql immutable
as $$
  select case p_type
    when 'world' then array['challenge_clear', 'can_finish', 'fair_points', 'fits_floor', 'child_theme']
    when 'language' then array['meaning_kept', 'safety_exact', 'child_words', 'local_terms', 'no_english_left']
    when 'translation' then array['meaning_kept', 'safety_exact', 'child_words', 'local_terms', 'no_english_left', 'ai_read']
    when 'badge' then array['picture_clear', 'no_words', 'words_right', 'rule_fair', 'child_safe']
    when 'machine' then array['explains_right', 'safety', 'stand_ins', 'picture_no_words', 'age_language', 'caps', 'history', 'ai_read']
    when 'electronics' then array['explains_right', 'electrical_safety', 'stand_ins', 'picture_no_words', 'age_language', 'caps', 'prices', 'history', 'ai_read']
    when 'electronics_map' then array['parts_right', 'all_families', 'electrical_safety', 'picture_no_words', 'list_alone', 'history', 'ai_read']
    when 'course' then array['outcomes', 'standards', 'caps', 'sources', 'safety', 'plain_language', 'final_check', 'practice', 'modules', 'ai_read']
    when 'course_module' then array['outcomes', 'standards', 'caps', 'sources', 'safety', 'plain_language', 'checks', 'ai_read']
    else public.review_checklist_keys()
  end
$$;

create or replace function public.record_review(
  p_type text,
  p_id text,
  p_decision public.review_decision,
  p_checklist jsonb,
  p_notes text,
  p_pull_request text,
  p_override_reason text default null
) returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text;
  v_sender uuid;
  v_key text;
  v_override text := nullif(btrim(coalesce(p_override_reason, '')), '');
  v_id bigint;
  v_lang text;
begin
  if p_type not in ('lesson', 'world', 'language', 'translation', 'badge', 'machine', 'electronics', 'electronics_map', 'course', 'course_module') then
    raise exception 'reviews are for lessons, worlds, languages, lesson translations, badges, Machines and Electronics topics, Electronics maps, courses and course modules (use record_withdrawal to withdraw)' using errcode = '22023';
  end if;
  -- A badge has no build test (its rule is checked when the site is built), nor does a Machines
  -- topic (its stand-ins are build-tested through the test plan and its topic lessons).
  if p_type = 'badge' and p_decision = 'build_tested' then
    raise exception 'a badge has no build test' using errcode = '22023';
  end if;
  if p_type = 'machine' and p_decision = 'build_tested' then
    raise exception 'a Machines topic has no build test' using errcode = '22023';
  end if;
  -- Electronics topics and maps (electronics spec EL-15) have no build test either: their parts
  -- are checked through the test plan and the lessons that use them.
  if p_type in ('electronics', 'electronics_map') and p_decision = 'build_tested' then
    raise exception 'an Electronics topic or map has no build test' using errcode = '22023';
  end if;
  -- Teacher courses and their modules (teacher PD §7) have no build test: their practice tasks
  -- are tried in the teacher pilot.
  if p_type in ('course', 'course_module') and p_decision = 'build_tested' then
    raise exception 'a course or course module has no build test' using errcode = '22023';
  end if;
  -- A lesson translation's id is "<lesson>/<language>", e.g. "p1-crank-01/zu".
  if p_type = 'translation' then
    if p_id !~ '^p[1-3]-[a-z]+-[0-9]{2}/[a-z]{2,3}$' or split_part(p_id, '/', 2) = 'en' then
      raise exception 'a lesson translation is "<lesson>/<language>", e.g. p1-crank-01/zu' using errcode = '22023';
    end if;
    v_lang := split_part(p_id, '/', 2);
  elsif p_type = 'language' then
    v_lang := p_id;
  end if;
  -- A language or lesson translation is reviewed only by someone who reads that language (more
  -- content spec §2.3), and has no build test. Translators send their translations for review.
  if v_lang is not null then
    if p_decision = 'build_tested' then
      raise exception 'a translation has no build test' using errcode = '22023';
    end if;
    if p_decision in ('approved', 'changes_requested') and not public.reads_language(v_lang) then
      raise exception 'only a reviewer who reads this language (on their profile) can approve it' using errcode = '42501';
    end if;
  end if;
  if p_decision = 'sent_for_review'
    and not (public.has_role('content_editor') or (v_lang is not null and public.has_role('translator'))) then
    raise exception 'only a content editor can send for review' using errcode = '42501';
  elsif p_decision in ('approved', 'changes_requested') and not public.has_role('reviewer') then
    raise exception 'only a reviewer can approve or ask for changes' using errcode = '42501';
  elsif p_decision = 'build_tested' and not public.has_role('build_tester') then
    raise exception 'only a build tester can record a build test' using errcode = '42501';
  elsif p_decision = 'unpublished'
    and not (public.has_role('reviewer') or public.has_role('owner')) then
    raise exception 'only a reviewer or owner can unpublish' using errcode = '42501';
  end if;

  select reviewer_name into v_name from public.admin_profiles where user_id = auth.uid();
  if p_decision in ('approved', 'build_tested') and v_name is null then
    raise exception 'choose your public reviewer name first' using errcode = '22023';
  end if;
  if p_decision in ('changes_requested', 'build_tested', 'unpublished')
     and length(btrim(coalesce(p_notes, ''))) < 10 then
    raise exception 'write a note of at least 10 characters' using errcode = '22023';
  end if;

  if p_decision = 'approved' then
    foreach v_key in array public.review_checklist_keys_for(p_type) loop
      if coalesce((p_checklist ->> v_key)::boolean, false) is not true then
        raise exception 'every checklist item must be ticked (missing: %)', v_key using errcode = '22023';
      end if;
    end loop;
    -- Not your own: the person who last sent it for review can't approve it.
    select user_id into v_sender from public.content_reviews
      where content_type = p_type and content_id = p_id and decision = 'sent_for_review'
      order by at desc, id desc limit 1;
    if v_sender = auth.uid() then
      if v_override is null then
        raise exception 'you sent this for review, so someone else must approve it' using errcode = '42501';
      elsif not public.has_role('super_admin') then
        raise exception 'only a super admin can approve their own work' using errcode = '42501';
      elsif length(v_override) < 10 then
        raise exception 'an override needs a reason of at least 10 characters' using errcode = '22023';
      end if;
    else
      v_override := null;
    end if;
  else
    v_override := null;
  end if;

  insert into public.content_reviews
    (content_type, content_id, decision, checklist, notes, user_id, reviewer_name, pull_request,
     override_reason)
  values
    (p_type, p_id, p_decision, p_checklist, nullif(btrim(coalesce(p_notes, '')), ''), auth.uid(),
     v_name, p_pull_request, v_override)
  returning id into v_id;
  perform public.write_audit('content.' || p_decision::text, p_type || ':' || p_id, null,
    jsonb_build_object('pull_request', p_pull_request, 'review', v_id), v_override);
  return v_id;
end
$$;

/** A PD manager or an owner (with MFA), else an error. */
create function public.require_pd_manager() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('pd_manager') or public.has_role('owner')) then
    raise exception 'course reports need the PD manager role' using errcode = '42501';
  end if;
  return auth.uid();
end
$$;

/** The reports' minimum group size, never below 10 (a setting, not personal data). */
create function public.course_min_group() returns int
language sql stable security definer
set search_path = ''
as $$
  select greatest(coalesce((select min_group from public.report_settings limit 1), 10), 10)
$$;

/**
 * Course numbers for days p_from to p_to: one row per course (module_id null) and one per module
 * passed in it. Counts only. A row from fewer people than the minimum group size has its numbers
 * hidden (null) and small = true; feedback averages are hidden below the minimum on their own.
 */
create function public.course_report(p_from date, p_to date)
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
  perform public.require_pd_manager();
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

/**
 * Feedback comments for one course in days p_from to p_to, without who or when, newest first,
 * only once the course has comments from at least the minimum group size. Comments that may hold
 * contact details, ID numbers or links are left out.
 */
create function public.course_feedback_comments(p_course text, p_from date, p_to date)
returns table (module_id text, comment text)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.require_pd_manager();
  if (select count(*) from public.course_feedback f
       where f.course_id = p_course and f.comment is not null
         and f.given_on between p_from and p_to) < public.course_min_group() then
    return;
  end if;
  return query
  select f.module_id, f.comment from public.course_feedback f
   where f.course_id = p_course and f.comment is not null
     and f.given_on between p_from and p_to
     and not public.reflection_flagged(f.comment)
   order by f.received_at desc
   limit 200;
end
$$;

alter table public.course_reflections
  add column checked_at timestamptz,
  add column checked_by uuid references auth.users (id) on delete set null;

/** Flagged reflections not yet checked, oldest first: no name, account or email. */
create function public.flagged_reflections()
returns table (id text, course_id text, kind text, body text, given_on date)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform public.require_pd_manager();
  return query
  select r.id, r.course_id, r.kind, r.body, r.given_on from public.course_reflections r
   where r.flagged and r.checked_at is null
   order by r.received_at
   limit 100;
end
$$;

/**
 * "fine": the reflection stays as written. "remove": its words are replaced; it still counts as
 * done, so the teacher's certificate isn't taken away. Either way it leaves the list; audited.
 */
create function public.check_reflection(p_id text, p_action text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_pd_manager(); v_course text;
begin
  if p_action is null or p_action not in ('fine', 'remove') then
    raise exception 'choose fine or remove' using errcode = '22023';
  end if;
  update public.course_reflections r
     set checked_at = now(), checked_by = v_user,
         body = case when p_action = 'remove' then '(removed by Robots For All)' else r.body end
   where r.id = p_id and r.flagged and r.checked_at is null
   returning r.course_id into v_course;
  if v_course is null then
    raise exception 'that reflection is not waiting to be checked' using errcode = 'P0002';
  end if;
  perform public.write_audit('courses.reflection_' || p_action, 'course_reflection:' || p_id,
    null, jsonb_build_object('course', v_course), null);
end
$$;

revoke all on function public.require_pd_manager(), public.course_min_group(),
  public.course_report(date, date), public.course_feedback_comments(text, date, date),
  public.flagged_reflections(), public.check_reflection(text, text) from public, anon;
grant execute on function public.course_min_group(), public.course_report(date, date),
  public.course_feedback_comments(text, date, date), public.flagged_reflections(),
  public.check_reflection(text, text) to authenticated;
