-- Allowances AL-b2 (docs/specs/allowances.md AL-5, AL-6, AL-7): the package level. Public class:
-- the grant table and the check that reads it. A package's allowance values (which packages are
-- private, ADR-0029) are set in a private migration (0560), the only writer of package grants.
--   * A package grant is one allowance value for one school or club from the package it has
--     (organisation_packages), with the package value's dates and grace if it has any; a package
--     is given without an end date, so a package grant may have none.
--   * Which value wins (AL-6, AL-5's order): an exception for one organisation, a sponsor deal,
--     the package, then district, province, quintile and school type.

alter table public.allowance_grants
  drop constraint allowance_grants_source_check,
  add constraint allowance_grants_source_check check (source in ('deal', 'package')),
  alter column source_id drop not null,
  alter column ends_on drop not null,
  add constraint allowance_grants_source_shape check (
    (source = 'deal' and source_id is not null and ends_on is not null)
    or (source = 'package' and source_id is null));
create unique index allowance_grants_one_package on public.allowance_grants
  (organisation_id, limit_id) where source = 'package';

/**
 * The value an allowance has for one organisation from AL-5's levels: the most specific level
 * set and live (an exception, a sponsor deal's grant, the package's grant, then district,
 * province, quintile, school type), else null. Among two live values at one level, the one set
 * last; among deals' grants, the larger.
 */
create or replace function public.allowance_level_value(p_limit text, p_org uuid) returns bigint
language sql stable security definer
set search_path = ''
as $$
  select x.value from (
    select a.value,
           array_position(array['organisation', 'deal', 'package', 'district', 'province',
             'quintile', 'school_type'], a.level) as rank,
           a.set_at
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
    union all
    select g.value, case g.source when 'deal' then 2 else 3 end, null
      from public.allowance_grants g
     where g.limit_id = p_limit and g.organisation_id = p_org
       and public.allowance_value_live(g.starts_on, g.ends_on, g.grace_days)
  ) x
  order by x.rank, x.set_at desc nulls last, x.value desc
  limit 1
$$;
