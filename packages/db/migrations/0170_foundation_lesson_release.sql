-- Foundations FO-e2 (spec docs/specs/foundations.md FO-22 to FO-25): releasing a foundation's
-- lessons to the public library, and the end of its agreement.
--
-- Release always goes through our review (FO-23): the back office lists the lessons due under the
-- licence (release mode and months, an approved early release, or the agreement ending with
-- `public`), and a content editor or owner opens a pull request into content/lessons with the
-- lesson as `status: in_review`, credited to the foundation; this records it. Until that pull
-- request is merged and published by our normal rules, the lesson stays ring-fenced.
--
-- Per-lesson override (FO-22): the foundation's admin asks to release a published lesson early or
-- keep one back; an owner approves or refuses it, with a reason, in the back office.
--
-- End of agreement (FO-25): on the licence's end date own lessons can't be written any more.
-- `withdraw` hides them from members; `keep_for_members_until` keeps them readable until that
-- date; `public` makes every published lesson due for release. The console warns the admin from
-- 30 days before the end (and offers the data export, FO-36, when it is built).

alter table public.foundation_lessons
  add column release_override text check (release_override in ('early', 'keep_back')),
  add column override_state text check (override_state in ('asked', 'approved', 'refused')),
  add column override_note text check (char_length(override_note) <= 300),
  add column release_pr text check (release_pr ~ '^https://github\.com/[^\s]+/pull/[0-9]+$'),
  add column released_at timestamptz,
  add constraint foundation_lessons_override
    check ((release_override is null) = (override_state is null));

/** May members read the foundation's own lessons now (FO-21, FO-25)? */
create function public.foundation_lessons_readable(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select l.private_lessons and l.starts_on <= current_date
           and (l.ends_on is null or l.ends_on >= current_date
                or (l.on_end = 'keep_for_members_until' and l.keep_until >= current_date))
      from public.foundation_licences l
     where l.organisation_id = p_org), false)
$$;

