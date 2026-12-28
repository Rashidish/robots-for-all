-- Allowances AL-e1 (docs/specs/allowances.md AL-5, AL-6, AL-15): allowance grants, the level a
-- sponsor deal gives a school or club. Public class: the table and the check that reads it. The
-- deals themselves (the sponsor from the funders register, its schools, values and dates) are
-- back-office logic in a private migration (0558), which is the only writer of this table.
--   * A grant is one allowance value for one school or club, with dates (an end date always) and a
--     grace period after the end (AL-7), and where it came from (a deal).
--   * Which value wins (AL-6): a grant ranks below an exception for one organisation and above
--     district, province, quintile and school type (AL-5's order). Two live grants for one school
--     or club: the larger, so one sponsor's deal never shrinks another's.

create table public.allowance_grants (
  id uuid primary key default gen_random_uuid(),
  limit_id text not null references public.module_limits (id) on delete cascade
    check (public.allowance_limit(limit_id)),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  value bigint not null,
  starts_on date,
  ends_on date not null,
  grace_days int not null default 30 check (grace_days between 0 and 365),
  source text not null check (source in ('deal')),
  source_id uuid not null,
  set_at timestamptz not null default now(),
  check (starts_on is null or starts_on <= ends_on)
);
create index allowance_grants_org on public.allowance_grants (organisation_id, limit_id);
create index allowance_grants_source on public.allowance_grants (source, source_id);
alter table public.allowance_grants enable row level security;
revoke all on public.allowance_grants from public, anon, authenticated;

/**
 * The value an allowance has for one organisation from AL-5's levels: the most specific level
 * set and live (an exception, a sponsor deal's grant, then district, province, quintile, school
 * type), else null. Among two live values at one level, the one set last; among grants, the
 * larger.
 */
create or replace function public.allowance_level_value(p_limit text, p_org uuid) returns bigint
language sql stable security definer
set search_path = ''
as $$
  select x.value from (
    select a.value,
           array_position(array['organisation', 'deal', 'district', 'province', 'quintile',
             'school_type'], a.level) as rank,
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
    select g.value, 2, null
      from public.allowance_grants g
     where g.limit_id = p_limit and g.organisation_id = p_org
       and public.allowance_value_live(g.starts_on, g.ends_on, g.grace_days)
  ) x
  order by x.rank, x.set_at desc nulls last, x.value desc
  limit 1
$$;
