-- Open designs OD-a3b (docs/specs/open-designs.md OD-12): an open design
-- (content/open-designs/<id>/index.md) is reviewed and build-tested like our lessons, with three
-- more ticks: the licence and its evidence checked against the original, the credit line right,
-- and our rules kept (our boards, safety, A4 templates, CAPS). reviewed_by and build_tested_by are
-- required to publish, as for lessons. The rest of record_review is unchanged from 0312. Classed
-- private (split-classes) because it redefines functions 0312 (private) made.

alter table public.content_reviews drop constraint if exists content_reviews_content_type_check;
alter table public.content_reviews
  add constraint content_reviews_content_type_check
  check (content_type in ('lesson', 'template', 'world', 'season', 'language', 'translation', 'badge', 'machine', 'electronics', 'electronics_map', 'course', 'course_module', 'assessment_pack', 'rubric', 'event_template', 'circuit', 'cyber', 'controller', 'guide', 'video', 'video_language', 'ai_topic', 'path', 'open_design'));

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
    when 'assessment_pack' then array['sources_right', 'pending_marked', 'layout_right', 'weights_right', 'scale_right', 'rubrics_right', 'no_gender', 'ai_read']
    when 'rubric' then array['matches_annexure', 'plain_words', 'levels_distinct', 'right_grades', 'every_language', 'ai_read']
    when 'event_template' then array['dry_run', 'rules_match', 'locked_right', 'fair', 'safety', 'privacy']
    when 'circuit' then array['electrical_safety', 'works', 'goal_fair', 'parts_real', 'age_level']
    when 'cyber' then array['explains_right', 'safe_steps', 'no_real_numbers', 'picture_no_words', 'age_language', 'caps', 'history', 'ai_read']
    when 'controller' then array['pins_right', 'avoid_right', 'volts_safe', 'flash_steps', 'part_price']
    when 'guide' then array['controls_right', 'plain_words', 'stage_right', 'child_safe']
    when 'video' then array['hands_screens', 'script_matches', 'captions_right', 'transcript_right', 'light_file']
    when 'ai_topic' then array['explains_right', 'safe_habits', 'no_brands', 'picture_no_words', 'age_language', 'caps', 'history', 'ai_read']
    when 'path' then array['order_right', 'ends_in_something', 'level_right', 'kit_right', 'plain_words']
    when 'open_design' then public.review_checklist_keys() || array['licence_checked', 'credit_right', 'rules_kept']
    when 'video_language' then array['meaning_kept', 'safety_exact', 'child_words', 'local_terms', 'captions_timed', 'transcript_matches']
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
  if p_type not in ('lesson', 'world', 'language', 'translation', 'badge', 'machine', 'electronics', 'electronics_map', 'course', 'course_module', 'assessment_pack', 'rubric', 'event_template', 'circuit', 'cyber', 'controller', 'guide', 'video', 'video_language', 'ai_topic', 'path', 'open_design') then
    raise exception 'reviews are for lessons, worlds, languages, lesson translations, badges, Machines and Electronics topics, Electronics maps, courses, course modules, assessment packs, rubrics, event templates, lab circuits, Cyber topics, controller profiles, guides, orientation videos and their languages, Understand AI topics and learning paths (use record_withdrawal to withdraw) and open designs' using errcode = '22023';
  end if;
  -- Event templates (event builder EV-31): only competition managers send, approve, ask for
  -- changes and unpublish; no build test (the dry run plays the template before review).
  if p_type = 'event_template' then
    if p_decision = 'build_tested' then
      raise exception 'an event template has no build test' using errcode = '22023';
    end if;
    if p_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
      raise exception 'an event template id is lower-case words and digits joined by hyphens' using errcode = '22023';
    end if;
    if not public.has_role('competition_manager') then
      raise exception 'only a competition manager can decide on an event template' using errcode = '42501';
    end if;
  end if;
  -- A lab circuit (electronics lab EL-e1) has no build test: the solver checks it at build, and
  -- real builds go through its lessons and the test plan.
  if p_type = 'circuit' and p_decision = 'build_tested' then
    raise exception 'a lab circuit has no build test' using errcode = '22023';
  end if;
  if p_type = 'circuit' and p_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'a lab circuit id is lower-case words and digits joined by hyphens' using errcode = '22023';
  end if;
  -- Assessment packs and rubrics (assessment ASM-2b) have no build test: they are checked against
  -- the CAPS text (test plan B132) and confirmed with the pilot district (P1).
  if p_type in ('assessment_pack', 'rubric') and p_decision = 'build_tested' then
    raise exception 'an assessment pack or rubric has no build test' using errcode = '22023';
  end if;
  if p_type = 'assessment_pack' and p_id !~ '^(foundation|intermediate|senior)-[0-9]{4}$' then
    raise exception 'an assessment pack is "<phase>-<year>", e.g. senior-2027' using errcode = '22023';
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
  -- Cyber topics (cyber spec CY-a2) have no build test: there is nothing to build, and their
  -- activities are tried through the test plan.
  if p_type = 'cyber' and p_decision = 'build_tested' then
    raise exception 'a Cyber topic has no build test' using errcode = '22023';
  end if;
  if p_type = 'cyber' and p_id !~ '^[a-z]+(-[a-z]+)*$' then
    raise exception 'a Cyber topic id is lower-case words joined by hyphens' using errcode = '22023';
  end if;
  -- Understand AI topics (AI Lab AI-f2b) have no build test: there is nothing to build.
  if p_type = 'ai_topic' and p_decision = 'build_tested' then
    raise exception 'an Understand AI topic has no build test' using errcode = '22023';
  end if;
  if p_type = 'ai_topic' and p_id !~ '^[a-z]+(-[a-z]+)*$' then
    raise exception 'an Understand AI topic id is lower-case words joined by hyphens' using errcode = '22023';
  end if;
  -- Learning paths (learn your way LW-c1b) have no build test: their lessons are build-tested on
  -- their own.
  if p_type = 'path' and p_decision = 'build_tested' then
    raise exception 'a learning path has no build test' using errcode = '22023';
  end if;
  if p_type = 'path' and p_id !~ '^[a-z]+(-[a-z]+)*$' then
    raise exception 'a learning path id is lower-case words joined by hyphens' using errcode = '22023';
  end if;
  -- Open designs (open designs OD-12, OD-a3b) are reviewed and build-tested like our lessons,
  -- with the licence and credit checked too; their ids are lesson ids.
  if p_type = 'open_design' and p_id !~ '^p[1-3]-[a-z]+-[0-9]{2}$' then
    raise exception 'an open design id is a lesson id, e.g. p1-arm-01' using errcode = '22023';
  end if;
  -- Controller profiles (electronics lab EL-j2e, ADR-0030) have no build test here: each board is
  -- tried with real hardware through the test plan (B350, B353).
  if p_type = 'controller' and p_decision = 'build_tested' then
    raise exception 'a controller profile has no build test' using errcode = '22023';
  end if;
  if p_type = 'controller' and p_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'a controller id is lower-case words and digits joined by hyphens' using errcode = '22023';
  end if;
  -- Guides (guides GD-a2) have no build test: the site's build checks every control they name,
  -- and they are tried on real phones through the test plan.
  if p_type = 'guide' and p_decision = 'build_tested' then
    raise exception 'a guide has no build test' using errcode = '22023';
  end if;
  if p_type = 'guide' and p_id !~ '^[a-z]+-[a-z]+(-[a-z]+)*$' then
    raise exception 'a guide id is "<tool>-<file>", e.g. lab-add-part' using errcode = '22023';
  end if;
  -- Orientation videos (board-care OV-a2) have no build test: they are watched on real phones
  -- through the test plan (B418).
  if p_type = 'video' and p_decision = 'build_tested' then
    raise exception 'an orientation video has no build test' using errcode = '22023';
  end if;
  if p_type = 'video' and p_id !~ '^[a-z]+(-[a-z]+)*$' then
    raise exception 'a video id is lower-case words joined by hyphens' using errcode = '22023';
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
  elsif p_type = 'video_language' then
    -- A video's captions and transcript in one language (OV-a2b): "<video>/<language>".
    if p_id !~ '^[a-z]+(-[a-z]+)*/[a-z]{2,3}$' or split_part(p_id, '/', 2) = 'en' then
      raise exception 'a video language is "<video>/<language>", e.g. lab-tour/zu' using errcode = '22023';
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
  if p_type = 'event_template' then
    null; -- checked above
  elsif p_decision = 'sent_for_review'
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
