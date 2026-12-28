-- Modules MOD-g4bh (docs/specs/modules.md §5.8, Submissions): video length. A video hand-in
-- (SUB-6b, migration 0233) was fixed at 15 seconds. Video length is now a limit in the register,
-- submissions.video_seconds, a size set from Modules → Limits for the platform, a kind of
-- organisation or one school or club, between 5 and 15 seconds, default 15, so nothing changes
-- today.
--   * The tightest value of the platform and every school or club of the hand-in (or of the
--     learner, for the phone) applies.
--   * my_video_rules gives it as max_seconds, and the phone stops recording there; the server
--     refuses a longer clip in plain words (begin_video_upload, MOD-26).
--   * Clips already handed in stay; nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('submissions.video_seconds', 'submissions', null, 'size', 'seconds', 'organisation', null,
     'max', 15, 5, 15, false, array['platform', 'kind', 'organisation'],
     'begin_video_upload (0233)');

/** The video length in use (MOD-g4bh): the tightest of the platform and these organisations. */
create function public.video_seconds_for(p_orgs uuid[]) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(15, greatest(5, coalesce(
    (select min(public.module_limit_value('submissions.video_seconds', o.id))
       from unnest(coalesce(p_orgs, '{}')) o(id) where o.id is not null),
    public.module_limit_value('submissions.video_seconds'))))::int
$$;
revoke all on function public.video_seconds_for(uuid[]) from public, anon, authenticated;

create or replace function public.begin_video_upload(p_submission text, p_position int,
  p_content_type text, p_bytes int, p_sha256 text, p_duration numeric, p_has_audio boolean,
  p_face_check text, p_source text, p_captured_at timestamptz) returns uuid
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
  v_seconds int;
  v_sub public.submissions;
  e jsonb;
begin
  select * into v_sub from public.submissions where id = p_submission and locked_at is null;
  if v_sub.id is null then raise exception 'Not your submission'; end if;
  if v_learner is not null and v_sub.submitted_by_learner = v_learner then
    v_quota := v_learner;
  elsif v_adult is not null and v_sub.submitted_by_adult = v_adult then
    v_quota := v_sub.learner_ids[1];
  else
    raise exception 'Not your submission';
  end if;
  if not public.video_on(p_submission) then raise exception 'video: not on' using errcode = '42501'; end if;
  if not (select bool_and(public.has_video_consent(l)) from unnest(v_sub.learner_ids) l) then
    raise exception 'video: a parent has not agreed to video' using errcode = '42501';
  end if;
  if p_position < 8 or p_position > 20 then raise exception 'Files go after the text items'; end if;
  if p_content_type not in ('video/webm', 'video/mp4') then
    raise exception 'Wrong kind of file';
  end if;
  if p_bytes < 1 or p_bytes > 2097152 then raise exception 'video: at most 2 MB'; end if;
  -- MOD-g4bh: the tightest video length of the platform and every school or club of the hand-in.
  v_seconds := public.video_seconds_for(array(select public.submission_orgs(p_submission)));
  if p_duration is null or p_duration <= 0 or p_duration > v_seconds + 0.5 then
    raise exception 'video: at most % seconds', v_seconds;
  end if;
  if v_sub.allocation_id is not null then
    e := public.allocation_evidence(
      (select a from public.task_allocations a where a.id = v_sub.allocation_id),
      v_sub.learner_ids[1]);
    if not e ? 'video' then raise exception 'evidence: the task doesn''t ask for this'; end if;
    if (select count(*) from public.submission_items i
         where i.submission_id = p_submission and i.type::text = 'video')
       >= coalesce((e->'video'->>'max')::int, 1) then
      raise exception 'evidence: no more videos';
    end if;
  end if;
  if p_has_audio and (public.video_sound_forced_off(p_submission)
                      or coalesce(e->'video'->>'sound', '') = 'off') then
    raise exception 'sound: this video must be silent';
  end if;
  if p_face_check = 'off' then
    -- A teacher's override, for formal work only (spec §3.3).
    if v_adult is null or v_sub.allocation_id is null
       or not public.is_class_staff((select a.class_id from public.task_allocations a
                                      where a.id = v_sub.allocation_id)) then
      raise exception 'face check: re-record without faces';
    end if;
  elsif p_face_check is distinct from 'passed' then
    raise exception 'face check: re-record without faces';
  end if;
  if coalesce(p_source, '') not in ('camera', 'collect') then
    raise exception 'evidence: record with the camera';
  end if;
  if (select count(*) from public.submission_items i where i.submission_id = p_submission
      and i.object_key is not null) >= v_sub.files_expected then
    raise exception 'All this submission''s files are in';
  end if;
  insert into public.learner_quota (learner_id) values (v_quota) on conflict do nothing;
  select used_bytes, limit_bytes into v_used, v_limit from public.learner_quota
    where learner_id = v_quota;
  if v_used + p_bytes > v_limit and v_sub.allocation_id is null then
    raise exception 'quota: storage is full';
  end if;
  insert into public.video_tickets (submission_id, learner_id, position, content_type, bytes,
      sha256, duration_s, has_audio, face_check, source, captured_at, is_test)
    values (p_submission, v_quota, p_position, p_content_type, p_bytes, p_sha256, p_duration,
      p_has_audio, p_face_check::public.face_check, p_source::public.submission_source,
      p_captured_at, (select v.label_test from public.video_settings v))
    returning id into v_ticket;
  return v_ticket;
