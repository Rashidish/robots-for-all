-- Foundations FO-c1 (spec docs/specs/foundations.md FO-10 to FO-13, FO-17; ADR-0028): the
-- foundation's own lessons, stored here and not in the repo.
--
-- A lesson is our lesson format: its front matter as JSON and its Markdown body. Only the lesson
-- store Worker (apps/lessonstore) writes the text, as the service role, after running our own
-- lesson checks; it first asks here, as the editor, for a five-minute ticket. A content checker who
-- is not the lesson's last editor publishes it, and only the text that was checked (its hash).
-- Members (learners in the foundation's classes, its staff) read published lessons through
-- foundation_lesson_for_me; anyone else gets nothing, the same as for a lesson that doesn't exist.
-- Everything is behind the foundations legal switch and the foundation's verification.

create table public.foundation_lessons (
  -- f- and ten letters or digits: fits the programme lesson ids (0162) and never looks like ours.
  id text primary key default ('f-' || substr(md5(gen_random_uuid()::text), 1, 10))
    check (id ~ '^f-[a-z0-9]{10}$'),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 80),
  phase smallint not null check (phase between 0 and 3),
  grades smallint[] not null,
  front jsonb not null check (jsonb_typeof(front) = 'object'),
  body text not null check (char_length(body) <= 60000),
  -- The hash the lesson store worked out over what it checked (front and body).
  checked_hash text not null check (checked_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'draft' check (status in ('draft', 'published')),
  ai_generated boolean not null default false,
  last_edited_by uuid not null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  first_published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status = 'draft' or reviewed_by is not null)
);
create index foundation_lessons_org on public.foundation_lessons (organisation_id);
alter table public.foundation_lessons enable row level security;
revoke all on public.foundation_lessons from public, anon, authenticated;
grant select on public.foundation_lessons to authenticated;
create policy staff on public.foundation_lessons for select to authenticated
  using (public.is_org_staff(organisation_id));

