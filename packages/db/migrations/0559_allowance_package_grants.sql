-- Allowances AL-b2 (docs/specs/allowances.md AL-5, AL-6): the package level. Public class: the
-- grants table (migration 0557) takes a second source, and the check that reads it ranks it.
--   * A package grant is one allowance value a school or club has through its package (its tier,
--     modules MOD-18). Packages are private (ADR-0029), so the private migration 0560 is the only
--     writer of these grants, and this public part never reads a package table.
--   * A package grant has no dates: it lasts while the organisation has the package.
--   * Which value wins (AL-6): an exception for one organisation, then a sponsor deal, then the
--     package, then district, province, quintile and school type.

alter table public.allowance_grants drop constraint allowance_grants_source_check;
alter table public.allowance_grants
  add constraint allowance_grants_source_check check (source in ('deal', 'package'));
alter table public.allowance_grants alter column ends_on drop not null;
alter table public.allowance_grants
  add constraint allowance_grants_deal_ends check (source <> 'deal' or ends_on is not null);

/**
 * The value an allowance has for one organisation from AL-5's levels: the most specific level
 * set and live (an exception, a sponsor deal's grant, a package's grant, then district, province,
 * quintile, school type), else null. Among two live values at one level, the one set last; among
 * grants at one level, the larger.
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
