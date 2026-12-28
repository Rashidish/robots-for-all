-- Allowances AL-b1 (docs/specs/allowances.md AL-5 to AL-7): allowance values set by the kind of
-- school, the province, the district or for one organisation as an exception, with dates and a
-- grace period, the most specific level that is set winning. Public class.
--   * Levels (AL-5), from widest to narrowest after the platform and kind of organisation (the
--     limits of migration 0538, MOD-24): school type (no-fee, quintiles 1 to 3, or fee-paying,
--     quintiles 4 and 5), quintile, province, district, and one organisation (an exception, with
--     a reason and an end date). Package and sponsor deal levels come with AL-b2 and AL-e.
--   * Which value wins (AL-6): the most specific of these that is set and in its dates, which may
--     be wider or narrower than the level above; if none, the platform's and kind's value as
--     before. Always inside the limit's bounds in code. The organisation's own narrower values
--     (the owner's organisation level and the admin's for one teacher or class, MOD-24) still
--     apply on top: they can only narrow.
--   * Time (AL-7): each value may have a start and an end date and a grace period after it ends
--     (default 30 days) before the value below applies again.
--   * Only the six allowance limits, only while allowances apply to the organisation (the
--     switch on and a school or club, AL-3, AL-17): every other limit is unchanged.
--   * A school's district (organisations.district): set by the organisation's admin or an owner.
-- Every value set or cleared is audited with the old and new value and a reason (AL-16).

alter table public.organisations
  add column district text check (district is null or char_length(btrim(district)) between 2 and 60);

/** The six allowance limits (AL-2). */
create function public.allowance_limit(p_limit text) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_limit = any (array['accounts.teachers_per_organisation',
    'accounts.grades_per_organisation', 'accounts.teachers_per_grade',
    'accounts.classes_per_teacher', 'accounts.learners_per_class',
    'accounts.learners_per_organisation'])
$$;
revoke all on function public.allowance_limit(text) from public, anon;

create table public.allowance_values (
  id uuid primary key default gen_random_uuid(),
  limit_id text not null references public.module_limits (id) on delete cascade
    check (public.allowance_limit(limit_id)),
  level text not null
    check (level in ('school_type', 'quintile', 'province', 'district', 'organisation')),
  school_type text check (school_type in ('no_fee', 'fee_paying')),
  quintile int check (quintile between 1 and 5),
  province text check (province is null or char_length(btrim(province)) between 2 and 40),
  district text check (district is null or char_length(btrim(district)) between 2 and 60),
  organisation_id uuid references public.organisations (id) on delete cascade,
  value bigint not null,
  starts_on date,
  ends_on date,
  grace_days int not null default 30 check (grace_days between 0 and 365),
  reason text not null check (char_length(btrim(reason)) between 10 and 300),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  check ((level = 'school_type') = (school_type is not null)),
  check ((level = 'quintile') = (quintile is not null)),
  check ((level in ('province', 'district')) = (province is not null)),
  check ((level = 'district') = (district is not null)),
  check ((level = 'organisation') = (organisation_id is not null)),
  check (level <> 'organisation' or ends_on is not null),
  check (starts_on is null or ends_on is null or starts_on <= ends_on)
);
create index allowance_values_limit on public.allowance_values (limit_id, level);
alter table public.allowance_values enable row level security;
revoke all on public.allowance_values from public, anon, authenticated;

/** Is a value in its dates today, its grace period included (AL-7)? */
create function public.allowance_value_live(p_starts date, p_ends date, p_grace int)
returns boolean
language sql stable
set search_path = ''
as $$
  select (p_starts is null or current_date >= p_starts)
     and (p_ends is null or current_date <= p_ends + p_grace)
$$;
revoke all on function public.allowance_value_live(date, date, int) from public, anon;

/**
 * The value an allowance has for one organisation from AL-5's levels: the most specific level
 * set and live (an exception, then district, province, quintile, school type), else null. Among
 * two live values at one level, the one set last.
 */