create or replace function public.my_foundation_lessons()
returns table (id text, organisation_id uuid, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.organisation_id, l.updated_at
    from public.foundation_lessons l
    join public.organisations o on o.id = l.organisation_id
   where l.status = 'published' and o.verified_at is not null
     and public.legal_switch_on('foundations')
     and public.foundation_lessons_readable(l.organisation_id)
     and public.is_foundation_member(l.organisation_id)
$$;

create or replace function public.foundation_lesson_for_me(p_lesson text)
returns table (id text, foundation text, front jsonb, body text, updated_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select l.id, o.name, l.front, l.body, l.updated_at
    from public.foundation_lessons l
    join public.organisations o on o.id = l.organisation_id
   where l.id = p_lesson and l.status = 'published' and o.verified_at is not null
     and public.legal_switch_on('foundations')
     and public.foundation_lessons_readable(l.organisation_id)
     and public.is_foundation_member(l.organisation_id)
$$;

/** The foundation's admin asks to release a lesson early or keep it back (FO-22); null withdraws. */
create function public.ask_foundation_lesson_override(p_lesson text, p_kind text, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_lesson_org(p_lesson); v public.foundation_lessons;
begin
  perform public.foundation_admin_check(v_org);
  select * into v from public.foundation_lessons where id = p_lesson for update;
  if p_kind is not null and (v.status <> 'published' or v.release_pr is not null) then
    raise exception 'only a published lesson that is not released yet' using errcode = '22023';
  end if;
  update public.foundation_lessons
     set release_override = p_kind,
         override_state = case when p_kind is null then null else 'asked' end,
         override_note = nullif(left(btrim(coalesce(p_note, '')), 300), '')
   where id = p_lesson;
  perform public.write_audit('foundation.release_override_asked', 'foundation:' || v_org,
    jsonb_build_object('lesson', p_lesson, 'override', v.release_override,
      'state', v.override_state),
    jsonb_build_object('lesson', p_lesson, 'override', p_kind), null);
end
$$;

/** An owner approves or refuses a foundation's request, if the licence allows it (FO-22). */
create function public.decide_foundation_lesson_override(p_lesson text, p_approve boolean,
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_lessons;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner decides a release request' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'say what in the licence allows or refuses this' using errcode = '22023';
  end if;
  update public.foundation_lessons
     set override_state = case when p_approve then 'approved' else 'refused' end
   where id = p_lesson and override_state = 'asked'
  returning * into v;
  if not found then
    raise exception 'no request is waiting for this lesson' using errcode = '22023';
  end if;
  perform public.write_audit('foundation.release_override_decided',
    'foundation:' || v.organisation_id, null,
    jsonb_build_object('lesson', p_lesson, 'override', v.release_override,
      'state', v.override_state), btrim(p_reason));
end
$$;

/** When a lesson is due for public release under its licence, or null (FO-20, FO-22, FO-25). */
create function public.foundation_release_due(l public.foundation_lessons,
  c public.foundation_licences) returns timestamptz
language sql stable
set search_path = ''
as $$
  select case
    when l.status <> 'published' or l.taken_down_at is not null or l.release_pr is not null
      or c.organisation_id is null then null
    when l.release_override = 'keep_back' and l.override_state = 'approved' then null
    when l.release_override = 'early' and l.override_state = 'approved' then l.first_published_at
    when c.release_mode = 'public_now' then l.first_published_at
    when c.ends_on is not null and c.on_end = 'public' then
      least(c.ends_on::timestamptz,
            case when c.release_mode = 'after_duration'
                 then l.first_published_at + make_interval(months => c.release_after_months) end)
    when c.release_mode = 'after_duration'
      then l.first_published_at + make_interval(months => c.release_after_months)
    else null
  end
$$;

/** Release requests and lessons due for release, for the back office (FO-22, FO-23). */
create function public.foundation_releases_for_back_office()
returns table (id text, foundation text, title text, phase smallint, due_at timestamptz,
  release_override text, override_state text, override_note text, release_pr text,
  front jsonb, body text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('content_editor')) then
    raise exception 'only a content editor or an owner releases foundation lessons'
      using errcode = '42501';
  end if;
  return query
    select l.id, o.name, l.title, l.phase, public.foundation_release_due(l, c),
           l.release_override, l.override_state, l.override_note, l.release_pr, l.front, l.body
      from public.foundation_lessons l
      join public.organisations o on o.id = l.organisation_id
      left join public.foundation_licences c on c.organisation_id = l.organisation_id
     where l.override_state = 'asked' or l.release_pr is not null
        or public.foundation_release_due(l, c) <= now()
     order by l.override_state = 'asked' desc, l.release_pr is not null, l.title;
end
$$;

/** Record the pull request that takes a due lesson into our review (FO-23). */
create function public.record_foundation_lesson_release(p_lesson text, p_pr text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_lessons; c public.foundation_licences;
begin
  if not (public.has_role('owner') or public.has_role('content_editor')) then
    raise exception 'only a content editor or an owner releases foundation lessons'
      using errcode = '42501';
  end if;
  select * into v from public.foundation_lessons where id = p_lesson for update;
  select * into c from public.foundation_licences where organisation_id = v.organisation_id;
  if v.id is null or coalesce(public.foundation_release_due(v, c) <= now(), false) is false then
    raise exception 'this lesson is not due for release under its licence' using errcode = '42501';
  end if;
  update public.foundation_lessons set release_pr = p_pr, released_at = now() where id = p_lesson;
  perform public.write_audit('foundation.lesson_released', 'foundation:' || v.organisation_id,
    null, jsonb_build_object('lesson', p_lesson, 'title', v.title, 'pull_request', p_pr), null);
end
$$;

/** The foundation's own view of a lesson's release: when it is due, and whether it is in review. */
create function public.foundation_lesson_release_state(p_org uuid)
returns table (id text, due_at timestamptz, release_override text, override_state text,
  released_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org) then
    raise exception 'only the foundation''s staff' using errcode = '42501';
  end if;
  return query
    select l.id, public.foundation_release_due(l, c), l.release_override, l.override_state,
           l.released_at
      from public.foundation_lessons l
      left join public.foundation_licences c on c.organisation_id = l.organisation_id
     where l.organisation_id = p_org;
end
$$;

revoke all on function public.foundation_lessons_readable(uuid),
  public.foundation_release_due(public.foundation_lessons, public.foundation_licences)
  from public, anon, authenticated;
revoke all on function public.ask_foundation_lesson_override(text, text, text),
  public.decide_foundation_lesson_override(text, boolean, text),
  public.foundation_releases_for_back_office(), public.record_foundation_lesson_release(text, text),
  public.foundation_lesson_release_state(uuid)
  from public, anon;
grant execute on function public.ask_foundation_lesson_override(text, text, text),
  public.decide_foundation_lesson_override(text, boolean, text),
  public.foundation_releases_for_back_office(), public.record_foundation_lesson_release(text, text),
  public.foundation_lesson_release_state(uuid)
  to authenticated;