create table public.foundation_lesson_tickets (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  lesson_id text references public.foundation_lessons (id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now()
);
alter table public.foundation_lesson_tickets enable row level security;
revoke all on public.foundation_lesson_tickets from public, anon, authenticated;

/** May the signed-in adult write this foundation's lessons? Raises when not (FO-3, §4). */
create function public.foundation_editor_check(p_org uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.legal_switch_on('foundations') then
    raise exception 'foundation lessons are not switched on' using errcode = '42501';
  end if;
  if not public.is_foundation_org(p_org)
     or coalesce(public.my_org_role(p_org), '') not in ('admin', 'content_editor') then
    raise exception 'only the foundation''s admin or a content editor can write its lessons'
      using errcode = '42501';
  end if;
  perform public.foundation_mfa_check();
  if not exists (select 1 from public.organisations where id = p_org and verified_at is not null) then
    raise exception 'a foundation is used once Robots For All has verified it' using errcode = '42501';
  end if;
end
$$;

/**
 * Step 1 of a save, as the editor: a ticket the lesson store uses within five minutes. p_lesson is
 * null for a new lesson, else one of this foundation's lessons.
 */
create function public.begin_foundation_lesson_save(p_org uuid, p_lesson text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_ticket uuid;
begin
  perform public.foundation_editor_check(p_org);
  if p_lesson is not null and not exists (
    select 1 from public.foundation_lessons where id = p_lesson and organisation_id = p_org) then
    raise exception 'no such lesson' using errcode = 'P0002';
  end if;
  delete from public.foundation_lesson_tickets where created_at < now() - interval '1 hour';
  insert into public.foundation_lesson_tickets (organisation_id, lesson_id, user_id)
  values (p_org, p_lesson, public.current_adult())
  returning id into v_ticket;
  return v_ticket;
end
$$;

/**
 * Step 2, as the service role only (the lesson store, after our lesson checks): stores the lesson.
 * Any change makes a published lesson a draft again, to be signed off afresh (FO-17).
 */
create function public.store_foundation_lesson(p_ticket uuid, p_front jsonb, p_body text,
  p_hash text, p_ai_generated boolean)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.foundation_lesson_tickets;
  v_id text;
  v_before jsonb;
  v_grades smallint[];
begin
  delete from public.foundation_lesson_tickets where id = p_ticket returning * into v;
  if v.id is null or v.created_at < now() - interval '5 minutes' then
    raise exception 'the save ticket has run out; save again' using errcode = '42501';
  end if;
  if not public.legal_switch_on('foundations') then
    raise exception 'foundation lessons are not switched on' using errcode = '42501';
  end if;
  select array_agg(g::smallint) into v_grades from jsonb_array_elements_text(p_front -> 'grades') g;
  if v.lesson_id is null then
    insert into public.foundation_lessons (organisation_id, title, phase, grades, front, body,
      checked_hash, ai_generated, last_edited_by)
    values (v.organisation_id, p_front ->> 'title', (p_front ->> 'phase')::smallint, v_grades,
      p_front, p_body, p_hash, p_ai_generated, v.user_id)
    returning id into v_id;
  else
    select jsonb_build_object('lesson', id, 'title', title, 'status', status) into v_before
      from public.foundation_lessons where id = v.lesson_id for update;
    update public.foundation_lessons
       set title = p_front ->> 'title', phase = (p_front ->> 'phase')::smallint, grades = v_grades,
           front = p_front, body = p_body, checked_hash = p_hash,
           ai_generated = ai_generated or p_ai_generated, last_edited_by = v.user_id,
           status = 'draft', reviewed_by = null, reviewed_at = null, updated_at = now()
     where id = v.lesson_id
    returning id into v_id;
  end if;
  insert into public.audit_log (user_id, action, target, before, after)
  values (v.user_id, 'foundation.lesson_saved', 'foundation:' || v.organisation_id, v_before,
          jsonb_build_object('lesson', v_id, 'title', p_front ->> 'title'));
  return v_id;
end
$$;

/** The lesson's foundation; raises when there is no such lesson. */
create function public.foundation_lesson_org(p_lesson text) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.foundation_lessons where id = p_lesson;
  if v_org is null then raise exception 'no such lesson' using errcode = 'P0002'; end if;
  return v_org;
end
$$;

/** The checker's or admin's check, of a verified foundation with the switch on. */
create function public.foundation_checker_check(p_org uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.legal_switch_on('foundations') then
    raise exception 'foundation lessons are not switched on' using errcode = '42501';
  end if;
  if coalesce(public.my_org_role(p_org), '') not in ('admin', 'content_checker') then
    raise exception 'only the foundation''s content checker can sign off a lesson'
      using errcode = '42501';
  end if;
  perform public.foundation_mfa_check();
  if not exists (select 1 from public.organisations where id = p_org and verified_at is not null) then
    raise exception 'a foundation is used once Robots For All has verified it' using errcode = '42501';
  end if;
end
$$;

/**
 * Sign off and publish to the foundation's members (FO-17): a checker who is not the lesson's last
 * editor, for exactly the text they read (p_hash, from the lesson store's check).
 */
create function public.sign_off_foundation_lesson(p_lesson text, p_hash text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson); v public.foundation_lessons;
begin
  perform public.foundation_checker_check(v_org);
  select * into v from public.foundation_lessons where id = p_lesson for update;
  if v.last_edited_by = public.current_adult() then
    raise exception 'a lesson is signed off by someone other than its last editor'
      using errcode = '42501';
  end if;
  if v.checked_hash <> p_hash then
    raise exception 'the lesson changed since you read it; read it again' using errcode = '40001';
  end if;
  update public.foundation_lessons
     set status = 'published', reviewed_by = public.current_adult(), reviewed_at = now(),
         first_published_at = coalesce(first_published_at, now())
   where id = p_lesson;
  perform public.write_audit('foundation.lesson_signed_off', 'foundation:' || v_org,
    jsonb_build_object('lesson', p_lesson, 'status', v.status),
    jsonb_build_object('lesson', p_lesson, 'title', v.title, 'status', 'published'), null);
end
$$;

/** Back to a draft, off members' phones at their next connection: a checker or the admin. */
create function public.unpublish_foundation_lesson(p_lesson text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson); v_title text;
begin
  perform public.foundation_checker_check(v_org);
  update public.foundation_lessons
     set status = 'draft', reviewed_by = null, reviewed_at = null
   where id = p_lesson
  returning title into v_title;
  perform public.write_audit('foundation.lesson_unpublished', 'foundation:' || v_org,
    jsonb_build_object('lesson', p_lesson, 'status', 'published'),
    jsonb_build_object('lesson', p_lesson, 'title', v_title, 'status', 'draft'), null);
end
$$;

/** Delete a lesson (the admin only); programmes that list it show it as no longer available. */
create function public.remove_foundation_lesson(p_lesson text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson); v_title text;
begin
  perform public.foundation_admin_check(v_org);
  delete from public.foundation_lessons where id = p_lesson returning title into v_title;
  perform public.write_audit('foundation.lesson_removed', 'foundation:' || v_org,
    jsonb_build_object('lesson', p_lesson, 'title', v_title), null, null);
end
$$;

/** Is the caller a member of the foundation: a learner in one of its classes, or its staff? */
create function public.is_foundation_member(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_org_staff(p_org)
      or exists (select 1 from public.class_learners cl
                   join public.classes c on c.id = cl.class_id
                  where cl.learner_id = public.current_learner() and c.organisation_id = p_org)
$$;

/** The published lessons the caller may open (FO-12), with when each last changed (FO-13). */
create function public.my_foundation_lessons()
returns table (id text, organisation_id uuid, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.organisation_id, l.updated_at
    from public.foundation_lessons l
    join public.organisations o on o.id = l.organisation_id
   where l.status = 'published' and o.verified_at is not null
     and public.legal_switch_on('foundations')
     and public.is_foundation_member(l.organisation_id)
$$;

/** One locked lesson for a member (FO-12): nothing at all for anyone else. */
create function public.foundation_lesson_for_me(p_lesson text)
returns table (id text, foundation text, front jsonb, body text, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select l.id, o.name, l.front, l.body, l.updated_at
    from public.foundation_lessons l
    join public.organisations o on o.id = l.organisation_id
   where l.id = p_lesson and l.status = 'published' and o.verified_at is not null
     and public.legal_switch_on('foundations')
     and public.is_foundation_member(l.organisation_id)
$$;

revoke all on function public.foundation_editor_check(uuid), public.foundation_checker_check(uuid),
  public.foundation_lesson_org(text), public.is_foundation_member(uuid),
  public.store_foundation_lesson(uuid, jsonb, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.store_foundation_lesson(uuid, jsonb, text, text, boolean)
  to service_role;
revoke all on function public.begin_foundation_lesson_save(uuid, text),
  public.sign_off_foundation_lesson(text, text), public.unpublish_foundation_lesson(text),
  public.remove_foundation_lesson(text), public.my_foundation_lessons(),
  public.foundation_lesson_for_me(text)
  from public, anon;
grant execute on function public.begin_foundation_lesson_save(uuid, text),
  public.sign_off_foundation_lesson(text, text), public.unpublish_foundation_lesson(text),
  public.remove_foundation_lesson(text), public.my_foundation_lessons(),
  public.foundation_lesson_for_me(text)
  to authenticated;
