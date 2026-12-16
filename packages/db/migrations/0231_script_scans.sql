-- Scanned paper scripts (assessment ASM-9a; FR-M6, H-8, §5.11 opt-in C; lawyer review §3.2):
-- the class's teacher photographs each page of a learner's paper script with guided capture, the
-- name area covered on the phone before upload (about 150 KB a page). Pages are stored by the
-- files service under random keys, linked to the allocation and the learner (found by Learner ID
-- or the class list), never by name.
--   * Behind the `script_scans` legal switch, off until the lawyer signs off, and only for schools
--     with opt-in C (which needs B and the district's agreement). The server checks (H-8).
--   * The class's teachers and the SMT see the pages (the DH moderates from them); learners and
--     parents don't, and nothing is public. AI moderation of scans comes later (ASM-9c).
--   * Withdrawal: when the school turns C off (or B, which ends C), its scans are deleted by the
--     files service's hourly clean-up once C has been off for 7 days (a grace for a mistaken
--     tap), well inside the 30 days the spec promises. Retention follows the formal records.

insert into public.legal_switches (key, about, review_ref) values
  ('script_scans',
   'Scanned paper scripts in formal assessment (ASM-9): the teacher photographs a learner''s script with the name area covered, for schools that opted in to scans (opt-in C) with the district''s agreement (assessment §5.11, FR-M6).',
   'AI checks, AI first moderation and script scans (lawyer review §3.2)');

alter table public.formal_enrolments add column scans_off_at timestamptz;

/** When C goes off, remember when, so the clean-up can delete the school's scans. */
create function public.formal_scans_off() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.scans and not new.scans then new.scans_off_at := now();
  elsif new.scans then new.scans_off_at := null;
  end if;
  return new;
end
$$;
create trigger formal_enrolments_scans_off before update of scans on public.formal_enrolments
  for each row execute function public.formal_scans_off();

