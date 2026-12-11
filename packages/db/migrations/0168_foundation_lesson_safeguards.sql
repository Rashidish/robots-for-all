-- Foundations FO-d2 (spec docs/specs/foundations.md FO-18, FO-19): takedown and problem reports.
--
-- Takedown (FO-18): a moderator or an owner of Robots For All hides any foundation lesson at once
-- from the back office, whatever the licence says, with a reason. The lesson goes back to a draft
-- (so every member read, which needs a published lesson, stops showing it, and phones drop it at
-- their next connection) and can't be signed off again until we let it back. The foundation's
-- staff see that it was taken down and why in their console; the audit log keeps every step.
--
-- Reports (FO-19): any member who can open a lesson reports a problem with it. Learners choose a
-- reason only (no words of their own: we collect the minimum from children); adults may add a
-- short note. The foundation's admin and our moderators see the reports and close them.

alter table public.foundation_lessons
  add column taken_down_at timestamptz,
  add column taken_down_reason text check (char_length(taken_down_reason) between 5 and 500),
  add column taken_down_by uuid,
  add constraint foundation_lessons_taken_down_is_draft
    check (taken_down_at is null or status = 'draft'),
  add constraint foundation_lessons_taken_down_reason
    check ((taken_down_at is null) = (taken_down_reason is null));

/** May the signed-in back-office person take down foundation lessons and read reports? */
create function public.foundation_moderator_check() returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('moderator')) then
    raise exception 'only a moderator or an owner can do that' using errcode = '42501';
  end if;
end
$$;

