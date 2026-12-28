-- Allowances AL-b1 (docs/specs/allowances.md AL-5 to AL-7, AL-16): allowance levels, with dates
-- and a grace period.
--   * Levels below the platform (AL-5): a kind of organisation, a school type (no-fee or
--     fee-paying, quintile 1 to 5), a province, a district, a package and one organisation (an
--     exception, with a reason and an end date). Sponsor deals come with AL-e.
--   * Which value wins (AL-6): the most specific level that has a value in force: an exception,
--     then a package, a district, a province, a school type and a kind; with none, the value from
--     Modules → Limits as before (platform, kind and organisation, each narrowing the one above).
--     Unlike other limits, a level here may raise the value as well as lower it, always inside the
--     bounds in code. When two values at the same level are in force (a no-fee value and a
--     quintile value, or two dated values that overlap), the more generous one is used. The
--     organisation's admin still narrows inside it for a class or a teacher, never widens (MOD-24).
--   * Time (AL-7): a value may start and end on a date; after its end it stays in force for its
--     grace period (default 30 days) before the level above applies again.
--   * Organisations gain the two facts the levels need that weren't kept yet: whether a school is
--     no-fee, and its district. Province and quintile are already kept (migration 0037). These are
--     facts about a school, never a person; owners set them, with a reason, audited.
--   * Only the allowance limits (the accounts module's six, AL-2) have levels; every other limit
--     is unchanged. Every change is in the audit log with the old and new value (AL-16).

alter table public.organisations
  add column no_fee boolean,
  add column district text check (district is null or char_length(btrim(district)) between 2 and 60),
  add constraint organisations_no_fee_school check (no_fee is null or kind = 'school');

/** Is this limit an allowance (AL-2), so it has allowance levels? */
create function public.is_allowance_limit(p_limit text) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.module_limits l
                      where l.id = p_limit and l.source = 'allowances (AL-2)') $$;
revoke all on function public.is_allowance_limit(text) from public, anon;

create table public.allowance_values (
  id uuid primary key default gen_random_uuid(),
  limit_id text not null references public.module_limits (id) on delete cascade,
  level text not null check (level in ('kind', 'school_type', 'province', 'district', 'package',
    'organisation')),
  -- What the level matches: a kind, a school type, a province, a district or a package id.
  match text check (match is null or char_length(match) between 1 and 60),
  organisation_id uuid references public.organisations (id) on delete cascade,
  value bigint not null,
  starts_on date,
  ends_on date,
  grace_days int not null default 30 check (grace_days between 0 and 365),
  reason text not null check (char_length(reason) between 10 and 300),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  check ((level = 'organisation') = (organisation_id is not null and match is null)),
  check (level = 'organisation' or match is not null),
  check (level <> 'organisation' or ends_on is not null),
  check (starts_on is null or ends_on is null or starts_on <= ends_on),
  check (level <> 'kind' or match in ('school', 'club')),
  check (level <> 'school_type' or match in ('no_fee', 'fee_paying', 'q1', 'q2', 'q3', 'q4', 'q5'))
);
create unique index allowance_values_one on public.allowance_values (limit_id, level,
  coalesce(lower(match), ''), coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'),
  coalesce(starts_on, '-infinity'::date));
alter table public.allowance_values enable row level security;
revoke all on public.allowance_values from public, anon, authenticated;

/** Is a dated value in force today: started, and not past its end plus its grace (AL-7)? */
create function public.allowance_in_force(v public.allowance_values) returns boolean
language sql stable
set search_path = ''
as $$
  select (v.starts_on is null or v.starts_on <= public.helper_today())
     and (v.ends_on is null or public.helper_today() <= v.ends_on + v.grace_days)
$$;
revoke all on function public.allowance_in_force(public.allowance_values) from public, anon;

/**
 * The most specific allowance level with a value in force for this organisation (AL-6), or null
 * when none: an exception, a package, a district, a province, a school type, a kind. Inside one
 * level, the more generous value.
 */
create function public.allowance_level_value(p_limit text, p_org uuid) returns bigint
language plpgsql stable security definer
set search_path = ''
as $$
declare
  o public.organisations;
  l public.module_limits;
  v_pkg text;
  v_level text;
  v bigint;
begin
  if p_org is null or not public.is_allowance_limit(p_limit) then return null; end if;
  select * into o from public.organisations where id = p_org;
  if o.id is null then return null; end if;
  select * into l from public.module_limits where id = p_limit;
  select p.package_id into v_pkg from public.organisation_packages p where p.organisation_id = p_org;
  foreach v_level in array array['organisation', 'package', 'district', 'province', 'school_type',
    'kind'] loop
    select case when l.direction = 'max' then max(a.value) else min(a.value) end into v
      from public.allowance_values a
     where a.limit_id = p_limit and a.level = v_level and public.allowance_in_force(a)
       and case v_level
             when 'organisation' then a.organisation_id = p_org
             when 'package' then a.match = v_pkg
             when 'district' then lower(a.match) = lower(btrim(o.district))
             when 'province' then lower(a.match) = lower(btrim(o.province))
             when 'school_type' then o.kind::text = 'school'
               and (a.match = 'q' || o.quintile
                 or (a.match = 'no_fee' and o.no_fee is true)
                 or (a.match = 'fee_paying' and o.no_fee is false))
             when 'kind' then a.match = o.kind::text
           end;
    if v is not null then return v; end if;
  end loop;
  return null;
