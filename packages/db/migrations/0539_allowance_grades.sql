-- Allowances AL-a2 (docs/specs/allowances.md AL-2, AL-9, AL-11): which grades a school may choose
-- for its classes while allowances are on, and a fix for clubs' new groups.
--   * Grades that may be chosen: a list of grade bands at platform level and for one school, set by
--     an owner with a reason (audited, AL-16). No list means every band. Where both are set, a
--     band must be in both (the tighter wins, MOD-24). A school's new class, or a class moved to
--     another band (a term move, AL-8), in a band outside the list is refused in plain words.
--     Clubs choose a group's ages, not a grade (LW-19), so the list is for schools.
--   * Never a dead end (AL-9): classes already in a band that is later taken off the list keep
--     it, with their learners, work and progress.
--   * Clubs: a club's group is made as 'mixed' and given its ages straight after (create_class,
--     then set_class_ages). AL-a1 counted that first 'mixed' as a new grade, so a club teaching
--     one age range couldn't make a second group of the same ages. A club's group without ages
--     yet is no longer checked as a grade when it is made; its ages are checked when they're set.
--   * Offline (AL-11): classes are made on the page with a connection only (create_class through
--     /db/, never queued on the phone), so every class is checked here and the page shows the
--     database's reason. Nothing made offline can pass the allowance.
-- Nothing here is about a person.

create table public.allowance_grades (
  level text not null check (level in ('platform', 'organisation')),
  organisation_id uuid references public.organisations (id) on delete cascade,
  bands text[] not null check (cardinality(bands) between 1 and 6
    and bands <@ array['R-2', '3-4', '5-6', '7-9', '10-12', 'mixed']::text[]),
  reason text not null,
  set_at timestamptz not null default now(),
  set_by uuid references auth.users (id) on delete set null,
  check ((level = 'platform') = (organisation_id is null))
);
create unique index allowance_grades_one
  on public.allowance_grades (level, coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table public.allowance_grades enable row level security;
revoke all on public.allowance_grades from public, anon, authenticated;

/** The bands a school may choose now: every band unless a list is set (AL-2). */
create function public.allowance_grades_for(p_org uuid) returns text[]
language sql stable security definer
set search_path = ''
as $$
  select array(
    select b from unnest(array['R-2', '3-4', '5-6', '7-9', '10-12', 'mixed']::text[]) b
     where not exists (select 1 from public.allowance_grades g
                        where (g.level = 'platform'
                            or (g.level = 'organisation' and g.organisation_id = p_org))
                          and not (b = any (g.bands)))
  )
$$;
revoke all on function public.allowance_grades_for(uuid) from public, anon;
grant execute on function public.allowance_grades_for(uuid) to authenticated;

/** An owner sets (or clears, with p_bands null) the grades that may be chosen, with a reason. */
create function public.set_allowance_grades(p_level text, p_org uuid, p_bands text[],
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  o uuid := case when p_level = 'organisation' then p_org end;
  v_before text[];
  v_bands text[];
begin
  if p_level not in ('platform', 'organisation') then
    raise exception 'grades are set for the platform or one school' using errcode = '22023';
  end if;
  perform public.module_level_check(p_level, null, o, null, null, p_reason);
  if p_level = 'organisation' and not exists (select 1 from public.organisations
                                               where id = o and kind::text = 'school') then
    raise exception 'grades are chosen by schools; clubs choose ages' using errcode = '22023';
  end if;
  if p_bands is not null then
    v_bands := array(select distinct b from unnest(p_bands) b where b is not null order by b);
    if cardinality(v_bands) = 0 then
      raise exception 'choose at least one grade, or clear the list' using errcode = '22023';
    end if;
    if not v_bands <@ array['R-2', '3-4', '5-6', '7-9', '10-12', 'mixed']::text[] then
      raise exception 'no such grade' using errcode = '22023';
    end if;
  end if;
  select bands into v_before from public.allowance_grades
   where level = p_level and organisation_id is not distinct from o;
  delete from public.allowance_grades where level = p_level and organisation_id is not distinct from o;
  if v_bands is not null then
    insert into public.allowance_grades (level, organisation_id, bands, reason, set_by)
    values (p_level, o, v_bands, btrim(p_reason), auth.uid());
  end if;
  perform public.write_audit('allowances.grades', 'allowance_grades:' || p_level
      || coalesce(':' || o, ''), jsonb_build_object('bands', v_before),
    jsonb_build_object('bands', v_bands), btrim(p_reason));
end
$$;
revoke all on function public.set_allowance_grades(text, uuid, text[], text) from public, anon;
grant execute on function public.set_allowance_grades(text, uuid, text[], text) to authenticated;

/** Every list set, for the back office (owners). */
create function public.allowance_grades_values()
returns table (level text, organisation_id uuid, organisation text, bands text[], reason text,
  set_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees these' using errcode = '42501';
  end if;
  return query
    select g.level, g.organisation_id, o.name, g.bands, g.reason, g.set_at
      from public.allowance_grades g
      left join public.organisations o on o.id = g.organisation_id
     order by g.level desc, o.name;
end
$$;
revoke all on function public.allowance_grades_values() from public, anon;
grant execute on function public.allowance_grades_values() to authenticated;

-- --- The class check, with grade choices and the club fix --------------------------------------

create or replace function public.allowance_check_class() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_band text := public.allowance_band(new.grade_band, new.age_from, new.age_to);
  v_kind text;
  v_n bigint;
begin
  if not public.allowance_applies(new.organisation_id) then return new; end if;
  if tg_op = 'UPDATE'
     and v_band = public.allowance_band(old.grade_band, old.age_from, old.age_to) then
    return new;
  end if;
  select o.kind::text into v_kind from public.organisations o where o.id = new.organisation_id;
  -- A club's new group gets its ages straight after it is made; they are checked then.
  if tg_op = 'INSERT' and v_kind = 'club' and new.age_from is null then return new; end if;
  perform 1 from public.organisations where id = new.organisation_id for update;
  if v_kind = 'school' and new.age_from is null
     and not (new.grade_band = any (public.allowance_grades_for(new.organisation_id))) then
    raise exception 'your school''s allowance doesn''t include grades %: ask your admin about more, or ask a sponsor',
      new.grade_band using errcode = '54000';
  end if;
  if not exists (select 1 from public.classes c
                  where c.organisation_id = new.organisation_id and c.id <> new.id
                    and public.allowance_band(c.grade_band, c.age_from, c.age_to) = v_band) then
    v_n := public.module_limit_value('accounts.grades_per_organisation', new.organisation_id);
    if (select count(distinct public.allowance_band(c.grade_band, c.age_from, c.age_to))
          from public.classes c
         where c.organisation_id = new.organisation_id and c.id <> new.id) >= v_n then
      perform public.allowance_refuse(v_n, 'grade', 'grades');
    end if;
  end if;
  if tg_op = 'UPDATE' then
    -- The class's teachers move to the new grade with it.
    v_n := public.module_limit_value('accounts.teachers_per_grade', new.organisation_id);
    if (select count(distinct s.user_id) from public.class_staff s
          join public.classes c on c.id = s.class_id
         where c.organisation_id = new.organisation_id
           and (c.id = new.id
             or public.allowance_band(c.grade_band, c.age_from, c.age_to) = v_band)) > v_n then
      perform public.allowance_refuse(v_n, 'teacher per grade', 'teachers per grade');
    end if;
  end if;
  return new;
end
$$;
revoke all on function public.allowance_check_class() from public, anon, authenticated;