/** Hide a foundation lesson at once (FO-18), with a reason its foundation sees. */
create function public.take_down_foundation_lesson(p_lesson text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_lessons;
begin
  perform public.foundation_moderator_check();
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'say why it is taken down' using errcode = '22023';
  end if;
  select * into v from public.foundation_lessons where id = p_lesson for update;
  if not found then
    raise exception 'no such lesson' using errcode = 'P0002';
  end if;
  update public.foundation_lessons
     set status = 'draft', reviewed_by = null, reviewed_at = null, taken_down_at = now(),
         taken_down_reason = btrim(p_reason), taken_down_by = auth.uid()
   where id = p_lesson;
  perform public.write_audit('foundation.lesson_taken_down', 'foundation:' || v.organisation_id,
    jsonb_build_object('lesson', p_lesson, 'status', v.status),
    jsonb_build_object('lesson', p_lesson, 'title', v.title, 'status', 'draft'), btrim(p_reason));
end
$$;

/** Let a taken-down lesson back (FO-18): it stays a draft until the foundation's checker signs off. */
create function public.restore_foundation_lesson(p_lesson text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_lessons;
begin
  perform public.foundation_moderator_check();
  update public.foundation_lessons
     set taken_down_at = null, taken_down_reason = null, taken_down_by = null
   where id = p_lesson and taken_down_at is not null
  returning * into v;
  if not found then
    raise exception 'that lesson is not taken down' using errcode = '22023';
  end if;
  perform public.write_audit('foundation.lesson_restored', 'foundation:' || v.organisation_id,
    null, jsonb_build_object('lesson', p_lesson, 'title', v.title), null);
end
$$;

-- A taken-down lesson can't be signed off (the check constraint refuses it too; this says why).
create or replace function public.sign_off_foundation_lesson(p_lesson text, p_hash text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson); v public.foundation_lessons;
begin
  perform public.foundation_checker_check(v_org);
  select * into v from public.foundation_lessons where id = p_lesson for update;
  if v.taken_down_at is not null then
    raise exception 'Robots For All took this lesson down; it can be signed off once they let it back'
      using errcode = '42501';
  end if;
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

-- --- Reports (FO-19) ----------------------------------------------------------------------------

create table public.foundation_lesson_reports (
  id uuid primary key default gen_random_uuid(),
  lesson_id text not null references public.foundation_lessons (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  reason text not null check (reason in ('unsafe', 'wrong', 'hurtful', 'broken', 'other')),
  -- Adults only; a learner's report has no words of their own.
  note text check (char_length(note) between 1 and 500),
  learner_id uuid,
  adult_id uuid,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid,
  check ((learner_id is null) <> (adult_id is null)),
  check (learner_id is null or note is null)
);
create index foundation_lesson_reports_org on public.foundation_lesson_reports (organisation_id);
create index foundation_lesson_reports_open on public.foundation_lesson_reports (created_at)
  where closed_at is null;
alter table public.foundation_lesson_reports enable row level security;
revoke all on public.foundation_lesson_reports from public, anon, authenticated;

/** Report a problem with a lesson the caller can open (FO-19): at most 10 a day each. */
create function public.report_foundation_lesson(p_lesson text, p_reason text, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_learner uuid := public.current_learner();
  v_adult uuid := case when public.current_learner() is null then public.current_adult() end;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select l.organisation_id into v_org
    from public.foundation_lessons l
    join public.organisations o on o.id = l.organisation_id
   where l.id = p_lesson and l.status = 'published' and o.verified_at is not null
     and public.legal_switch_on('foundations')
     and public.is_foundation_member(l.organisation_id);
  if v_org is null or (v_learner is null and v_adult is null) then
    raise exception 'no such lesson' using errcode = 'P0002';
  end if;
  if v_learner is not null then v_note := null; end if;
  if (select count(*) from public.foundation_lesson_reports
       where created_at > now() - interval '1 day'
         and (learner_id = v_learner or adult_id = v_adult)) >= 10 then
    raise exception 'too many reports today; try again tomorrow' using errcode = '54000';
  end if;
  insert into public.foundation_lesson_reports
    (lesson_id, organisation_id, reason, note, learner_id, adult_id)
  values (p_lesson, v_org, p_reason, left(v_note, 500), v_learner, v_adult);
end
$$;

/** The foundation admin's reports (FO-19): open ones first; who reported is never shown. */
create function public.foundation_lesson_reports_for_admin(p_org uuid)
returns table (id uuid, lesson_id text, title text, reason text, note text, by_learner boolean,
  created_at timestamptz, closed_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.foundation_admin_check(p_org);
  return query
    select r.id, r.lesson_id, l.title, r.reason, r.note, r.learner_id is not null, r.created_at,
           r.closed_at
      from public.foundation_lesson_reports r
      join public.foundation_lessons l on l.id = r.lesson_id
     where r.organisation_id = p_org
     order by r.closed_at is not null, r.created_at desc
     limit 200;
end
$$;

/** Our back office: every foundation's lessons with their open reports and takedowns. */
create function public.foundation_lessons_for_back_office()
returns table (id text, foundation text, title text, status text, updated_at timestamptz,
  taken_down_at timestamptz, taken_down_reason text, open_reports integer)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.foundation_moderator_check();
  return query
    select l.id, o.name, l.title, l.status, l.updated_at, l.taken_down_at, l.taken_down_reason,
           (select count(*)::integer from public.foundation_lesson_reports r
             where r.lesson_id = l.id and r.closed_at is null)
      from public.foundation_lessons l
      join public.organisations o on o.id = l.organisation_id
     order by 8 desc, l.updated_at desc
     limit 500;
end
$$;

/** One lesson's text and reports, for a moderator deciding on a takedown. */
create function public.foundation_lesson_for_back_office(p_lesson text)
returns table (id text, foundation text, title text, status text, front jsonb, body text,
  taken_down_reason text, reports jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.foundation_moderator_check();
  return query
    select l.id, o.name, l.title, l.status, l.front, l.body, l.taken_down_reason,
           coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason,
                       'note', r.note, 'by_learner', r.learner_id is not null,
                       'created_at', r.created_at, 'closed_at', r.closed_at)
                       order by r.created_at desc)
                       from public.foundation_lesson_reports r where r.lesson_id = l.id),
                    '[]'::jsonb)
      from public.foundation_lessons l
      join public.organisations o on o.id = l.organisation_id
     where l.id = p_lesson;
end
$$;

/** Close a report: the foundation's admin, or our moderators. */
create function public.close_foundation_lesson_report(p_report uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.foundation_lesson_reports where id = p_report;
  if v_org is null then
    raise exception 'no such report' using errcode = 'P0002';
  end if;
  if not (public.has_role('owner') or public.has_role('moderator')) then
    perform public.foundation_admin_check(v_org);
  end if;
  update public.foundation_lesson_reports
     set closed_at = now(), closed_by = auth.uid()
   where id = p_report and closed_at is null;
  perform public.write_audit('foundation.report_closed', 'foundation:' || v_org, null,
    jsonb_build_object('report', p_report), null);
end
$$;

revoke all on function public.foundation_moderator_check() from public, anon, authenticated;
revoke all on function public.take_down_foundation_lesson(text, text),
  public.restore_foundation_lesson(text), public.report_foundation_lesson(text, text, text),
  public.foundation_lesson_reports_for_admin(uuid), public.foundation_lessons_for_back_office(),
  public.foundation_lesson_for_back_office(text), public.close_foundation_lesson_report(uuid)
  from public, anon;
grant execute on function public.take_down_foundation_lesson(text, text),
  public.restore_foundation_lesson(text), public.report_foundation_lesson(text, text, text),
  public.foundation_lesson_reports_for_admin(uuid), public.foundation_lessons_for_back_office(),
  public.foundation_lesson_for_back_office(text), public.close_foundation_lesson_report(uuid)
  to authenticated;