/** May this school scan scripts: the switch on, formal, and opt-in C with the district's agreement. */
create function public.scans_on(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.legal_switch_on('script_scans') and public.formal_active(p_org)
    and coalesce((select e.scans and e.ai_moderation and e.district_agreed_at is not null
                    from public.formal_enrolments e where e.organisation_id = p_org), false)
$$;

create table public.script_scans (
  id uuid primary key,
  allocation_id uuid not null references public.task_allocations (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  page int not null check (page between 1 and 20),
  object_key text not null unique,
  content_type text not null check (content_type in ('image/webp', 'image/jpeg')),
  bytes int not null check (bytes between 1 and 204800),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  -- The phone covered the name area before upload (FR-M6): a scan is never kept without it.
  name_covered boolean not null check (name_covered),
  uploaded_by uuid references auth.users (id) on delete set null,
  uploaded_at timestamptz not null default now(),
  unique (allocation_id, learner_id, page)
);
create table public.scan_tickets (
  id uuid primary key default gen_random_uuid(),
  allocation_id uuid not null references public.task_allocations (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  page int not null check (page between 1 and 20),
  content_type text not null,
  bytes int not null check (bytes between 1 and 204800),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  adult uuid not null,
  expires_at timestamptz not null default now() + interval '5 minutes'
);
alter table public.script_scans enable row level security;
alter table public.scan_tickets enable row level security;
revoke all on public.script_scans, public.scan_tickets from public, anon, authenticated;

create function public.queue_scan_delete() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.files_to_delete (object_key) values (old.object_key) on conflict do nothing;
  return old;
end
$$;
create trigger script_scans_files after delete on public.script_scans
  for each row execute function public.queue_scan_delete();

/**
 * The files service asks, as the teacher, for a five-minute ticket to store one page of a learner's
 * script (a new page, or one taken again). The name area must have been covered on the phone.
 */
create function public.begin_scan_upload(p_allocation uuid, p_learner uuid, p_page int,
  p_content_type text, p_bytes int, p_sha256 text, p_name_covered boolean) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_adult uuid := public.current_adult();
  v_id uuid;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if v_adult is null or a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teachers scan scripts' using errcode = '42501';
  end if;
  if not public.scans_on(public.allocation_org(a.id)) then
    raise exception 'scans are not on for this school' using errcode = '42501';
  end if;
  if not public.allocation_has(a, p_learner) then
    raise exception 'this learner is not on the task' using errcode = '22023';
  end if;
  if not coalesce(p_name_covered, false) then
    raise exception 'cover the name area before the page is stored' using errcode = '22023';
  end if;
  if p_page is null or p_page not between 1 and 20 then
    raise exception 'a script has pages 1 to 20' using errcode = '22023';
  end if;
  if p_content_type not in ('image/webp', 'image/jpeg') then
    raise exception 'a page is a photo' using errcode = '22023';
  end if;
  insert into public.scan_tickets (allocation_id, learner_id, page, content_type, bytes, sha256,
      adult)
    values (a.id, p_learner, p_page, p_content_type, p_bytes, p_sha256, v_adult)
    returning id into v_id;
  return v_id;
end
$$;

/** The files service records the stored page (replacing an earlier one of the same page). */
create function public.finish_scan_upload(p_ticket uuid, p_key text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.scan_tickets;
begin
  select * into v from public.scan_tickets where id = p_ticket and expires_at > now();
  if not found then
    if exists (select 1 from public.script_scans where object_key = p_key) then return p_key; end if;
    raise exception 'Upload ticket expired';
  end if;
  if p_key <> 'scan/' || replace(v.allocation_id::text, '-', '') || '/' || p_ticket::text then
    raise exception 'Wrong key';
  end if;
  delete from public.script_scans
   where allocation_id = v.allocation_id and learner_id = v.learner_id and page = v.page;
  insert into public.script_scans (id, allocation_id, learner_id, page, object_key, content_type,
      bytes, sha256, name_covered, uploaded_by)
    values (p_ticket, v.allocation_id, v.learner_id, v.page, p_key, v.content_type, v.bytes,
      v.sha256, true, v.adult);
  delete from public.scan_tickets where id = p_ticket;
  perform public.write_audit('assessment.script_scan', v.allocation_id::text, null,
    jsonb_build_object('learner', v.learner_id, 'page', v.page), null);
  return p_key;
end
$$;

/** The pages scanned for an allocation, for the class's teachers and the SMT. */
create function public.script_scans_for(p_allocation uuid)
returns table (learner_id uuid, page int, object_key text, uploaded_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v_org uuid;
begin
  select * into a from public.task_allocations where id = p_allocation;
  v_org := public.allocation_org(a.id);
  if a.id is null or not (public.is_class_staff(a.class_id) or public.is_smt(v_org)) then
    raise exception 'only the class''s teachers and the SMT see scans' using errcode = '42501';
  end if;
  if not public.scans_on(v_org) then return; end if;
  return query select s.learner_id, s.page, s.object_key, s.uploaded_at
    from public.script_scans s where s.allocation_id = a.id
   order by s.learner_id, s.page;
end
$$;

/** Whether this school scans, for the markbook (no error for staff of a school without scans). */
create function public.scans_open(p_allocation uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.scans_on(public.allocation_org(a.id)) and public.is_class_staff(a.class_id)
    from public.task_allocations a where a.id = p_allocation
$$;

/** The class's teacher deletes a page (taken by mistake, or the wrong learner). */
create function public.delete_script_scan(p_allocation uuid, p_learner uuid, p_page int)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teachers delete scans' using errcode = '42501';
  end if;
  delete from public.script_scans
   where allocation_id = a.id and learner_id = p_learner and page = p_page;
  if found then
    perform public.write_audit('assessment.script_scan_delete', a.id::text, null,
      jsonb_build_object('learner', p_learner, 'page', p_page), null);
  end if;
end
$$;

/** The files service: which of these scans may the caller see (links for 10 minutes)? */
create function public.scan_files_i_may_see(p_keys text[]) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select s.object_key from public.script_scans s
    join public.task_allocations a on a.id = s.allocation_id
   where s.object_key = any (p_keys[1:50])
     and public.scans_on(public.allocation_org(a.id))
     and (public.is_class_staff(a.class_id) or public.is_smt(public.allocation_org(a.id)))
$$;

/**
 * The files service's hourly clean-up: scans of schools whose opt-in C has been off for 7 days
 * are deleted (their files queued for removal). Returns how many pages.
 */
create function public.script_scans_sweep() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  n int;
begin
  delete from public.scan_tickets where expires_at < now() - interval '1 day';
  with gone as (
    delete from public.script_scans s
     using public.task_allocations a
     where a.id = s.allocation_id
       and exists (select 1 from public.formal_enrolments e
                    where e.organisation_id = public.allocation_org(a.id)
                      and not e.scans and e.scans_off_at < now() - interval '7 days')
    returning 1
  )
  select count(*) into n from gone;
  return n;
end
$$;

revoke all on function public.formal_scans_off(), public.queue_scan_delete(),
  public.scans_on(uuid) from public, anon, authenticated;
revoke all on function public.begin_scan_upload(uuid, uuid, int, text, int, text, boolean),
  public.script_scans_for(uuid), public.scans_open(uuid),
  public.delete_script_scan(uuid, uuid, int), public.scan_files_i_may_see(text[])
  from public, anon;
grant execute on function public.begin_scan_upload(uuid, uuid, int, text, int, text, boolean),
  public.script_scans_for(uuid), public.scans_open(uuid),
  public.delete_script_scan(uuid, uuid, int), public.scan_files_i_may_see(text[])
  to authenticated;
revoke all on function public.finish_scan_upload(uuid, text), public.script_scans_sweep()
  from public, anon, authenticated;
grant execute on function public.finish_scan_upload(uuid, text), public.script_scans_sweep()
  to service_role;