create function public.allowance_level_value(p_limit text, p_org uuid) returns bigint
language sql stable security definer
set search_path = ''
as $$
  select a.value
    from public.allowance_values a
    join public.organisations o on o.id = p_org
   where a.limit_id = p_limit
     and public.allowance_value_live(a.starts_on, a.ends_on, a.grace_days)
     and case a.level
           when 'organisation' then a.organisation_id = o.id
           when 'district' then lower(btrim(a.province)) = lower(btrim(o.province))
                            and lower(btrim(a.district)) = lower(btrim(o.district))
           when 'province' then lower(btrim(a.province)) = lower(btrim(o.province))
           when 'quintile' then o.kind::text = 'school' and a.quintile = o.quintile
           when 'school_type' then o.kind::text = 'school' and o.quintile is not null
                                  and a.school_type = case when o.quintile <= 3 then 'no_fee'
                                                           else 'fee_paying' end
         end
   order by array_position(array['organisation', 'district', 'province', 'quintile',
              'school_type'], a.level), a.set_at desc
   limit 1
$$;
revoke all on function public.allowance_level_value(text, uuid) from public, anon;

/**
 * The value a limit has here (MOD-24, MOD-25): what services enforce. For the six allowance
 * limits at a school or club while allowances are on (AL-6): the most specific AL-5 level that
 * is set, in the bounds, then only narrowed by the organisation's own values; every other limit
 * as before (migration 0187).
 */
create or replace function public.module_limit_value(p_limit text, p_org uuid default null,
  p_unit_kind text default null, p_unit uuid default null) returns bigint
language plpgsql stable security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v bigint;
  x bigint;
begin
  if p_org is null or not public.allowance_limit(p_limit)
     or not public.allowance_applies(p_org) then
    return public.module_limit_at(p_limit, p_org, p_unit_kind, p_unit, 'unit');
  end if;
  v := public.allowance_level_value(p_limit, p_org);
  if v is null then
    return public.module_limit_at(p_limit, p_org, p_unit_kind, p_unit, 'unit');
  end if;
  select * into l from public.module_limits where id = p_limit;
  v := least(l.ceiling, greatest(l.floor, v));
  for x in
    select lv.value from public.module_limit_values lv
     where lv.limit_id = p_limit and lv.organisation_id = p_org
       and (lv.level = 'organisation'
         or (lv.level = 'unit' and lv.unit_kind = p_unit_kind and lv.unit_id = p_unit))
  loop
    if public.module_limit_tighter(l.direction, x, v) then v := x; end if;
  end loop;
  return least(l.ceiling, greatest(l.floor, v));
end
$$;

/**
 * An owner sets an allowance at one of AL-5's levels (AL-12, AL-16): the value inside the
 * limit's bounds, optional dates and grace, and a reason; an exception for one organisation
 * needs an end date. Replaces the value already at that level and place. Returns its id.
 */
