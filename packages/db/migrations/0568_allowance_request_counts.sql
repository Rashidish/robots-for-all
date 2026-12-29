-- Allowances AL-d2b (docs/specs/allowances.md AL-14; modules MOD-27): requests to upgrade and to
-- be sponsored (AL-c, migration 0566) in the back office's usage report. Private class
-- (back-office logic, ADR-0029): only owners call it.
--   * allowance_request_counts(): counts only (MOD-20), no names: for each allowance asked about
--     (the six limits and the grades a school may choose), how many schools and clubs asked to
--     upgrade, how many asked for a sponsor and how many of them still wait for an answer, by
--     kind, school type and province (a request is about the whole school or club, not a grade).
--     A school or club that asked twice for the same thing counts once.

create function public.allowance_request_counts() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees allowances' using errcode = '42501';
  end if;

  with asks as (
    select r.organisation_id as id, r.allowance, r.kind as ask, r.status,
           o.kind::text as kind,
           case when o.kind::text <> 'school' then 'not_a_school'
                when o.quintile is null then 'unknown'
                when o.quintile <= 3 then 'no_fee' else 'fee_paying' end as school_type,
           coalesce(nullif(btrim(o.province), ''), 'unknown') as province
      from public.allowance_requests r
      join public.organisations o on o.id = r.organisation_id
  ), grouped as (
    select allowance, 'kind' as by, kind as grp, id, ask, status from asks
    union all
    select allowance, 'school_type', school_type, id, ask, status from asks
    union all
    select allowance, 'province', province, id, ask, status from asks
  )
  select coalesce(jsonb_agg(jsonb_build_object('allowance', allowance, 'by', by, 'group', grp,
           'upgrade', n_upgrade, 'sponsor', n_sponsor, 'open', n_open)
           order by allowance, by, grp), '[]'::jsonb)
    into v_rows
    from (
      select allowance, by, grp,
             count(distinct id) filter (where ask = 'upgrade')::int as n_upgrade,
             count(distinct id) filter (where ask = 'sponsor')::int as n_sponsor,
             count(distinct id) filter (where status = 'open')::int as n_open
        from grouped
       group by allowance, by, grp
    ) r;

  return v_rows;
end
$$;
revoke all on function public.allowance_request_counts() from public, anon;
grant execute on function public.allowance_request_counts() to authenticated;