end
$$;

drop function public.my_video_rules(uuid);
create function public.my_video_rules(p_allocation uuid default null)
returns table (allowed boolean, sound_locked boolean, label_test boolean, max_clips int,
  max_seconds int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  a public.task_allocations;
  e jsonb;
  v_orgs uuid[];
begin
  if v_learner is null then raise exception 'Sign in as a learner' using errcode = '42501'; end if;
  select array_agg(distinct c.organisation_id) into v_orgs
    from public.class_learners cl join public.classes c on c.id = cl.class_id
   where cl.learner_id = v_learner;
  if p_allocation is not null then
    select * into a from public.task_allocations where id = p_allocation;
    if a.id is null or not public.allocation_has(a, v_learner) then
      raise exception 'This task isn''t yours' using errcode = '42501';
    end if;
    e := public.allocation_evidence(a, v_learner);
    v_orgs := array_append(coalesce(v_orgs, '{}'), public.allocation_org(a.id));
  end if;
  return query select
    public.legal_switch_on('video')
      and (select v.enabled from public.video_settings v)
      and not exists (select 1 from public.video_org_settings o
                       where not o.enabled and o.organisation_id = any (coalesce(v_orgs, '{}')))
      -- MOD-g4al: the sub-switch, for the platform and for each of the learner's schools.
      and coalesce(public.module_sub_on('submissions.video'), false)
      and not exists (select 1 from unnest(coalesce(v_orgs, '{}')) o(id)
                       where o.id is not null
                         and not coalesce(public.module_sub_on('submissions.video', o.id), false))
      and public.has_video_consent(v_learner)
      and (p_allocation is null or e ? 'video'),
    (select v.force_sound_off from public.video_settings v)
      or exists (select 1 from public.video_org_settings o
                  where o.force_sound_off and o.organisation_id = any (coalesce(v_orgs, '{}')))
      or coalesce(e->'video'->>'sound', '') = 'off',
    (select v.label_test from public.video_settings v),
    case when p_allocation is null then 1
         else least(greatest(coalesce((e->'video'->>'max')::int, 1), 1), 2) end,
    -- MOD-g4bh: the phone stops recording here.
    public.video_seconds_for(v_orgs);
end
$$;
revoke all on function public.my_video_rules(uuid) from public, anon, authenticated;
grant execute on function public.my_video_rules(uuid) to authenticated;
