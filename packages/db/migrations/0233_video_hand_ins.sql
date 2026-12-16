-- Short video hand-ins (submissions S6, SUB-6a; spec §3.3, §6.1 rule 6; lawyer review §2.2a):
-- up to 15 seconds of a robot working, for builds where movement is the evidence.
--   * Behind the `video` legal switch, off until the lawyer signs off §2.2a, and the parent's own
--     consent to video (a new consent control, off by default; an adult's own learner profile
--     gives its own). The server checks both.
--   * Back-office settings, no code release: the platform master switch (on for testing before
--     launch, spec §3.3), a school's or club's own switch, "force sound off" at both levels, and
--     "hide existing videos". Every change is audited.
--   * Sound is off unless the learner turned it on; a forced-off level or the task's own lock
--     refuses a clip with sound. A clip with a face is refused (re-record), except a teacher's
--     override for a formal task (face_check 'off').
--   * Seen only by the learner, the class's teachers and, for formal work, the SMT moderating it
--     (and external moderators by link). Never parents, never public, never sent to AI: the AI
--     routes only take code and photos.
--   * Test clips: while `label_test` is on (before launch), clips are marked as tests and the
--     owner can purge them before launch.

insert into public.legal_switches (key, about, review_ref) values
  ('video',
   'Short video hand-ins (up to 15 seconds, sound off by default, face check on the phone), seen only by the learner, their teachers and the school''s moderators; never public or sent to AI (submissions §3.3, §6.1).',
   'AI checks of hand-ins and video (lawyer review §2.2a)');

alter type public.consent_control add value if not exists 'video';
alter type public.submission_item_type add value if not exists 'video';

-- Video items: a longer clip, its length and whether it has sound.
alter table public.submission_items
  add column duration_s numeric(4, 1) check (duration_s is null or (duration_s > 0 and duration_s <= 15.5)),
  add column has_audio boolean;

do $$
declare c record;
begin
  for c in select conname, pg_get_constraintdef(oid) d from pg_constraint
            where conrelid = 'public.submission_items'::regclass and contype = 'c'
  loop
    if (c.d like '%object_key IS NOT NULL%' and c.d like '%photo%' and c.d like '%file%')
       or (c.d like '%bytes%' and c.d like '%204800%')
       or (c.d like '%content_type%' and c.d like '%image/webp%') then
      execute format('alter table public.submission_items drop constraint %I', c.conname);
    end if;
  end loop;
end
$$;

alter table public.submission_items
  add constraint submission_items_file_kinds
    check ((object_key is not null) = (type::text in ('code', 'photo', 'file', 'video'))),
  add constraint submission_items_bytes
    check (bytes between 1 and 2097152 and (duration_s is not null or bytes <= 204800)),
  add constraint submission_items_content_type
    check (content_type in ('image/webp', 'image/jpeg', 'application/json', 'video/webm',
                            'video/mp4')),
  add constraint submission_items_video
    check ((coalesce(content_type, '') like 'video/%') = (duration_s is not null)
           and (duration_s is null or (face_check is not null and has_audio is not null)));

create table public.video_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  force_sound_off boolean not null default false,
  hide_existing boolean not null default false,
  label_test boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.video_settings default values;