end
$$;
revoke all on function public.allowance_level_value(text, uuid) from public, anon;

/**
 * module_limit_at (0187) with the allowance levels (AL-6): from the organisation down, an
 * allowance limit takes the most specific allowance level in force in place of the levels above,
 * then the unit (a class or a teacher) narrows it as before. Every other limit is unchanged.
 */
create or replace function public.module_limit_at(p_limit text, p_org uuid, p_unit_kind text,
  p_unit uuid, p_upto text) returns bigint
language plpgsql stable security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v bigint;
  x bigint;
  v_kind text;
  v_depth int := array_position(array['platform', 'kind', 'organisation', 'unit'], p_upto);
begin
  select * into l from public.module_limits where id = p_limit;
  if l.id is null then raise exception 'no such limit' using errcode = '22023'; end if;
  v := coalesce(public.module_limit_source(p_limit),
                (select value from public.module_limit_values
                  where limit_id = p_limit and level = 'platform'), l.dflt);
  if l.safety and not public.module_limit_tighter(l.direction, v, l.dflt) then v := l.dflt; end if;
  if p_org is not null and v_depth >= 2 then
    select o.kind::text into v_kind from public.organisations o where o.id = p_org;
    for x in
      select lv.value from public.module_limit_values lv
       where lv.limit_id = p_limit
         and ((lv.level = 'kind' and lv.org_kind = v_kind)
           or (v_depth >= 3 and lv.level = 'organisation' and lv.organisation_id = p_org))
    loop
      if public.module_limit_tighter(l.direction, x, v) then v := x; end if;
    end loop;
    if v_depth >= 3 then
      x := public.allowance_level_value(p_limit, p_org);
      if x is not null then v := x; end if;
    end if;
    v := least(l.ceiling, greatest(l.floor, v));
    if v_depth >= 4 then
      for x in
        select lv.value from public.module_limit_values lv
         where lv.limit_id = p_limit and lv.level = 'unit' and lv.organisation_id = p_org
           and lv.unit_kind = p_unit_kind and lv.unit_id = p_unit
      loop
        if public.module_limit_tighter(l.direction, x, v) then v := x; end if;
      end loop;
    end if;
  end if;
  return least(l.ceiling, greatest(l.floor, v));
end
$$;

-- --- Setting values (owners, AL-16) ------------------------------------------------------------

/**
 * Set an allowance value at one level (AL-5, AL-7), owner only, with a reason, audited with the
 * old and new value. p_match is the kind, school type, province, district or package id; p_org
 * the organisation for an exception (which needs an end date). A value with the same level, match
 * and start date is replaced. Returns the value's id.
 */
