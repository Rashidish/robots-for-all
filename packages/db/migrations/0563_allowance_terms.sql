-- Allowances AL-b3 (docs/specs/allowances.md AL-8, AL-9, AL-16): term dates for term moves.
--   * Term dates are a setting: a list of the days terms start (up to 40, so a few years ahead),
--     and how many days from each start a class may move to another grade (1 to 60, default 14).
--     Set by an owner for the platform, or for one school or club with its own calendar (an
--     independent school), with a reason, audited (AL-16). A school's or club's own list replaces
--     the platform's. No list means no term rule: grades move as they did before (AL-a1).
--   * The rule: while allowances apply (AL-17) and a school or club already uses every grade its
--     allowance gives, a class moving to another grade (a school class's band, a club group's ages)
--     is a term move, and is refused outside a term's first days, with the next start in the words.
--     A class made in the last window of days may still be put right at any time. A school or club
--     with room for another grade isn't held to term dates: it could make a class there anyway.
--   * Learners keep their progress (AL-8, AL-9): a move changes the class's grade only; learners,
--     work and progress stay with the class. Nothing is deleted or locked.
--   * Schools now move a class themselves: move_class_grade for the class's own teachers and the
--     school's admins (clubs already set their groups' ages, set_class_ages). The database's
--     allowance checks still apply to every move, however it is made.
-- Nothing here is about a person.

