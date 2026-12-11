-- Foundations FO-b1 (spec docs/specs/foundations.md FO-6 to FO-9): programmes.
--
-- A foundation's admin builds a programme: a name, a grade band, its pacing (terms or weeks), and
-- lessons in order, each with an optional slot (term or week) and an optional note for
-- facilitators. The programme is assigned to centres and to classes; a class follows its own
-- assignment first, otherwise its centre's (FO-7). Public lessons are named by their id; the
-- page checks they still exist (a withdrawn lesson shows "No longer available", FO-9). The
-- foundation's own lessons join in FO-c. Everything is behind the foundations legal switch through
-- the foundation itself (0161), and every change goes to the foundation's audit log.

create table public.foundation_programmes (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  grade_band text not null check (grade_band in ('R-2', '3-4', '5-6', '7-9', '10-12', 'mixed')),
  pacing text not null check (pacing in ('terms', 'weeks')),
  -- How many terms (1–4) or weeks (1–52) the programme runs for.
  length smallint not null check (length between 1 and 52),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organisation_id, name),
  check (pacing = 'weeks' or length <= 4)
);
alter table public.foundation_programmes enable row level security;
revoke all on public.foundation_programmes from public, anon, authenticated;
grant select on public.foundation_programmes to authenticated;
create policy staff on public.foundation_programmes for select to authenticated
  using (public.is_org_staff(organisation_id));