create function public.set_allowance_value(p_limit text, p_level text, p_match text, p_org uuid,
  p_value bigint, p_starts date, p_ends date, p_grace int, p_reason text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v_match text := nullif(btrim(coalesce(p_match, '')), '');
  v_before public.allowance_values;
  v_id uuid;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets allowances' using errcode = '42501';
  end if;
  select * into l from public.module_limits where id = p_limit;
  if l.id is null or not public.is_allowance_limit(p_limit) then
    raise exception 'not an allowance' using errcode = '22023';
  end if;
  if p_level is null or p_level not in ('kind', 'school_type', 'province', 'district', 'package',
    'organisation') then
    raise exception 'choose a level' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  if p_value is null or p_value < l.floor or p_value > l.ceiling then
    raise exception 'between % and %', l.floor, l.ceiling using errcode = '22023';
  end if;
  if p_level = 'organisation' then
    v_match := null;
    if p_org is null or not exists (select 1 from public.organisations o where o.id = p_org
                                     and o.kind::text in ('school', 'club')) then
      raise exception 'an exception is for one school or club' using errcode = '22023';
    end if;
    if p_ends is null then
      raise exception 'an exception needs an end date' using errcode = '22023';
    end if;
  elsif v_match is null then
    raise exception 'say which % it is for', replace(p_level, '_', ' ') using errcode = '22023';
  end if;
  if p_level = 'kind' and v_match not in ('school', 'club') then
    raise exception 'allowances are for schools and clubs' using errcode = '22023';
  end if;
  if p_level = 'school_type' and v_match not in ('no_fee', 'fee_paying', 'q1', 'q2', 'q3', 'q4',
    'q5') then
    raise exception 'a school type is no_fee, fee_paying or q1 to q5' using errcode = '22023';
  end if;
  if p_level = 'package' and not exists (select 1 from public.module_packages m
                                           where m.id = v_match) then
    raise exception 'no such package' using errcode = '22023';
  end if;
  if p_starts is not null and p_ends is not null and p_starts > p_ends then
    raise exception 'the start comes before the end' using errcode = '22023';
  end if;
  if p_grace is not null and p_grace not between 0 and 365 then
    raise exception 'a grace period of 0 to 365 days' using errcode = '22023';
  end if;
  select * into v_before from public.allowance_values a
   where a.limit_id = p_limit and a.level = p_level
     and coalesce(lower(a.match), '') = coalesce(lower(v_match), '')
     and a.organisation_id is not distinct from (case when p_level = 'organisation' then p_org end)
     and a.starts_on is not distinct from p_starts;
  if v_before.id is not null then
    update public.allowance_values
       set value = p_value, ends_on = p_ends, grace_days = coalesce(p_grace, 30),
           reason = btrim(p_reason), set_by = auth.uid(), set_at = now()
     where id = v_before.id;
    v_id := v_before.id;
  else
    insert into public.allowance_values (limit_id, level, match, organisation_id, value, starts_on,
      ends_on, grace_days, reason, set_by)
    values (p_limit, p_level, v_match, case when p_level = 'organisation' then p_org end, p_value,
      p_starts, p_ends, coalesce(p_grace, 30), btrim(p_reason), auth.uid())
    returning id into v_id;
  end if;
  perform public.write_audit('allowances.value', 'allowance:' || p_limit || ':' || p_level
      || coalesce(':' || v_match, '') || coalesce(':' || p_org, ''),
    case when v_before.id is null then null
         else jsonb_build_object('value', v_before.value, 'starts_on', v_before.starts_on,
           'ends_on', v_before.ends_on, 'grace_days', v_before.grace_days) end,
    jsonb_build_object('value', p_value, 'starts_on', p_starts, 'ends_on', p_ends,
      'grace_days', coalesce(p_grace, 30)),
    btrim(p_reason));
  return v_id;
end
$$;
revoke all on function public.set_allowance_value(text, text, text, uuid, bigint, date, date, int,
  text) from public, anon;
grant execute on function public.set_allowance_value(text, text, text, uuid, bigint, date, date,
  int, text) to authenticated;

/** Take an allowance value away (the level above applies again at once), owner only, audited. */
create function public.clear_allowance_value(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.allowance_values;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets allowances' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  delete from public.allowance_values where id = p_id returning * into v;
  if v.id is null then raise exception 'no such value' using errcode = '22023'; end if;
  perform public.write_audit('allowances.value', 'allowance:' || v.limit_id || ':' || v.level
      || coalesce(':' || v.match, '') || coalesce(':' || v.organisation_id, ''),
    jsonb_build_object('value', v.value, 'starts_on', v.starts_on, 'ends_on', v.ends_on,
      'grace_days', v.grace_days), null, btrim(p_reason));
end
$$;
revoke all on function public.clear_allowance_value(uuid, text) from public, anon;
grant execute on function public.clear_allowance_value(uuid, text) to authenticated;

/** Every allowance value, for the back office (owners), with whether it is in force today. */
create function public.allowance_values_list()
returns table (id uuid, limit_id text, level text, match text, organisation_id uuid,
  organisation text, value bigint, starts_on date, ends_on date, grace_days int,
  in_force boolean, reason text, set_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees these' using errcode = '42501';
  end if;
  return query
    select a.id, a.limit_id, a.level, a.match, a.organisation_id, o.name, a.value, a.starts_on,
           a.ends_on, a.grace_days, public.allowance_in_force(a), a.reason, a.set_at
      from public.allowance_values a
      left join public.organisations o on o.id = a.organisation_id
     order by a.limit_id,
              array_position(array['kind', 'school_type', 'province', 'district', 'package',
                'organisation'], a.level), a.match, a.starts_on nulls first;
end
$$;
revoke all on function public.allowance_values_list() from public, anon;
grant execute on function public.allowance_values_list() to authenticated;

/** A school's no-fee status and district, for the levels (AL-5), owner only, audited. */
create function public.set_organisation_school_facts(p_org uuid, p_no_fee boolean,
  p_district text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  o public.organisations;
  v_district text := nullif(btrim(coalesce(p_district, '')), '');
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets these' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select * into o from public.organisations where id = p_org;
  if o.id is null then raise exception 'no such organisation' using errcode = '22023'; end if;
  if p_no_fee is not null and o.kind::text <> 'school' then
    raise exception 'no-fee is for schools' using errcode = '22023';
  end if;
  if v_district is not null and char_length(v_district) not between 2 and 60 then
    raise exception 'a district of 2 to 60 characters' using errcode = '22023';
  end if;
  update public.organisations set no_fee = p_no_fee, district = v_district where id = p_org;
  perform public.write_audit('allowances.school_facts', 'organisation:' || p_org,
    jsonb_build_object('no_fee', o.no_fee, 'district', o.district),
    jsonb_build_object('no_fee', p_no_fee, 'district', v_district), btrim(p_reason));
end
$$;
revoke all on function public.set_organisation_school_facts(uuid, boolean, text, text)
  from public, anon;
grant execute on function public.set_organisation_school_facts(uuid, boolean, text, text)
  to authenticated;
