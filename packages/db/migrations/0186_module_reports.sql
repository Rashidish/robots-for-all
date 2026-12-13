-- Modules MOD-e2 (docs/specs/modules.md MOD-19, MOD-20): module reports in the back office.
--   * Which add-on modules and which package each organisation has (for reporting and, later,
--     billing; no prices).
--   * How much each module is used in a period, from what the modules already record (counts
--     only, as impact reporting): a count under the reports' minimum group size (10 or more) is
--     shown empty, never as a number.
-- A learner's use counts for the organisation the impact reports give them (one each: a school
-- before a club before a family group). Modules that record nothing countable yet are listed
-- as not measured. Owners only, like the other Modules screens.

/** Every counted use of a module in a period, by organisation (internal: not for callers). */
create function public.module_usage_cells(p_from date, p_to date)
returns table (module text, organisation_id uuid, uses bigint)
language sql stable security definer
set search_path = ''
as $$
  select u.module, u.organisation_id, sum(u.n)::bigint
    from (
      select 'ai_helper' as module, c.organisation_id, h.asked::bigint as n
        from public.helper_class_usage h join public.classes c on c.id = h.class_id
       where h.day between p_from and p_to
      union all
      select 'build_together', r.organisation_id, 1 from public.room_log r
       where r.opened_at::date between p_from and p_to
      union all
      select 'build_together_voice', r.organisation_id, 1 from public.room_log r
       where r.opened_at::date between p_from and p_to and r.voice_minutes > 0
      union all
      select 'submissions', f.organisation_id, 1 from public.submissions s
        join public.stats_learner_facts f on f.learner_id = s.learner_ids[1]
       where s.handed_in_at::date between p_from and p_to
      union all
      select 'community_projects', f.organisation_id, 1 from public.library_projects p
        join public.stats_learner_facts f on f.learner_id = p.owner_learner
       where p.shared_at::date between p_from and p_to
      union all
      select 'competitions', f.organisation_id, 1 from public.competition_entries e
        join public.stats_learner_facts f on f.learner_id = e.learner_id
       where e.received_at::date between p_from and p_to
      union all
      select 'certificates', f.organisation_id, 1 from public.certificate_codes cc
        join public.badge_awards b on b.id = cc.badge_award_id
        join public.stats_learner_facts f on f.learner_id = b.learner_id
       where cc.issued_on between p_from and p_to and cc.revoked_at is null
      union all
      select 'parent_engagement', f.organisation_id, 1 from public.parent_messages m
        join public.stats_learner_facts f on f.learner_id = m.learner_id
       where m.created_at::date between p_from and p_to
    ) u
   where u.organisation_id is not null
   group by u.module, u.organisation_id
$$;

/** The modules that have a usage count (the same list as module_usage_cells). */
create function public.module_measured(p_module text) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_module = any (array['ai_helper', 'build_together', 'build_together_voice',
    'submissions', 'community_projects', 'competitions', 'certificates', 'parent_engagement'])
$$;

create function public.module_report_check(p_from date, p_to date) returns int
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees module reports' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise exception 'choose a period of at most a year' using errcode = '22023';
  end if;
  return (select min_group from public.report_settings);
end
$$;

/** Each module: how many organisations have it now, and its uses in the period. */
create function public.module_report_totals(p_from date, p_to date)
returns table (id text, grp text, kind text, measured boolean, organisations_on int,
  uses bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_min int := public.module_report_check(p_from, p_to);
begin
  return query
    with cells as (select * from public.module_usage_cells(p_from, p_to))
    select m.id, m.grp, m.kind, public.module_measured(m.id),
           (select count(*)::int from public.organisations o where public.module_on(m.id, o.id)),
           case when not public.module_measured(m.id) then null
                else (select case when coalesce(sum(c.uses), 0) < v_min then null
                                  else sum(c.uses)::bigint end
                        from cells c where c.module = m.id) end
      from public.modules m
     order by array_position(array['learning', 'teaching', 'ai', 'together', 'competitions',
       'families', 'parts', 'foundations', 'reports'], m.grp), m.id;
end
$$;

/**
 * Each organisation (of a kind, with a package, or all): its package, the add-on modules on for
 * it now, and its uses of each measured module in the period (under the minimum: empty). At most
 * 500 a page, by name.
 */
create function public.module_report(p_from date, p_to date, p_kind text default null,
  p_package text default null, p_offset int default 0)
returns table (organisation_id uuid, organisation text, kind text, package text,
  addons_on text[], usage jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_min int := public.module_report_check(p_from, p_to);
begin
  return query
    with orgs as (
      select o.id, o.name, o.kind::text as kind, op.package_id
        from public.organisations o
        left join public.organisation_packages op on op.organisation_id = o.id
       where (p_kind is null or o.kind::text = p_kind)
         and (p_package is null or (p_package = '-' and op.package_id is null)
              or op.package_id = p_package)
       order by o.name, o.id
       limit 500 offset greatest(coalesce(p_offset, 0), 0)
    ),
    cells as (
      select c.* from public.module_usage_cells(p_from, p_to) c
       where c.organisation_id in (select id from orgs)
    )
    select o.id, o.name, o.kind, o.package_id,
           array(select m.id from public.modules m
                  where m.kind = 'addon' and public.module_on(m.id, o.id) order by m.id),
           coalesce((select jsonb_object_agg(c.module, case when c.uses < v_min then null
                                                            else c.uses end)
                       from cells c where c.organisation_id = o.id), '{}'::jsonb)
      from orgs o
     order by o.name, o.id;
end
$$;

revoke all on function public.module_usage_cells(date, date), public.module_report_check(date, date)
  from public, anon, authenticated;
revoke all on function public.module_report_totals(date, date),
  public.module_report(date, date, text, text, int) from public, anon;
grant execute on function public.module_report_totals(date, date),
  public.module_report(date, date, text, text, int) to authenticated;