create function public.set_allowance_value(p_limit text, p_level text, p_place text, p_org uuid,
  p_value bigint, p_starts date, p_ends date, p_grace int, p_reason text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v_old jsonb;
  v_id uuid;
  v_province text;
  v_district text;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets allowances' using errcode = '42501';
  end if;
  select * into l from public.module_limits where id = p_limit;
  if l.id is null or not public.allowance_limit(p_limit) then
    raise exception 'not an allowance' using errcode = '22023';
  end if;
  if p_level is null or p_level not in ('school_type', 'quintile', 'province', 'district',
      'organisation') then
    raise exception 'choose school type, quintile, province, district or one organisation'
      using errcode = '22023';
  end if;
  if p_value is null or p_value < l.floor or p_value > l.ceiling then
    raise exception 'the value must be from % to %', l.floor, l.ceiling using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  if p_starts is not null and p_ends is not null and p_starts > p_ends then
    raise exception 'the end date comes after the start' using errcode = '22023';
  end if;
  if p_grace is not null and p_grace not between 0 and 365 then
    raise exception 'a grace period is 0 to 365 days' using errcode = '22023';
  end if;
  if p_level = 'organisation' then
    if not exists (select 1 from public.organisations o where o.id = p_org
                    and o.kind::text in ('school', 'club')) then
      raise exception 'choose a school or club' using errcode = '22023';
    end if;
    if p_ends is null then
      raise exception 'an exception needs an end date' using errcode = '22023';
    end if;
  elsif p_level = 'school_type' and (p_place is null or p_place not in ('no_fee', 'fee_paying'))
  then
    raise exception 'a school type is no_fee or fee_paying' using errcode = '22023';
  elsif p_level = 'quintile' and (p_place is null or p_place !~ '^[1-5]$') then
    raise exception 'a quintile is 1 to 5' using errcode = '22023';
  elsif p_level = 'province' and (p_place is null or char_length(btrim(p_place)) not between 2 and 40)
  then
    raise exception 'name the province' using errcode = '22023';
  elsif p_level = 'district' then
    v_province := btrim(split_part(coalesce(p_place, ''), '/', 1));
    v_district := btrim(substr(coalesce(p_place, ''), position('/' in coalesce(p_place, '')) + 1));
    if position('/' in coalesce(p_place, '')) = 0 or char_length(v_province) not between 2 and 40
       or char_length(v_district) not between 2 and 60 then
      raise exception 'name the district as province/district' using errcode = '22023';
    end if;
  end if;
  if p_level = 'province' then v_province := btrim(p_place); end if;

  select to_jsonb(a) - 'id' - 'set_by' - 'set_at' into v_old from public.allowance_values a
   where a.limit_id = p_limit and a.level = p_level
     and a.school_type is not distinct from case when p_level = 'school_type' then p_place end
     and a.quintile is not distinct from case when p_level = 'quintile' then p_place::int end
     and lower(a.province) is not distinct from lower(v_province)
     and lower(a.district) is not distinct from lower(v_district)
     and a.organisation_id is not distinct from case when p_level = 'organisation' then p_org end;
  delete from public.allowance_values a
   where a.limit_id = p_limit and a.level = p_level
     and a.school_type is not distinct from case when p_level = 'school_type' then p_place end
     and a.quintile is not distinct from case when p_level = 'quintile' then p_place::int end
     and lower(a.province) is not distinct from lower(v_province)
     and lower(a.district) is not distinct from lower(v_district)
     and a.organisation_id is not distinct from case when p_level = 'organisation' then p_org end;
  insert into public.allowance_values (limit_id, level, school_type, quintile, province,
    district, organisation_id, value, starts_on, ends_on, grace_days, reason, set_by)
  values (p_limit, p_level,
    case when p_level = 'school_type' then p_place end,
    case when p_level = 'quintile' then p_place::int end,
    v_province, v_district,
    case when p_level = 'organisation' then p_org end,
    p_value, p_starts, p_ends, coalesce(p_grace, 30), btrim(p_reason), auth.uid())
  returning id into v_id;
  perform public.write_audit('allowances.value', 'allowance_values', v_old,
    (select to_jsonb(a) - 'id' - 'set_by' - 'set_at' from public.allowance_values a
      where a.id = v_id), btrim(p_reason));
  return v_id;
end
$$;

/** An owner clears an allowance value, with a reason (audited): the level above applies. */
create function public.clear_allowance_value(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_old jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets allowances' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select to_jsonb(a) - 'id' - 'set_by' - 'set_at' into v_old
    from public.allowance_values a where a.id = p_id;
  if v_old is null then
    raise exception 'no such allowance value' using errcode = 'P0002';
  end if;
  delete from public.allowance_values where id = p_id;
  perform public.write_audit('allowances.value', 'allowance_values', v_old, null,
    btrim(p_reason));
end
$$;

/** The allowance values set at AL-5's levels, for the back office (owners). */
create function public.allowance_values_list()
returns setof public.allowance_values
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees allowances' using errcode = '42501';
  end if;
  return query select * from public.allowance_values a order by a.limit_id, a.level, a.set_at;
end
$$;

/** A school's or club's district (AL-5): its admin or an owner sets it, audited. */
create function public.set_organisation_district(p_org uuid, p_district text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_old text;
begin
  if not (public.has_role('owner') or public.is_org_staff(p_org, true)) then
    raise exception 'only the organisation''s admin sets its district' using errcode = '42501';
  end if;
  if p_district is not null and char_length(btrim(p_district)) not between 2 and 60 then
    raise exception 'a district is 2 to 60 characters' using errcode = '22023';
  end if;
  select o.district into v_old from public.organisations o where o.id = p_org;
  update public.organisations set district = nullif(btrim(coalesce(p_district, '')), '')
   where id = p_org;
  if not found then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  perform public.write_audit('organisation.district', 'organisations',
    jsonb_build_object('district', v_old), jsonb_build_object('district', btrim(p_district)),
    null);
end
$$;

revoke all on function public.set_allowance_value(text, text, text, uuid, bigint, date, date, int,
  text), public.clear_allowance_value(uuid, text), public.allowance_values_list(),
  public.set_organisation_district(uuid, text) from public, anon;
grant execute on function public.set_allowance_value(text, text, text, uuid, bigint, date, date,
  int, text), public.clear_allowance_value(uuid, text), public.allowance_values_list(),
  public.set_organisation_district(uuid, text) to authenticated;
