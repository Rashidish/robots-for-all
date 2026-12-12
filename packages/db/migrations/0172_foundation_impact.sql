-- Foundations FO-g1 (spec docs/specs/foundations.md FO-30, FO-31): foundation learners in our
-- impact reporting, and the foundation's own impact report.
--
-- FO-30: learners in a foundation's classes already count with user type `foundation`; now their
-- counts also carry the foundation (as schools' and clubs' do), so our report builder can scope
-- to foundations and filter by the kind. A learner in a school class and a foundation class counts
-- once, for the school (as before), then the club, then the foundation.
--
-- FO-31: the foundation's admin runs the same counts for its own organisation only, from the same
-- daily counts as ours, so the numbers match: counts only, groups under the minimum group size
-- (at least 10) hidden, and the smallest other group hidden too when only one is small. A
-- foundation's learners are many and spread across centres, so its own report may be split by
-- gender or age band (the three-organisation rule is for scopes of a few schools).

create or replace view public.stats_learner_facts as
  select distinct on (l.id)
    l.id as learner_id, l.grade, l.language, l.gender::text as gender,
    coalesce(l.age_band,
      case when l.self_user_id is null then public.band_from_grade(l.grade) else a.age_band end)
      as age_band,
    case when l.self_user_id is not null then 'personal' else o.kind::text end as user_type,
    coalesce(o.province, g.province, a.province) as province,
    o.quintile, o.area::text as area,
    case when o.kind::text in ('school', 'club', 'foundation') then o.id end as organisation_id
  from public.learners l
  left join public.class_learners cl on cl.learner_id = l.id
  left join public.classes c on c.id = cl.class_id
  left join public.organisations o on o.id = c.organisation_id
  left join lateral (
    select min(ad.province) as province from public.learner_guardians lg
      join public.adults ad on ad.user_id = lg.user_id where lg.learner_id = l.id
  ) g on true
  left join public.adults a on a.user_id = l.self_user_id
  order by l.id,
    case o.kind::text when 'school' then 1 when 'club' then 2 when 'foundation' then 3
      when 'family' then 4 else 5 end;
revoke all on public.stats_learner_facts from public, anon, authenticated;

/** Schools, clubs and foundations a scope can hold (names are organisations', not people's). */
create or replace function public.report_organisations()
returns table (id uuid, kind text, name text, province text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_reports();
  return query select o.id, o.kind::text, o.name, o.province from public.organisations o
   where o.kind::text in ('school', 'club', 'foundation') order by o.name;
end
$$;

/** Makes or changes a scope (p_id null: a new one). Schools, clubs and foundations. */
create or replace function public.save_report_scope(p_id uuid, p_name text, p_orgs uuid[])
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_reports(); v_id uuid;
begin
  if exists (select 1 from unnest(p_orgs) as x(id) where not exists (
      select 1 from public.organisations o where o.id = x.id
         and o.kind::text in ('school', 'club', 'foundation'))) then
    raise exception 'a scope holds only schools, clubs and foundations' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.report_scopes (name, organisation_ids, created_by)
    values (btrim(p_name), p_orgs, v_user) returning id into v_id;
  else
    update public.report_scopes set name = btrim(p_name), organisation_ids = p_orgs, updated_at = now()
     where id = p_id returning id into v_id;
  end if;
  insert into public.audit_log (user_id, action, target, after)
  values (v_user, 'reports.scope', v_id::text,
          jsonb_build_object('name', p_name, 'organisations', cardinality(p_orgs)));
  return v_id;
end
$$;

/** The measures a foundation's own report offers (FO-31): learners, learning, paper. */
create function public.foundation_report_measures() returns text[]
language sql immutable as $$
  select array['learners_enrolled', 'active_learners', 'badges_awarded', 'learning_gain',
               'submissions', 'teacher_observations', 'work_on_paper', 'work_on_screen']
$$;

/**
 * The foundation's own impact report (FO-31): the same daily counts as ours, for its own
 * organisation only. Its admin (or an owner, for the back office) runs it.
 */
create function public.foundation_impact_cells(p_org uuid, p_measure text, p_from date,
  p_to date, p_splits text[] default '{}', p_filters jsonb default '{}')
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_allowed text[] := array['item', 'language', 'grade', 'gender', 'age_band'];
  v_split text;
  v_key text;
  v_cols text := '';
  v_cell text := '''{}''::jsonb';
  v_where text := '';
  v_from date := p_from;
  v_to date := p_to;
  v_min int;
begin
  if not public.has_role('owner') then
    perform public.foundation_admin_check(p_org);
  end if;
  if not public.is_foundation_org(p_org) then
    raise exception 'not a foundation' using errcode = '22023';
  end if;
  if not p_measure = any (public.foundation_report_measures()) then
    raise exception 'not a measure in the foundation report: %', p_measure using errcode = '22023';
  end if;
  select min_group into v_min from public.report_settings;
  v_min := greatest(coalesce(v_min, 10), 10);
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'choose a period' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_splits, '{}')) > 2 then
    raise exception 'at most two splits at a time' using errcode = '22023';
  end if;
  foreach v_split in array coalesce(p_splits, '{}') loop
    if not v_split = any (v_allowed) then
      raise exception 'not a split: %', v_split using errcode = '22023';
    end if;
    v_cols := v_cols || format(', %I', v_split);
    v_cell := v_cell || format(' || jsonb_build_object(%L, %I)', v_split, v_split);
  end loop;
  if jsonb_typeof(coalesce(p_filters, '{}')) <> 'object' then
    raise exception 'filters must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(coalesce(p_filters, '{}')) loop
    if v_key = any (v_allowed) then
      v_where := v_where || format(' and %I::text = %L', v_key, p_filters ->> v_key);
    else
      raise exception 'not a filter: %', v_key using errcode = '22023';
    end if;
  end loop;
  if p_measure = 'active_learners' then
    if p_from <> date_trunc('month', p_from)::date or p_to >= (p_from + interval '1 month')::date then
      raise exception 'people are counted per month: choose one whole month' using errcode = '22023';
    end if;
  elsif p_measure = 'learners_enrolled' then
    select max(s.day) into v_from from public.stats_daily s
     where s.measure = p_measure and s.day between p_from and p_to
       and s.organisation_id = p_org;
    v_to := v_from;
  end if;

  perform public.write_audit('foundation.report_run', 'foundation:' || p_org, null,
    jsonb_build_object('measure', p_measure, 'from', p_from, 'to', p_to,
                       'splits', to_jsonb(coalesce(p_splits, '{}'))), null);

  return query execute format(
    $q$
    with cells as (
      select %s as cell, sum(value)::bigint as value from public.stats_daily
       where measure = $1 and day between $2 and $3 and organisation_id = $5 %s
       group by () %s
    ), ranked as (
      select c.*, c.value < $4 as small,
             row_number() over (order by c.value, c.cell::text) as n,
             count(*) filter (where c.value < $4) over () as smalls,
             count(*) over () as cells
        from cells c
    )
    select cell,
           case when small or (smalls = 1 and cells > 1 and n = 2) then null else value end,
           small or (smalls = 1 and cells > 1 and n = 2)
      from ranked order by cell::text
    $q$, v_cell, v_where, v_cols)
  using p_measure, v_from, v_to, v_min, p_org;
end
$$;

revoke all on function public.foundation_report_measures(),
  public.foundation_impact_cells(uuid, text, date, date, text[], jsonb) from public, anon;
grant execute on function public.foundation_report_measures(),
  public.foundation_impact_cells(uuid, text, date, date, text[], jsonb) to authenticated;
