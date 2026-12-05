-- Collect mode (submissions spec §4.2, FR-S8, SUB-2a): a teacher or coach hands in work for a
-- learner, or for a team, from their own phone (the one-phone classroom). Each team member is
-- credited: the submission lists them all, so each sees it, and so do their parents and their
-- class's staff. The teacher's phone sends the files under the teacher's own session; they count
-- against the first member's quota. "Built and working" is the teacher's tick (§1: paper always
-- works). Names are never kept: the learners are their ids.

alter table public.submissions
  add column class_id uuid references public.classes (id) on delete set null,
  add column built_working boolean;

/**
 * A class's teacher or coach hands in for 1–6 learners of that class (a team). Idempotent by id.
 * Every member needs both consents, as everywhere in M5. The version is one more than the
 * newest version any member has for the lesson.
 */
create function public.collect_hand_in(p_id text, p_lesson text, p_class uuid,
  p_learners uuid[], p_recorded_at timestamptz, p_built_working boolean, p_items jsonb,
  p_files int) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_adult uuid := public.current_adult();
  v_version int;
  v_item jsonb;
  v_pos int := 0;
  v_learner uuid;
begin
  if v_adult is null or not public.is_class_staff(p_class) then
    raise exception 'only the class''s teachers and coaches collect work' using errcode = '42501';
  end if;
  select version into v_version from public.submissions where id = p_id;
  if found then return v_version; end if;
  if p_learners is null or cardinality(p_learners) not between 1 and 6
     or (select count(distinct x) from unnest(p_learners) x) <> cardinality(p_learners) then
    raise exception 'A hand-in is for 1 to 6 different learners';
  end if;
  foreach v_learner in array p_learners loop
    if not exists (select 1 from public.class_learners cl where cl.class_id = p_class
        and cl.learner_id = v_learner)
       or not public.has_consent(v_learner, 'record')
       or not public.has_consent(v_learner, 'class', p_class) then
      raise exception 'Every learner must be in this class, with a parent''s agreement';
    end if;
  end loop;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 8 then
    raise exception 'Too many items';
  end if;
  if p_files is null or p_files < 0 or p_files > 6 then raise exception 'Too many files'; end if;
  if jsonb_array_length(p_items) + p_files = 0 and p_built_working is null then
    raise exception 'Nothing to hand in';
  end if;
  if p_recorded_at > now() + interval '5 minutes' then
    raise exception 'The phone''s clock is ahead';
  end if;
  select coalesce(max(version), 0) + 1 into v_version from public.submissions
    where context_ref = p_lesson and learner_ids && p_learners;
  insert into public.submissions (id, context_ref, learner_ids, submitted_by_adult, class_id,
      built_working, version, files_expected, recorded_at)
    values (p_id, p_lesson, p_learners, v_adult, p_class, p_built_working, least(v_version, 100),
      p_files, p_recorded_at);
  for v_item in select * from jsonb_array_elements(p_items) loop
    if v_item->>'type' = 'notes' then
      insert into public.submission_items (submission_id, type, position, prompt, body)
        values (p_id, 'notes', v_pos, v_item->>'prompt', v_item->>'body');
    elsif v_item->>'type' = 'answer_sheet' then
      insert into public.submission_items (submission_id, type, position, sheet_code)
        values (p_id, 'answer_sheet', v_pos, v_item->>'sheet_code');
    else
      raise exception 'Files are sent to the files service';
    end if;
    v_pos := v_pos + 1;
  end loop;
  return v_version;
end;
$$;
revoke all on function public.collect_hand_in(text, text, uuid, uuid[], timestamptz, boolean,
  jsonb, int) from public, anon;
grant execute on function public.collect_hand_in(text, text, uuid, uuid[], timestamptz, boolean,
  jsonb, int) to authenticated;

-- Uploads: the learner who handed in, or the adult who collected (the quota is the first
-- member's). Otherwise as migration 0076.
create or replace function public.begin_upload(p_submission text, p_type public.submission_item_type,
  p_position int, p_content_type text, p_bytes int, p_sha256 text, p_meta jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_quota uuid;
  v_used bigint;
  v_limit bigint;
  v_ticket uuid;
begin
  if v_learner is not null then
    if not exists (select 1 from public.submissions s where s.id = p_submission
        and s.submitted_by_learner = v_learner and s.locked_at is null) then
      raise exception 'Not your submission';
    end if;
    v_quota := v_learner;
  elsif v_adult is not null then
    select s.learner_ids[1] into v_quota from public.submissions s
     where s.id = p_submission and s.submitted_by_adult = v_adult and s.locked_at is null;
    if v_quota is null then raise exception 'Not your submission'; end if;
  else
    raise exception 'Sign in as a learner to hand in work';
  end if;
  if p_type not in ('code', 'photo', 'file') then raise exception 'Not a file'; end if;
  if p_position < 8 or p_position > 20 then raise exception 'Files go after the text items'; end if;
  if (p_type = 'photo') <> (p_content_type in ('image/webp', 'image/jpeg'))
     or (p_type <> 'photo' and p_content_type <> 'application/json') then
    raise exception 'Wrong kind of file';
  end if;
  if p_type = 'photo' and (p_meta->>'face_check' is null or p_meta->>'description' is null) then
    raise exception 'A photo needs its face check and a description';
  end if;
  if p_type = 'photo' and p_meta->>'face_check' not in ('passed', 'blurred', 'off') then
    raise exception 'A photo needs its face check and a description';
  end if;
  if p_type = 'photo' and p_meta->>'face_check' = 'off' and public.face_blur_on() then
    raise exception 'face check: faces must be blurred; add the photo again';
  end if;
  if (select count(*) from public.submission_items i where i.submission_id = p_submission
      and i.object_key is not null)
     >= (select files_expected from public.submissions where id = p_submission) then
    raise exception 'All this submission''s files are in';
  end if;
  insert into public.learner_quota (learner_id) values (v_quota) on conflict do nothing;
  select used_bytes, limit_bytes into v_used, v_limit from public.learner_quota
    where learner_id = v_quota;
  if v_used + p_bytes > v_limit then raise exception 'quota: storage is full'; end if;
  insert into public.upload_tickets (submission_id, learner_id, type, position, content_type,
      bytes, sha256, meta)
    values (p_submission, v_quota, p_type, p_position, p_content_type, p_bytes, p_sha256,
      coalesce(p_meta, '{}'))
    returning id into v_ticket;
  return v_ticket;
end;
$$;
