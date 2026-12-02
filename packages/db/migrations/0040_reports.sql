-- Impact reporting IR-4 (docs/specs/impact-reporting.md §6; ADR-0020): what the report builder
-- needs in the database.
--  * Scopes: named groups of schools and clubs (a funder's 20 schools). Counts now carry the
--    school or club they belong to; family groups and personal learners never do (§6: only as
--    totals by province).
--  * stats_cells takes filters and a scope, at most two splits, and refuses combinations that
--    would narrow to a few people (a scope of one or two schools split by gender or age band).
--  * The minimum group size is a setting: owners can raise it, never set it below 10.
--  * Saved reports (named, with an owner, re-run with a new period), and the monthly running cost
--    and safety incident counts the team enters by hand (§3 cost and trust measures).

alter table public.stats_daily add column organisation_id uuid;
alter table public.stats_daily drop constraint stats_daily_cell;
alter table public.stats_daily add constraint stats_daily_cell unique nulls not distinct
  (day, measure, item, kind, language, grade, province, quintile, area, gender, age_band, user_type,
   organisation_id);

create or replace view public.stats_learner_facts as
  select distinct on (l.id)
    l.id as learner_id, l.grade, l.language, l.gender::text as gender,
    coalesce(l.age_band,
      case when l.self_user_id is null then public.band_from_grade(l.grade) else a.age_band end)
      as age_band,
    case when l.self_user_id is not null then 'personal' else o.kind::text end as user_type,
    coalesce(o.province, g.province, a.province) as province,
    o.quintile, o.area::text as area,
    case when o.kind::text in ('school', 'club') then o.id end as organisation_id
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
    case o.kind::text when 'school' then 1 when 'club' then 2 when 'family' then 3 else 4 end;
revoke all on public.stats_learner_facts from public, anon, authenticated;

create or replace function public.build_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_month date := date_trunc('month', current_date)::date;
  v_last_month date := (date_trunc('month', current_date) - interval '1 month')::date;
  v_rows int := 0;
  v_n int;
begin
  -- Prints: roll every raw event in, then it is gone.
  with gone as (delete from public.print_events returning day, item, kind, language, who)
  insert into public.stats_daily as s (day, measure, item, kind, language, user_type, value)
  select day, 'prints', item, kind::text, language, who, count(*) from gone
   group by day, item, kind, language, who
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- "I taught this": rebuilt in full (the counts themselves are kept).
  delete from public.stats_daily where measure in ('lessons_taught', 'taught_learners');
  create temporary table taught_cells on commit drop as
  select t.taught_on as day, t.lesson_id as item, t.grade, t.province,
         case when not t.signed_in then 'anonymous'
              when exists (select 1 from public.adult_kinds k
                            where k.user_id = t.adult_id and k.kind = 'teacher') then 'teacher'
              else 'coach' end as user_type,
         t.learners, coalesce(t.girls, 0) as girls, coalesce(t.boys, 0) as boys
    from public.taught_counts t;
  insert into public.stats_daily (day, measure, item, grade, province, user_type, value)
  select day, 'lessons_taught', item, grade, province, user_type, count(*) from taught_cells
   group by day, item, grade, province, user_type;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  insert into public.stats_daily as s (day, measure, item, grade, province, user_type, gender, value)
  select day, 'taught_learners', item, grade, province, user_type, g.gender, sum(g.n)
    from taught_cells,
         lateral (values ('female', girls), ('male', boys), (null, learners - girls - boys)) g(gender, n)
   where g.n > 0
   group by day, item, grade, province, user_type, g.gender
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Records of the last 3 days, by the learner's splits (older days stay as they were).
  delete from public.stats_daily
   where day >= v_from and measure in ('answer_sheets_returned', 'badges_awarded', 'teacher_observations');
  insert into public.stats_daily
    (day, measure, item, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select r.day, r.measure, r.item, f.language, f.grade, f.province, f.quintile, f.area, f.gender,
         f.age_band, f.user_type, f.organisation_id, count(*)
    from (
      select received_at::date as day, 'answer_sheets_returned' as measure, lesson_id as item, learner_id
        from public.sheet_records where revoked_at is null and received_at::date >= v_from
      union all
      select awarded_at::date, 'badges_awarded', badge_id, learner_id
        from public.badge_awards where revoked_at is null and awarded_at::date >= v_from
      union all
      select observed_on, 'teacher_observations', code, learner_id
        from public.junior_observations where seen and observed_on >= v_from
    ) r
    join public.stats_learner_facts f on f.learner_id = r.learner_id
   group by r.day, r.measure, r.item, f.language, f.grade, f.province, f.quintile, f.area,
            f.gender, f.age_band, f.user_type, f.organisation_id;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Active learners, once each per month (this month and last).
  delete from public.stats_daily where measure = 'active_learners' and day >= v_last_month;
  insert into public.stats_daily
    (day, measure, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select a.month, 'active_learners', f.language, f.grade, f.province, f.quintile, f.area, f.gender,
         f.age_band, f.user_type, f.organisation_id, count(distinct a.learner_id)
    from (
      select date_trunc('month', recorded_at)::date as month, learner_id from public.sheet_records
       where revoked_at is null and recorded_at >= v_last_month
      union
      select date_trunc('month', observed_on)::date, learner_id from public.junior_observations
       where observed_on >= v_last_month
      union
      select date_trunc('month', awarded_at)::date, learner_id from public.badge_awards
       where revoked_at is null and awarded_at >= v_last_month
    ) a
    join public.stats_learner_facts f on f.learner_id = a.learner_id
   group by a.month, f.language, f.grade, f.province, f.quintile, f.area, f.gender, f.age_band,
            f.user_type, f.organisation_id;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Adults seen this month, by kind (an adult who is a teacher and a parent counts in each).
  delete from public.stats_daily where measure = 'adults_active' and day = v_month;
  insert into public.stats_daily (day, measure, kind, province, gender, age_band, value)
  select v_month, 'adults_active', k.kind, a.province, a.gender::text, a.age_band, count(distinct a.user_id)
    from public.adults a
    join (select distinct user_id, kind from public.adult_kinds) k on k.user_id = a.user_id
   where a.last_seen_at >= v_month
   group by k.kind, a.province, a.gender, a.age_band;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Today's snapshot: learners enrolled, and schools, clubs and family groups with a learner.
  delete from public.stats_daily
   where day = current_date and measure in ('learners_enrolled', 'organisations');
  insert into public.stats_daily
    (day, measure, language, grade, province, quintile, area, gender, age_band, user_type,
     organisation_id, value)
  select current_date, 'learners_enrolled', f.language, f.grade, f.province, f.quintile, f.area,
         f.gender, f.age_band, f.user_type, f.organisation_id, count(*)
    from public.stats_learner_facts f
   group by f.language, f.grade, f.province, f.quintile, f.area, f.gender, f.age_band, f.user_type,
            f.organisation_id;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  insert into public.stats_daily (day, measure, kind, province, quintile, area, organisation_id, value)
  select current_date, 'organisations', o.kind::text, o.province, o.quintile, o.area::text,
         case when o.kind::text in ('school', 'club') then o.id end, count(*)
    from public.organisations o
   where exists (select 1 from public.classes c join public.class_learners cl on cl.class_id = c.id
                  where c.organisation_id = o.id)
   group by o.kind, o.province, o.quintile, o.area,
            case when o.kind::text in ('school', 'club') then o.id end;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end
$$;

-- --- Settings, scopes, saved reports, costs ----------------------------------------------------

create table public.report_settings (
  id boolean primary key default true check (id),
  min_group int not null default 10 check (min_group >= 10)
);
insert into public.report_settings default values;

create table public.report_scopes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(btrim(name)) between 2 and 80),
  organisation_ids uuid[] not null check (cardinality(organisation_ids) between 1 and 500),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.saved_reports (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  audience text not null check (audience in ('school', 'department', 'funder', 'investor', 'public', 'team')),
  -- The builder's choices (measures, splits, filters, scope, period kind, comparison, language).
  spec jsonb not null check (jsonb_typeof(spec) = 'object' and length(spec::text) <= 8000),
  owner_id uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.running_costs (
  month date primary key check (month = date_trunc('month', month)::date),
  cost_zar numeric(12, 2) not null check (cost_zar >= 0),
  safety_incidents int not null default 0 check (safety_incidents >= 0),
  note text check (note is null or length(note) <= 300),
  entered_by uuid references auth.users (id) on delete set null
);

alter table public.report_settings enable row level security;
alter table public.report_scopes enable row level security;
alter table public.saved_reports enable row level security;
alter table public.running_costs enable row level security;
revoke all on public.report_settings, public.report_scopes, public.saved_reports, public.running_costs
  from public, anon, authenticated;

/** The reports role or an owner (with MFA), else an error. */
create function public.require_reports() returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('reports') or public.has_role('owner')) then
    raise exception 'reports need the reports role' using errcode = '42501';
  end if;
  return auth.uid();
end
$$;

create function public.report_min_group() returns int
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_reports();
  return (select min_group from public.report_settings);
end
$$;

/** Owners only; never below 10. */
create function public.set_report_min_group(p_min int) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before int;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner changes the minimum group size' using errcode = '42501';
  end if;
  if p_min is null or p_min < 10 then
    raise exception 'the minimum group size can''t be below 10' using errcode = '22023';
  end if;
  select min_group into v_before from public.report_settings;
  update public.report_settings set min_group = p_min;
  insert into public.audit_log (user_id, action, target, before, after)
  values (auth.uid(), 'reports.min_group', 'report_settings',
          jsonb_build_object('min_group', v_before), jsonb_build_object('min_group', p_min));
end
$$;

/** Schools and clubs a scope can hold (names are organisations', not people's). */
create function public.report_organisations()
returns table (id uuid, kind text, name text, province text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_reports();
  return query select o.id, o.kind::text, o.name, o.province from public.organisations o
   where o.kind::text in ('school', 'club') order by o.name;
end
$$;

create function public.report_scope_list()
returns table (id uuid, name text, organisation_ids uuid[], updated_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_reports();
  return query select s.id, s.name, s.organisation_ids, s.updated_at from public.report_scopes s
   order by s.name;
end
$$;

/** Makes or changes a scope (p_id null: a new one). Only schools and clubs. */
create function public.save_report_scope(p_id uuid, p_name text, p_orgs uuid[]) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_reports(); v_id uuid;
begin
  if exists (select 1 from unnest(p_orgs) as x(id) where not exists (
      select 1 from public.organisations o where o.id = x.id and o.kind::text in ('school', 'club'))) then
    raise exception 'a scope holds only schools and clubs' using errcode = '22023';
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

create function public.saved_report_list()
returns table (id uuid, name text, audience text, spec jsonb, owner_id uuid, updated_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_reports();
  return query select r.id, r.name, r.audience, r.spec, r.owner_id, r.updated_at
    from public.saved_reports r order by r.name;
end
$$;

/** Saves a report (p_id null: a new one, owned by the caller). */
create function public.save_report(p_id uuid, p_name text, p_audience text, p_spec jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_reports(); v_id uuid;
begin
  if p_id is null then
    insert into public.saved_reports (name, audience, spec, owner_id)
    values (btrim(p_name), p_audience, p_spec, v_user) returning id into v_id;
  else
    update public.saved_reports
       set name = btrim(p_name), audience = p_audience, spec = p_spec, updated_at = now()
     where id = p_id returning id into v_id;
  end if;
  if v_id is null then raise exception 'no such report' using errcode = 'P0002'; end if;
  return v_id;
end
$$;

create function public.delete_report(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_reports();
begin
  delete from public.saved_reports where id = p_id
    and (owner_id = v_user or public.has_role('owner'));
  if not found then raise exception 'only its owner or an owner deletes a report' using errcode = '42501'; end if;
end
$$;

/** The team's monthly entry: running cost and safety incidents. Owners only. */
create function public.set_running_cost(p_month date, p_cost numeric, p_incidents int, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner enters running costs' using errcode = '42501';
  end if;
  insert into public.running_costs (month, cost_zar, safety_incidents, note, entered_by)
  values (date_trunc('month', p_month)::date, p_cost, coalesce(p_incidents, 0), nullif(btrim(p_note), ''), auth.uid())
  on conflict (month) do update set cost_zar = excluded.cost_zar,
    safety_incidents = excluded.safety_incidents, note = excluded.note, entered_by = excluded.entered_by;
  insert into public.audit_log (user_id, action, target, after)
  values (auth.uid(), 'reports.running_cost', p_month::text,
          jsonb_build_object('cost_zar', p_cost, 'safety_incidents', p_incidents));
end
$$;

create function public.running_cost_list(p_from date, p_to date)
returns table (month date, cost_zar numeric, safety_incidents int, note text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.require_reports();
  return query select c.month, c.cost_zar, c.safety_incidents, c.note from public.running_costs c
   where c.month between date_trunc('month', p_from)::date and p_to order by c.month;
end
$$;

-- --- Report cells with filters and a scope ------------------------------------------------------

drop function public.stats_cells(text, date, date, text[]);

/**
 * A report's cells: one measure, a period, up to two splits, filters ({"province": "Limpopo",
 * "phase": 1, ...}) and an optional scope. Cells under the minimum group size are hidden (value
 * null), and when only one would be, the next smallest too. Monthly measures need one whole month;
 * snapshots use the last day in the period. Refuses splits that would narrow a small scope to a
 * few people. Logged in the audit log.
 */
create function public.stats_cells(
  p_measure text, p_from date, p_to date, p_splits text[] default '{}',
  p_filters jsonb default '{}', p_scope uuid default null
)
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_allowed text[] := array['item', 'kind', 'language', 'grade', 'province', 'quintile', 'area',
                            'gender', 'age_band', 'user_type'];
  v_split text;
  v_key text;
  v_cols text := '';
  v_cell text := '''{}''::jsonb';
  v_where text := '';
  v_from date := p_from;
  v_to date := p_to;
  v_min int;
  v_orgs uuid[];
begin
  perform public.require_reports();
  select min_group into v_min from public.report_settings;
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
    if v_key = 'phase' then
      -- Lessons are named by phase (p1-…, p2-…; Junior j-…).
      v_where := v_where || format(' and item like %L',
        case when p_filters ->> 'phase' = '0' then 'j-%' else 'p' || (p_filters ->> 'phase') || '-%' end);
    elsif v_key = any (v_allowed) then
      v_where := v_where || format(' and %I::text = %L', v_key, p_filters ->> v_key);
    else
      raise exception 'not a filter: %', v_key using errcode = '22023';
    end if;
  end loop;
  if p_scope is not null then
    select organisation_ids into v_orgs from public.report_scopes where id = p_scope;
    if v_orgs is null then raise exception 'no such scope' using errcode = 'P0002'; end if;
    if cardinality(v_orgs) < 3 and (
         p_splits && array['gender', 'age_band'] or p_filters ?| array['gender', 'age_band']) then
      raise exception 'too narrow: a scope of fewer than 3 schools or clubs can''t be split by gender or age band'
        using errcode = '22023';
    end if;
    v_where := v_where || format(' and organisation_id = any (%L::uuid[])', v_orgs);
  end if;
  if p_measure in ('active_learners', 'adults_active') then
    if p_from <> date_trunc('month', p_from)::date or p_to >= (p_from + interval '1 month')::date then
      raise exception 'people are counted per month: choose one whole month' using errcode = '22023';
    end if;
  elsif p_measure in ('learners_enrolled', 'organisations') then
    select max(s.day) into v_from from public.stats_daily s
     where s.measure = p_measure and s.day between p_from and p_to;
    v_to := v_from;
  end if;

  insert into public.audit_log (user_id, action, target, after)
  values (auth.uid(), 'reports.run', p_measure,
          jsonb_build_object('from', p_from, 'to', p_to, 'splits', to_jsonb(coalesce(p_splits, '{}')),
                             'filters', coalesce(p_filters, '{}'), 'scope', p_scope));

  return query execute format(
    $q$
    with cells as (
      select %s as cell, sum(value)::bigint as value from public.stats_daily
       where measure = $1 and day between $2 and $3 %s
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
  using p_measure, v_from, v_to, v_min;
end
$$;

revoke all on function public.require_reports(), public.report_min_group(),
  public.set_report_min_group(int), public.report_organisations(), public.report_scope_list(),
  public.save_report_scope(uuid, text, uuid[]), public.saved_report_list(),
  public.save_report(uuid, text, text, jsonb), public.delete_report(uuid),
  public.set_running_cost(date, numeric, int, text), public.running_cost_list(date, date),
  public.stats_cells(text, date, date, text[], jsonb, uuid)
from public, anon, authenticated;
grant execute on function public.report_min_group(), public.set_report_min_group(int),
  public.report_organisations(), public.report_scope_list(),
  public.save_report_scope(uuid, text, uuid[]), public.saved_report_list(),
  public.save_report(uuid, text, text, jsonb), public.delete_report(uuid),
  public.set_running_cost(date, numeric, int, text), public.running_cost_list(date, date),
  public.stats_cells(text, date, date, text[], jsonb, uuid)
to authenticated;
