-- Submissions S1, part a (docs/specs/submissions.md §5, §7, §9; ADR-0023): what a learner hands
-- in for a lesson, its items, feedback, the 50 MB quota and the files' upload tickets.
-- Files (code, photos) live in R2 behind the files service on /files/ (apps/files), the only
-- holder of the bucket; the database decides who may upload or see each file. Notes and
-- answer-sheet codes are kept here as text. Names are never kept in a submission.

create type public.submission_context as enum ('lesson');
create type public.submission_status as enum ('handed_in', 'feedback', 'changes_requested');
create type public.submission_item_type as enum ('code', 'photo', 'notes', 'answer_sheet', 'file');
create type public.submission_source as enum ('camera', 'gallery', 'editor', 'upload', 'collect');
create type public.face_check as enum ('passed', 'blurred', 'off');
create type public.submission_feedback_kind as enum ('well_done', 'try_again', 'see_me');

-- One hand-in. Its id is made on the phone (ADR-0014), so sending it twice is harmless.
create table public.submissions (
  id text primary key check (id ~ '^[0-9a-f]{32,64}$'),
  context public.submission_context not null default 'lesson',
  context_ref text not null check (context_ref ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'),
  learner_ids uuid[] not null check (cardinality(learner_ids) between 1 and 6),
  submitted_by_learner uuid references public.learners (id) on delete set null,
  submitted_by_adult uuid references auth.users (id) on delete set null,
  status public.submission_status not null default 'handed_in',
  version int not null check (version between 1 and 100),
  files_expected int not null default 0 check (files_expected between 0 and 12),
  recorded_at timestamptz not null,
  handed_in_at timestamptz not null default now(),
  due_at timestamptz,
  late boolean not null default false,
  evidence_hash text check (evidence_hash ~ '^[0-9a-f]{64}$'),
  locked_at timestamptz
);
create index submissions_ref on public.submissions (context_ref, handed_in_at);
create index submissions_learners on public.submissions using gin (learner_ids);

create table public.submission_items (
  id uuid primary key default gen_random_uuid(),
  submission_id text not null references public.submissions (id) on delete cascade,
  type public.submission_item_type not null,
  position int not null check (position between 0 and 20),
  -- Files: the key in R2 (sub/<submission>/<item>), its size and hash.
  object_key text unique check (object_key ~ '^sub/[0-9a-f]{32,64}/[0-9a-f-]{36}$'),
  content_type text check (content_type in ('image/webp', 'image/jpeg', 'application/json')),
  bytes int check (bytes between 1 and 204800),
  sha256 text check (sha256 ~ '^[0-9a-f]{64}$'),
  -- Photos (§3.2): what the on-device face check did, the guided shot and a short description.
  face_check public.face_check,
  shot text check (shot ~ '^[a-z]+(-[a-z]+)*$'),
  description text check (length(description) between 2 and 120),
  -- Code (§3.1): did it run in the simulator. Notes (§3.4): the prompt and the words.
  runs boolean,
  prompt text check (prompt in ('made', 'tested', 'improved')),
  body text check (length(body) between 1 and 500),
  -- Answer sheet (§3.5).
  sheet_code text check (sheet_code ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}-([a-z]{2,3}-)?[0-9a-f]{6}$'),
  source public.submission_source,
  captured_at timestamptz,
  received_at timestamptz not null default now(),
  hidden_at timestamptz,
  is_test boolean not null default false,
  unique (submission_id, position),
  check ((type in ('code', 'photo', 'file')) = (object_key is not null)),
  check (type <> 'photo' or (face_check is not null and description is not null)),
  check (type <> 'notes' or (prompt is not null and body is not null)),
  check (type <> 'answer_sheet' or sheet_code is not null)
);

create table public.submission_feedback (
  id uuid primary key default gen_random_uuid(),
  submission_id text not null references public.submissions (id) on delete cascade,
  given_by uuid references auth.users (id) on delete set null,
  kind public.submission_feedback_kind not null,
  comment text check (length(comment) between 1 and 280),
  changes_requested boolean not null default false,
  given_at timestamptz not null default now()
);

-- FR-S12: 50 MB a learner; warning at 80% (shown by the app).
create table public.learner_quota (
  learner_id uuid primary key references public.learners (id) on delete cascade,
  used_bytes bigint not null default 0 check (used_bytes >= 0),
  limit_bytes bigint not null default 52428800
);

-- A five-minute ticket to upload one file, given to the learner's session and used by the files
-- service (which then stores the file and records the item).
create table public.upload_tickets (
  id uuid primary key default gen_random_uuid(),
  submission_id text not null references public.submissions (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  type public.submission_item_type not null check (type in ('code', 'photo', 'file')),
  position int not null check (position between 0 and 20),
  content_type text not null,
  bytes int not null check (bytes between 1 and 204800),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  meta jsonb not null default '{}',
  expires_at timestamptz not null default now() + interval '5 minutes'
);

-- Files whose rows are gone (account deleted, retention): the files service deletes them from R2.
create table public.files_to_delete (
  object_key text primary key,
  queued_at timestamptz not null default now()
);

create function public.queue_file_delete() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.object_key is not null then
    insert into public.files_to_delete (object_key) values (old.object_key) on conflict do nothing;
    update public.learner_quota q set used_bytes = greatest(0, q.used_bytes - coalesce(old.bytes, 0))
      where q.learner_id = any (
        select unnest(s.learner_ids) from public.submissions s where s.id = old.submission_id);
  end if;
  return old;
end;
$$;
create trigger submission_items_files after delete on public.submission_items
  for each row execute function public.queue_file_delete();

-- --- Who may see ---------------------------------------------------------------------------

/** A learner on the submission, their guardian, or staff who see one of them (spec §2, §7). */
create function public.sees_submission(p_submission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.submissions s, unnest(s.learner_ids) l(id)
    where s.id = p_submission
      and (l.id = public.current_learner() or public.is_guardian(l.id)
        or public.staff_sees_learner(l.id)))
$$;

alter table public.submissions enable row level security;
alter table public.submission_items enable row level security;
alter table public.submission_feedback enable row level security;
alter table public.learner_quota enable row level security;
alter table public.upload_tickets enable row level security;
alter table public.files_to_delete enable row level security;
revoke all on public.submissions, public.submission_items, public.submission_feedback,
  public.learner_quota, public.upload_tickets, public.files_to_delete from anon, authenticated;

create policy who_may on public.submissions for select to authenticated
  using (public.sees_submission(id));
grant select on public.submissions to authenticated;
create policy who_may on public.submission_items for select to authenticated
  using (hidden_at is null and public.sees_submission(submission_id));
grant select (id, submission_id, type, position, object_key, content_type, bytes, face_check,
  shot, description, runs, prompt, body, sheet_code, source, captured_at, received_at)
  on public.submission_items to authenticated;
create policy who_may on public.submission_feedback for select to authenticated
  using (public.sees_submission(submission_id));
grant select on public.submission_feedback to authenticated;
create policy who_may on public.learner_quota for select to authenticated
  using (learner_id = public.current_learner() or public.is_guardian(learner_id)
    or public.staff_sees_learner(learner_id));
grant select on public.learner_quota to authenticated;

-- --- Handing in ----------------------------------------------------------------------------

/**
 * A learner hands in a lesson's work (§4.1): the text items now, files afterwards through the
 * files service. Idempotent by id. Each hand-in of the same lesson is a new version; every
 * version is kept.
 */
create function public.hand_in(p_id text, p_lesson text, p_recorded_at timestamptz,
  p_items jsonb, p_files int) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_version int;
  v_item jsonb;
  v_pos int := 0;
begin
  if v_learner is null then raise exception 'Sign in as a learner to hand in work'; end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'A parent has not agreed to keep this learner''s work';
  end if;
  select version into v_version from public.submissions where id = p_id;
  if found then return v_version; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 8 then
    raise exception 'Too many items';
  end if;
  if p_files is null or p_files < 0 or p_files > 6 then raise exception 'Too many files'; end if;
  if jsonb_array_length(p_items) + p_files = 0 then raise exception 'Nothing to hand in'; end if;
  if p_recorded_at > now() + interval '5 minutes' then
    raise exception 'The phone''s clock is ahead';
  end if;
  select coalesce(max(version), 0) + 1 into v_version from public.submissions
    where context_ref = p_lesson and v_learner = any (learner_ids);
  insert into public.submissions (id, context_ref, learner_ids, submitted_by_learner, version,
      files_expected, recorded_at)
    values (p_id, p_lesson, array[v_learner], v_learner, v_version, p_files, p_recorded_at);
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
revoke all on function public.hand_in(text, text, timestamptz, jsonb, int) from public, anon;
grant execute on function public.hand_in(text, text, timestamptz, jsonb, int) to authenticated;

/**
 * Asked by the files service with the learner's session, before it stores a file: may this
 * learner add it to this submission, within the quota (FR-S12)? Returns a five-minute ticket.
 */
create function public.begin_upload(p_submission text, p_type public.submission_item_type,
  p_position int, p_content_type text, p_bytes int, p_sha256 text, p_meta jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_used bigint;
  v_limit bigint;
  v_ticket uuid;
begin
  if v_learner is null then raise exception 'Sign in as a learner to hand in work'; end if;
  if not exists (select 1 from public.submissions s where s.id = p_submission
      and s.submitted_by_learner = v_learner and s.locked_at is null) then
    raise exception 'Not your submission';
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
  if (select count(*) from public.submission_items i where i.submission_id = p_submission
      and i.object_key is not null)
     >= (select files_expected from public.submissions where id = p_submission) then
    raise exception 'All this submission''s files are in';
  end if;
  insert into public.learner_quota (learner_id) values (v_learner) on conflict do nothing;
  select used_bytes, limit_bytes into v_used, v_limit from public.learner_quota
    where learner_id = v_learner;
  if v_used + p_bytes > v_limit then raise exception 'quota: storage is full'; end if;
  insert into public.upload_tickets (submission_id, learner_id, type, position, content_type,
      bytes, sha256, meta)
    values (p_submission, v_learner, p_type, p_position, p_content_type, p_bytes, p_sha256,
      coalesce(p_meta, '{}'))
    returning id into v_ticket;
  return v_ticket;
end;
$$;
revoke all on function public.begin_upload(text, public.submission_item_type, int, text, int,
  text, jsonb) from public, anon;
grant execute on function public.begin_upload(text, public.submission_item_type, int, text, int,
  text, jsonb) to authenticated;

/**
 * The files service, once the file is stored under the key it made: records the item and counts
 * it against the quota. Repeating a used ticket returns the same key.
 */
create function public.finish_upload(p_ticket uuid, p_key text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.upload_tickets;
begin
  select * into v from public.upload_tickets where id = p_ticket and expires_at > now();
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
      content_type, bytes, sha256, face_check, shot, description, runs, source, captured_at)
    values (p_ticket, v.submission_id, v.type, v.position, p_key, v.content_type, v.bytes,
      v.sha256, (v.meta->>'face_check')::public.face_check, v.meta->>'shot',
      v.meta->>'description', (v.meta->>'runs')::boolean,
      coalesce((v.meta->>'source')::public.submission_source, 'editor'),
      (v.meta->>'captured_at')::timestamptz)
    on conflict (submission_id, position) do nothing;
  update public.learner_quota set used_bytes = used_bytes + v.bytes
    where learner_id = v.learner_id;
  delete from public.upload_tickets where id = p_ticket;
  return p_key;
end;
$$;
revoke all on function public.finish_upload(uuid, text) from public, anon, authenticated;

/** The files service: which of these files may the caller see (§7)? Hidden files never. */
create function public.files_i_may_see(p_keys text[]) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select i.object_key from public.submission_items i
  where i.object_key = any (p_keys[1:50]) and i.hidden_at is null
    and public.sees_submission(i.submission_id)
$$;
revoke all on function public.files_i_may_see(text[]) from public, anon;
grant execute on function public.files_i_may_see(text[]) to authenticated;

/** The files service's clean-up: files to remove from R2, then mark them done. */
create function public.files_to_remove(p_limit int default 100) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select object_key from public.files_to_delete order by queued_at limit least(p_limit, 500)
$$;
revoke all on function public.files_to_remove(int) from public, anon, authenticated;

create function public.files_removed(p_keys text[]) returns void
language sql security definer
set search_path = ''
as $$
  delete from public.files_to_delete where object_key = any (p_keys);
  delete from public.upload_tickets where expires_at < now() - interval '1 day';
$$;
revoke all on function public.files_removed(text[]) from public, anon, authenticated;

/** A learner's storage: used, limit and whether to warn (80%, FR-S12). */
create function public.my_storage() returns table (used_bytes bigint, limit_bytes bigint,
  warn boolean, full_now boolean)
language sql stable security definer
set search_path = ''
as $$
  select coalesce(q.used_bytes, 0), coalesce(q.limit_bytes, 52428800),
    coalesce(q.used_bytes, 0) >= coalesce(q.limit_bytes, 52428800) * 0.8,
    coalesce(q.used_bytes, 0) >= coalesce(q.limit_bytes, 52428800)
  from (select public.current_learner() as id) me
  left join public.learner_quota q on q.learner_id = me.id
  where me.id is not null
$$;
revoke all on function public.my_storage() from public, anon;
grant execute on function public.my_storage() to authenticated;

-- Work goes with the learner (§7 retention: deleted with the account, M5 dormancy): their own
-- submissions are deleted (and their files queued for removal); a team's keep the others.
create function public.drop_learner_submissions() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.submissions where learner_ids = array[old.id] and locked_at is null;
  update public.submissions set learner_ids = array_remove(learner_ids, old.id)
    where old.id = any (learner_ids) and cardinality(learner_ids) > 1;
  return old;
end;
$$;
create trigger learners_submissions before delete on public.learners
  for each row execute function public.drop_learner_submissions();

grant execute on function public.finish_upload(uuid, text) to service_role;
grant execute on function public.files_to_remove(int) to service_role;
grant execute on function public.files_removed(text[]) to service_role;
