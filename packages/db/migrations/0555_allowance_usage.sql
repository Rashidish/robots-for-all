-- Allowances AL-d2a (docs/specs/allowances.md AL-14; modules MOD-27): the usage report on the back
-- office's allowances screen. Private class (back-office logic, ADR-0029): only owners call it.
--   * allowance_for(limit, organisation): the allowance a school or club has, worked out as
--     module_limit_value does while allowances are on (migration 0553): the most specific AL-5
--     level set and live, in the bounds, narrowed by the organisation's own value; else the
--     platform's and kind's value. It does not look at the switch, so the report shows where
--     schools and clubs would stand before the owner switches allowances on.
--   * allowance_usage_report(): counts only (MOD-20), no names: for each of the six allowance
--     limits, how many schools and clubs there are, how many are at their allowance and how many
--     are over it (values lowered after classes were made: nothing is deleted, AL-9), by kind,
--     school type, province and grade. A school or club with classes in two grades counts in
--     both grades. These show where to set prices and what to ask sponsors for.
-- Requests to upgrade and to be sponsored join the report with AL-c (AL-d2b).

/** The allowance one school or club has now, as if allowances were on (AL-6). */
create function public.allowance_for(p_limit text, p_org uuid) returns bigint
language plpgsql stable security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v bigint;
  x bigint;
begin
  v := public.allowance_level_value(p_limit, p_org);
  if v is null then
    return public.module_limit_at(p_limit, p_org, null, null, 'unit');
  end if;
  select * into l from public.module_limits where id = p_limit;
  v := least(l.ceiling, greatest(l.floor, v));
  for x in
    select lv.value from public.module_limit_values lv
     where lv.limit_id = p_limit and lv.organisation_id = p_org and lv.level = 'organisation'
  loop
    if public.module_limit_tighter(l.direction, x, v) then v := x; end if;
  end loop;
  return least(l.ceiling, greatest(l.floor, v));
end
$$;
revoke all on function public.allowance_for(text, uuid) from public, anon, authenticated;

/** Schools and clubs at or over their allowances, counts only (AL-14). Owners only. */
create function public.allowance_usage_report() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees allowances' using errcode = '42501';
  end if;

  with orgs as (
    select o.id, o.kind::text as kind,
           case when o.kind::text <> 'school' then 'not_a_school'
                when o.quintile is null then 'unknown'
                when o.quintile <= 3 then 'no_fee' else 'fee_paying' end as school_type,
           coalesce(nullif(btrim(o.province), ''), 'unknown') as province
      from public.organisations o
     where o.kind::text in ('school', 'club')
  ), limits as (
    select unnest(array['accounts.teachers_per_organisation',
      'accounts.grades_per_organisation', 'accounts.teachers_per_grade',
      'accounts.classes_per_teacher', 'accounts.learners_per_class',
      'accounts.learners_per_organisation']) as limit_id
  ), usage as (
    select o.*, l.limit_id,
           public.allowance_used(l.limit_id, o.id) as used,
           public.allowance_for(l.limit_id, o.id) as allowed
      from orgs o cross join limits l
  ), grades as (
    select distinct c.organisation_id as id,
           public.allowance_band(c.grade_band, c.age_from, c.age_to) as grade
      from public.classes c
     where c.organisation_id in (select id from orgs)
  ), grouped as (
    select limit_id, 'kind' as by, kind as grp, used, allowed from usage
    union all
    select limit_id, 'school_type', school_type, used, allowed from usage
    union all
    select limit_id, 'province', province, used, allowed from usage
    union all
    select u.limit_id, 'grade', g.grade, u.used, u.allowed
      from usage u join grades g on g.id = u.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('limit', limit_id, 'by', by, 'group', grp,
           'organisations', n, 'at', n_at, 'over', n_over)
           order by limit_id, by, grp), '[]'::jsonb)
    into v_rows
    from (
      select limit_id, by, grp, count(*)::int as n,
             count(*) filter (where used > 0 and used = allowed)::int as n_at,
             count(*) filter (where used > allowed)::int as n_over
        from grouped
       group by limit_id, by, grp
    ) r;

  return jsonb_build_object('switch_on', public.allowances_on(), 'rows', v_rows);
end
$$;
revoke all on function public.allowance_usage_report() from public, anon;
grant execute on function public.allowance_usage_report() to authenticated;