create table public.foundation_programme_lessons (
  programme_id uuid not null references public.foundation_programmes (id) on delete cascade,
  position smallint not null check (position between 1 and 200),
  lesson_id text not null check (lesson_id ~ '^[a-z0-9]+(-[a-z0-9]+)+$' and char_length(lesson_id) <= 60),
  -- The term or week it is planned for (within the programme's length), or none.
  slot smallint check (slot between 1 and 52),
  note text check (note is null or char_length(note) <= 500),
  primary key (programme_id, position),
  unique (programme_id, lesson_id)
);
alter table public.foundation_programme_lessons enable row level security;
revoke all on public.foundation_programme_lessons from public, anon, authenticated;
grant select on public.foundation_programme_lessons to authenticated;
create policy staff on public.foundation_programme_lessons for select to authenticated
  using (exists (select 1 from public.foundation_programmes p
                  where p.id = programme_id and public.is_org_staff(p.organisation_id)));

-- A programme assigned to a centre (every class there) or to one class.
create table public.foundation_programme_assignments (
  id uuid primary key default gen_random_uuid(),
  programme_id uuid not null references public.foundation_programmes (id) on delete cascade,
  centre_id uuid references public.foundation_centres (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((centre_id is null) <> (class_id is null))
);
-- One programme per centre and per class: a new assignment replaces the old one.
create unique index foundation_programme_one_per_centre
  on public.foundation_programme_assignments (centre_id) where centre_id is not null;
create unique index foundation_programme_one_per_class
  on public.foundation_programme_assignments (class_id) where class_id is not null;
alter table public.foundation_programme_assignments enable row level security;
revoke all on public.foundation_programme_assignments from public, anon, authenticated;
grant select on public.foundation_programme_assignments to authenticated;
create policy staff on public.foundation_programme_assignments for select to authenticated
  using (exists (select 1 from public.foundation_programmes p
                  where p.id = programme_id and public.is_org_staff(p.organisation_id)));

/** The programme's foundation, for the admin check; raises when there is no such programme. */
create function public.foundation_programme_org(p_programme uuid) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.foundation_programmes where id = p_programme;
  if v_org is null then raise exception 'no such programme' using errcode = 'P0002'; end if;
  return v_org;
end
$$;

/** Make or change a programme (FO-6); the admin only. Returns its id. */
create function public.save_foundation_programme(p_org uuid, p_id uuid, p_name text,
  p_grade_band text, p_pacing text, p_length int)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid := p_id; v_before jsonb;
begin
  perform public.foundation_admin_check(p_org);
  if v_id is null then
    insert into public.foundation_programmes (organisation_id, name, grade_band, pacing, length)
    values (p_org, btrim(p_name), p_grade_band, p_pacing, p_length)
    returning id into v_id;
  else
    select to_jsonb(p) - 'created_at' - 'updated_at' into v_before
      from public.foundation_programmes p where id = v_id and organisation_id = p_org;
    if v_before is null then raise exception 'no such programme' using errcode = 'P0002'; end if;
    update public.foundation_programmes
       set name = btrim(p_name), grade_band = p_grade_band, pacing = p_pacing, length = p_length,
           updated_at = now()
     where id = v_id;
    -- Slots past the new length are cleared, not refused.
    update public.foundation_programme_lessons set slot = null
     where programme_id = v_id and slot > p_length;
  end if;
  perform public.write_audit('foundation.programme_saved', 'foundation:' || p_org, v_before,
    jsonb_build_object('programme', v_id, 'name', btrim(p_name), 'grade_band', p_grade_band,
                       'pacing', p_pacing, 'length', p_length), null);
  return v_id;
end
$$;

/**
 * The programme's lessons in order (FO-6), replacing the list: a JSON array of
 * { lesson_id, slot (or null), note (or null) }. At most 200; each lesson once.
 */
create function public.set_programme_lessons(p_programme uuid, p_items jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_programme_org(p_programme); v_length int; v_n int;
begin
  perform public.foundation_admin_check(v_org);
  if jsonb_typeof(p_items) <> 'array' then
    raise exception 'the lessons must be a list' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_items);
  if v_n > 200 then raise exception 'a programme has at most 200 lessons' using errcode = '22023'; end if;
  select length into v_length from public.foundation_programmes where id = p_programme;
  if exists (select 1 from jsonb_array_elements(p_items) e
              where (e ->> 'slot') is not null and (e ->> 'slot')::int > v_length) then
    raise exception 'a lesson is planned after the programme ends' using errcode = '22023';
  end if;
  delete from public.foundation_programme_lessons where programme_id = p_programme;
  insert into public.foundation_programme_lessons (programme_id, position, lesson_id, slot, note)
  select p_programme, e.ordinality::smallint, e.value ->> 'lesson_id',
         nullif(e.value ->> 'slot', '')::smallint,
         nullif(btrim(coalesce(e.value ->> 'note', '')), '')
    from jsonb_array_elements(p_items) with ordinality e;
  update public.foundation_programmes set updated_at = now() where id = p_programme;
  perform public.write_audit('foundation.programme_lessons', 'foundation:' || v_org, null,
    jsonb_build_object('programme', p_programme, 'lessons', v_n), null);
end
$$;

/** Assign a programme to a centre or a class of the same foundation, replacing any (FO-7). */
create function public.assign_programme(p_programme uuid, p_centre uuid, p_class uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_programme_org(p_programme);
begin
  perform public.foundation_admin_check(v_org);
  if (p_centre is null) = (p_class is null) then
    raise exception 'choose a centre or a class' using errcode = '22023';
  end if;
  if p_centre is not null then
    if not exists (select 1 from public.foundation_centres where id = p_centre and organisation_id = v_org) then
      raise exception 'that centre is not in this foundation' using errcode = '42501';
    end if;
    delete from public.foundation_programme_assignments where centre_id = p_centre;
  else
    if not exists (select 1 from public.classes where id = p_class and organisation_id = v_org) then
      raise exception 'that class is not in this foundation' using errcode = '42501';
    end if;
    delete from public.foundation_programme_assignments where class_id = p_class;
  end if;
  insert into public.foundation_programme_assignments (programme_id, centre_id, class_id)
  values (p_programme, p_centre, p_class);
  perform public.write_audit('foundation.programme_assigned', 'foundation:' || v_org, null,
    jsonb_build_object('programme', p_programme, 'centre', p_centre, 'class', p_class), null);
end
$$;

/** Remove an assignment (FO-7). */
create function public.unassign_programme(p_assignment uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_row public.foundation_programme_assignments; v_org uuid;
begin
  select * into v_row from public.foundation_programme_assignments where id = p_assignment;
  if not found then raise exception 'no such assignment' using errcode = 'P0002'; end if;
  v_org := public.foundation_programme_org(v_row.programme_id);
  perform public.foundation_admin_check(v_org);
  delete from public.foundation_programme_assignments where id = p_assignment;
  perform public.write_audit('foundation.programme_unassigned', 'foundation:' || v_org,
    jsonb_build_object('programme', v_row.programme_id, 'centre', v_row.centre_id, 'class', v_row.class_id),
    null, null);
end
$$;

/** Remove a programme and its assignments (classes keep their work). */
create function public.remove_foundation_programme(p_programme uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid := public.foundation_programme_org(p_programme); v_name text;
begin
  perform public.foundation_admin_check(v_org);
  delete from public.foundation_programmes where id = p_programme returning name into v_name;
  perform public.write_audit('foundation.programme_removed', 'foundation:' || v_org,
    jsonb_build_object('programme', p_programme, 'name', v_name), null, null);
end
$$;

/**
 * The programme a class follows (FO-7): its own assignment, otherwise its centre's; null when none.
 * For the class's staff and the foundation's staff (row-level security decides through the caller).
 */
create function public.class_programme(p_class uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select a.programme_id from public.foundation_programme_assignments a where a.class_id = p_class),
    (select a.programme_id from public.foundation_programme_assignments a
       join public.classes c on c.centre_id = a.centre_id
      where c.id = p_class))
$$;
revoke all on function public.class_programme(uuid) from public, anon, authenticated;

grant execute on function public.save_foundation_programme(uuid, uuid, text, text, text, int),
  public.set_programme_lessons(uuid, jsonb), public.assign_programme(uuid, uuid, uuid),
  public.unassign_programme(uuid), public.remove_foundation_programme(uuid) to authenticated;
revoke all on function public.foundation_programme_org(uuid) from public, anon, authenticated;