create table public.video_org_settings (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  enabled boolean not null default true,
  force_sound_off boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.video_tickets (
  id uuid primary key default gen_random_uuid(),
  submission_id text not null references public.submissions (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  position int not null check (position between 8 and 20),
  content_type text not null check (content_type in ('video/webm', 'video/mp4')),
  bytes int not null check (bytes between 1 and 2097152),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  duration_s numeric(4, 1) not null check (duration_s > 0 and duration_s <= 15.5),
  has_audio boolean not null,
  face_check public.face_check not null,
  source public.submission_source not null,
  captured_at timestamptz,
  is_test boolean not null,
  expires_at timestamptz not null default now() + interval '5 minutes'
);

alter table public.video_settings enable row level security;
alter table public.video_org_settings enable row level security;
alter table public.video_tickets enable row level security;
revoke all on public.video_settings, public.video_org_settings, public.video_tickets
  from public, anon, authenticated;

/** The schools and clubs a hand-in belongs to: its class, its formal task's, its learners' classes. */
create function public.submission_orgs(p_submission text) returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select c.organisation_id from public.submissions s
    join public.classes c on c.id = s.class_id where s.id = p_submission
  union
  select public.allocation_org(s.allocation_id) from public.submissions s
   where s.id = p_submission and s.allocation_id is not null
  union
  select c.organisation_id from public.submissions s, unnest(s.learner_ids) l(id)
    join public.class_learners cl on cl.learner_id = l.id
    join public.classes c on c.id = cl.class_id
   where s.id = p_submission
$$;

/** May videos be handed in here: the legal switch, the platform switch and every school's own. */
create function public.video_on(p_submission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.legal_switch_on('video')
    and (select v.enabled from public.video_settings v)
    and not exists (select 1 from public.video_org_settings o
                     where not o.enabled
                       and o.organisation_id in (select public.submission_orgs(p_submission)))
$$;

/** Is sound forced off here (the platform or any of the hand-in's schools). */
create function public.video_sound_forced_off(p_submission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select v.force_sound_off from public.video_settings v)
    or exists (select 1 from public.video_org_settings o
                where o.force_sound_off
                  and o.organisation_id in (select public.submission_orgs(p_submission)))
$$;

/** Whether this learner may hand in videos: a parent's consent, or their own as an adult. */
create function public.has_video_consent(p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.consents c
    where c.learner_id = p_learner and c.control::text = 'video' and c.withdrawn_at is null)
$$;

/** A parent or guardian (or an adult for their own learner profile) turns video on or off. */
create function public.set_video_consent(p_learner uuid, p_on boolean, p_notice text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not (public.is_guardian(p_learner)
          or exists (select 1 from public.learners l
                      where l.id = p_learner and l.self_user_id = v_user)) then
    raise exception 'only the child''s parent or guardian can change that' using errcode = '42501';
  end if;
  if p_on then
    if coalesce(p_notice, '') !~ '^[0-9]+(\.[0-9]+)*$' then
      raise exception 'notice version?' using errcode = '22023';
    end if;
    if not public.has_video_consent(p_learner) then
      insert into public.consents (learner_id, user_id, control, notice_version)
      values (p_learner, v_user, 'video'::text::public.consent_control, p_notice);
    end if;
  else
    update public.consents set withdrawn_at = now()
     where learner_id = p_learner and control::text = 'video' and withdrawn_at is null;
  end if;
end
$$;

/** Whether each of the parent's children may hand in videos (Your children). */
create function public.my_children_video()
returns table (learner_id uuid, video boolean)
language sql stable security definer
set search_path = ''
as $$
  select g.learner_id, public.has_video_consent(g.learner_id)
    from public.learner_guardians g where g.user_id = public.current_adult()
$$;

/** Who may watch a hand-in's video: the learner, their teachers, the SMT moderating it. */
create function public.sees_video(p_submission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.submissions s, unnest(s.learner_ids) l(id)
    where s.id = p_submission
      and ((l.id = public.current_learner()
            and not (select v.hide_existing from public.video_settings v))
           or public.staff_sees_learner(l.id)))
  or exists (select 1 from public.task_marks tm
      join public.moderations m on m.allocation_id = tm.allocation_id
     where tm.submission_id = p_submission and tm.learner_id = any (m.sample)
       and public.is_smt(public.allocation_org(m.allocation_id)))
$$;

/** The files service: which files may the caller see? A video only as sees_video says. */
create or replace function public.files_i_may_see(p_keys text[]) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select i.object_key from public.submission_items i
  where i.object_key = any (p_keys[1:50]) and i.hidden_at is null
    and case when i.type::text = 'video' then public.sees_video(i.submission_id)
             else public.sees_submission(i.submission_id) end
$$;

/** What the phone needs before recording: may it, and must sound stay off. */
create function public.video_rules(p_submission text) returns table (allowed boolean,
  sound_locked boolean, label_test boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.submissions;
  e jsonb;
begin
  select * into s from public.submissions where id = p_submission;
  if s.id is null or not (s.submitted_by_learner = public.current_learner()
                          or s.submitted_by_adult = public.current_adult()) then
    raise exception 'Not your submission' using errcode = '42501';
  end if;
  if s.allocation_id is not null then
    e := public.allocation_evidence(
      (select a from public.task_allocations a where a.id = s.allocation_id), s.learner_ids[1]);
  end if;
  return query select
    public.video_on(p_submission)
      and (select bool_and(public.has_video_consent(l)) from unnest(s.learner_ids) l)
      and (s.allocation_id is null or e ? 'video'),
    public.video_sound_forced_off(p_submission) or coalesce(e->'video'->>'sound', '') = 'off',
    (select v.label_test from public.video_settings v);
end
$$;

/**
 * The files service asks to store one clip: the caller's own unlocked hand-in, every learner's
 * consent, the switches, at most 15 seconds and 2 MB, sound as allowed, the face check passed
 * (or a teacher's override for a formal task). Returns a five-minute ticket.
 */
create function public.begin_video_upload(p_submission text, p_position int,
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
  if p_duration is null or p_duration <= 0 or p_duration > 15.5 then
    raise exception 'video: at most 15 seconds';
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

/** The files service stored the clip: record it (once). */
create function public.finish_video_upload(p_ticket uuid, p_key text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare v public.video_tickets;
begin
  select * into v from public.video_tickets where id = p_ticket and expires_at > now();
  if not found then
    if exists (select 1 from public.submission_items where object_key = p_key) then
      return p_key;
    end if;
    raise exception 'Upload ticket expired';
  end if;
  if p_key <> 'sub/' || v.submission_id || '/' || p_ticket::text then
    raise exception 'Wrong key';
  end if;
  insert into public.submission_items (id, submission_id, type, position, object_key,
      content_type, bytes, sha256, face_check, duration_s, has_audio, source, captured_at,
      is_test)
    values (p_ticket, v.submission_id, 'video'::text::public.submission_item_type, v.position,
      p_key, v.content_type, v.bytes, v.sha256, v.face_check, v.duration_s, v.has_audio,
      v.source, v.captured_at, v.is_test)
    on conflict (submission_id, position) do nothing;
  update public.learner_quota set used_bytes = used_bytes + v.bytes
    where learner_id = v.learner_id;
  delete from public.video_tickets where id = p_ticket;
  return p_key;
end
$$;

/** Owner: the platform's video settings (audited, with a reason). Unknown keys raise. */
create function public.video_settings_update(p_changes jsonb, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  before jsonb;
  k text;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner can change video settings' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'a reason of at least 10 characters is needed';
  end if;
  for k in select jsonb_object_keys(p_changes) loop
    if k not in ('enabled', 'force_sound_off', 'hide_existing', 'label_test')
       or jsonb_typeof(p_changes->k) <> 'boolean' then
      raise exception 'unknown setting %', k;
    end if;
  end loop;
  select to_jsonb(v) into before from public.video_settings v;
  update public.video_settings set
    enabled = coalesce((p_changes->>'enabled')::boolean, enabled),
    force_sound_off = coalesce((p_changes->>'force_sound_off')::boolean, force_sound_off),
    hide_existing = coalesce((p_changes->>'hide_existing')::boolean, hide_existing),
    label_test = coalesce((p_changes->>'label_test')::boolean, label_test),
    updated_at = now();
  perform public.write_audit('video.settings', 'platform', before,
    (select to_jsonb(v) from public.video_settings v), p_reason);
end
$$;

/** Owner: one school's or club's video switch and sound lock (audited, with a reason). */
create function public.video_org_set(p_org uuid, p_enabled boolean, p_force_sound_off boolean,
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare before jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner can change video settings' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'a reason of at least 10 characters is needed';
  end if;
  select to_jsonb(o) into before from public.video_org_settings o where organisation_id = p_org;
  insert into public.video_org_settings (organisation_id, enabled, force_sound_off)
    values (p_org, p_enabled, p_force_sound_off)
    on conflict (organisation_id) do update
      set enabled = excluded.enabled, force_sound_off = excluded.force_sound_off,
          updated_at = now();
  perform public.write_audit('video.org_settings', p_org::text, before,
    jsonb_build_object('enabled', p_enabled, 'force_sound_off', p_force_sound_off), p_reason);
end
$$;

/** Owner: delete every test clip before launch (spec §3.3). Returns how many. */
create function public.purge_test_videos(p_reason text) returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner can purge test clips' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 10 then
    raise exception 'a reason of at least 10 characters is needed';
  end if;
  delete from public.submission_items where type::text = 'video' and is_test;
  get diagnostics n = row_count;
  perform public.write_audit('video.purge_tests', 'platform', null,
    jsonb_build_object('deleted', n), p_reason);
  return n;
end
$$;

/** Back office: the settings, the schools' own and the weekly monitoring (counts only). */
create function public.video_overview() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'switch_on', public.legal_switch_on('video'),
    'settings', (select to_jsonb(v) - 'id' from public.video_settings v),
    'organisations', coalesce((select jsonb_agg(jsonb_build_object(
        'organisation_id', o.organisation_id, 'name', g.name, 'enabled', o.enabled,
        'force_sound_off', o.force_sound_off) order by g.name)
      from public.video_org_settings o join public.organisations g on g.id = o.organisation_id),
      '[]'),
    'weeks', coalesce((select jsonb_agg(w order by w->>'week' desc) from (
        select jsonb_build_object('week', date_trunc('week', i.received_at)::date,
          'clips', count(*), 'bytes', sum(i.bytes),
          'with_sound', count(*) filter (where i.has_audio),
          'face_override', count(*) filter (where i.face_check = 'off'),
          'tests', count(*) filter (where i.is_test)) w
          from public.submission_items i
         where i.type::text = 'video' and i.received_at > now() - interval '12 weeks'
         group by date_trunc('week', i.received_at)) x), '[]'));
end
$$;

revoke all on function public.submission_orgs(text), public.video_on(text),
  public.video_sound_forced_off(text), public.has_video_consent(uuid),
  public.sees_video(text), public.begin_video_upload(text, int, text, int, text, numeric,
  boolean, text, text, timestamptz), public.finish_video_upload(uuid, text),
  public.set_video_consent(uuid, boolean, text), public.my_children_video(),
  public.video_rules(text), public.video_settings_update(jsonb, text),
  public.video_org_set(uuid, boolean, boolean, text), public.purge_test_videos(text),
  public.video_overview()
  from public, anon, authenticated;
grant execute on function public.begin_video_upload(text, int, text, int, text, numeric,
  boolean, text, text, timestamptz), public.set_video_consent(uuid, boolean, text),
  public.my_children_video(), public.video_rules(text), public.video_settings_update(jsonb, text),
  public.video_org_set(uuid, boolean, boolean, text), public.purge_test_videos(text),
  public.video_overview()
  to authenticated;
grant execute on function public.finish_video_upload(uuid, text) to service_role;