create table public.allowance_terms (
  level text not null check (level in ('platform', 'organisation')),
  organisation_id uuid references public.organisations (id) on delete cascade,
  starts date[] not null check (cardinality(starts) between 1 and 40),
  window_days int not null default 14 check (window_days between 1 and 60),
  reason text not null,
  set_at timestamptz not null default now(),
  set_by uuid references auth.users (id) on delete set null,
  check ((level = 'platform') = (organisation_id is null))
);
create unique index allowance_terms_one
  on public.allowance_terms (level, coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table public.allowance_terms enable row level security;
revoke all on public.allowance_terms from public, anon, authenticated;

/**
 * Whether a class at this organisation may move grade on a day: open with no term dates set, or
 * inside a term's first days; with the next term start for the refusal's words.
 */
create function public.allowance_term_open(p_org uuid, p_on date default current_date)
returns table (open boolean, next_start date, window_days int)
language sql stable security definer
set search_path = ''
as $$
  with t as (
    select a.starts, a.window_days from public.allowance_terms a
     where (a.level = 'organisation' and a.organisation_id = p_org)
        or (a.level = 'platform' and not exists (
              select 1 from public.allowance_terms o
               where o.level = 'organisation' and o.organisation_id = p_org))
     order by a.level desc
     limit 1
  )
  select coalesce((select exists (select 1 from unnest(t.starts) s
                                   where p_on >= s and p_on < s + t.window_days) from t), true),
         (select min(s) from t, unnest(t.starts) s where s > p_on),
         coalesce((select t.window_days from t), 14)
$$;
revoke all on function public.allowance_term_open(uuid, date) from public, anon;
grant execute on function public.allowance_term_open(uuid, date) to authenticated;

/** An owner sets (or clears, with p_starts null) term dates, with a reason (AL-8, AL-16). */
create function public.set_allowance_terms(p_level text, p_org uuid, p_starts date[],
  p_window int, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  o uuid := case when p_level = 'organisation' then p_org end;
  v_before jsonb;
  v_starts date[];
  v_window int := coalesce(p_window, 14);
begin
  if p_level not in ('platform', 'organisation') then
    raise exception 'term dates are set for the platform or one school or club' using errcode = '22023';
  end if;
  perform public.module_level_check(p_level, null, o, null, null, p_reason);
  if p_level = 'organisation' and not exists (select 1 from public.organisations
                                               where id = o and kind::text in ('school', 'club')) then
    raise exception 'term dates are for schools and clubs' using errcode = '22023';
  end if;
  if p_starts is not null then
    v_starts := array(select distinct s from unnest(p_starts) s where s is not null order by s);
    if cardinality(v_starts) = 0 then
      raise exception 'give at least one day a term starts, or clear the dates' using errcode = '22023';
    end if;
    if cardinality(v_starts) > 40 then
      raise exception 'at most 40 term starts' using errcode = '22023';
    end if;
    if v_window not between 1 and 60 then
      raise exception 'a class may move in the first 1 to 60 days of a term' using errcode = '22023';
    end if;
  end if;
  select jsonb_build_object('starts', starts, 'window_days', window_days) into v_before
    from public.allowance_terms where level = p_level and organisation_id is not distinct from o;
  delete from public.allowance_terms where level = p_level and organisation_id is not distinct from o;
  if v_starts is not null then
    insert into public.allowance_terms (level, organisation_id, starts, window_days, reason, set_by)
    values (p_level, o, v_starts, v_window, btrim(p_reason), auth.uid());
  end if;
  perform public.write_audit('allowances.terms', 'allowance_terms:' || p_level
      || coalesce(':' || o, ''), v_before,
    case when v_starts is null then null
         else jsonb_build_object('starts', v_starts, 'window_days', v_window) end,
    btrim(p_reason));
end
$$;
revoke all on function public.set_allowance_terms(text, uuid, date[], int, text) from public, anon;
grant execute on function public.set_allowance_terms(text, uuid, date[], int, text) to authenticated;

/** Every list of term dates set, for the back office (owners). */
create function public.allowance_terms_values()
returns table (level text, organisation_id uuid, organisation text, starts date[],
  window_days int, reason text, set_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees these' using errcode = '42501';
  end if;
  return query
    select a.level, a.organisation_id, o.name, a.starts, a.window_days, a.reason, a.set_at
      from public.allowance_terms a
      left join public.organisations o on o.id = a.organisation_id
     order by a.level desc, o.name;
end
$$;
revoke all on function public.allowance_terms_values() from public, anon;
grant execute on function public.allowance_terms_values() to authenticated;

/** A school class moves to another grade band: its own teachers or the school's admins (AL-8). */
create function public.move_class_grade(p_class uuid, p_band text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c record;
begin
  perform public.require_adult();
  select x.id, x.organisation_id, o.kind::text as kind into c
    from public.classes x join public.organisations o on o.id = x.organisation_id
   where x.id = p_class;
  if c.id is null
     or not (public.is_class_staff(p_class) or public.is_org_staff(c.organisation_id, true)) then
    raise exception 'only the class''s teacher or the school''s admin can do this' using errcode = '42501';
  end if;
  if c.kind <> 'school' then
    raise exception 'clubs set their groups'' ages instead' using errcode = '22023';
  end if;
  if p_band is null or p_band not in ('R-2', '3-4', '5-6', '7-9', '10-12', 'mixed') then
    raise exception 'no such grade' using errcode = '22023';
  end if;
  update public.classes set grade_band = p_band where id = p_class;
end
$$;
revoke all on function public.move_class_grade(uuid, text) from public, anon;
grant execute on function public.move_class_grade(uuid, text) to authenticated;

-- --- The class check, with term moves ------------------------------------------------------------

create or replace function public.allowance_check_class() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_band text := public.allowance_band(new.grade_band, new.age_from, new.age_to);
  v_kind text;
  v_n bigint;
  v_term record;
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
  v_n := public.module_limit_value('accounts.grades_per_organisation', new.organisation_id);
  if not exists (select 1 from public.classes c
                  where c.organisation_id = new.organisation_id and c.id <> new.id
                    and public.allowance_band(c.grade_band, c.age_from, c.age_to) = v_band) then
    if (select count(distinct public.allowance_band(c.grade_band, c.age_from, c.age_to))
          from public.classes c
         where c.organisation_id = new.organisation_id and c.id <> new.id) >= v_n then
      perform public.allowance_refuse(v_n, 'grade', 'grades');
    end if;
  end if;
  if tg_op = 'UPDATE' then
    -- A term move (AL-8): with every grade of the allowance in use, only in a term's first days,
    -- or while the class is new (put right after it was made).
    if (select count(distinct public.allowance_band(c.grade_band, c.age_from, c.age_to))
          from public.classes c
         where c.organisation_id = new.organisation_id) >= v_n then
      select * into v_term from public.allowance_term_open(new.organisation_id);
      if not v_term.open and old.created_at < now() - make_interval(days => v_term.window_days) then
        if v_term.next_start is null then
          raise exception 'your class can move to another grade at the start of a term: ask your admin when the next term starts'
            using errcode = '54000';
        end if;
        raise exception 'your class can move to another grade at the start of a term: the next term starts on %',
          to_char(v_term.next_start, 'FMDD FMMonth YYYY') using errcode = '54000';
      end if;
    end if;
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
