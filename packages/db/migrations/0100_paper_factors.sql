-- Paper estimates, moving online and the school view (paper use spec PU-3; requirements PU-5 to
-- PU-7). The owner sets each environmental factor with its source and date in the back office;
-- an estimate shows only once its factor is set (nothing is assumed). The back office's *Paper and
-- online* summary and the SMT's view of its own school read sheets printed and work done on paper
-- or on screen, by kind. Counts only, never a person.

create table public.paper_factors (
  factor text primary key check (factor in ('sheets_per_tree', 'litres_per_sheet',
    'co2_grams_per_sheet', 'double_sided_share')),
  value numeric(12, 4) not null check (value > 0),
  source text not null check (length(btrim(source)) between 5 and 300),
  as_of date not null,
  set_by uuid references auth.users (id) on delete set null,
  check (factor <> 'double_sided_share' or value <= 1)
);
alter table public.paper_factors enable row level security;
revoke all on public.paper_factors from public, anon, authenticated;

/** The factors that are set, with their sources: not secret (every estimate names its source). */
create function public.paper_factor_list()
returns table (factor text, value double precision, source text, as_of date)
language sql stable security definer
set search_path = ''
as $$
  select f.factor, f.value::double precision, f.source, f.as_of
    from public.paper_factors f order by f.factor
$$;
revoke all on function public.paper_factor_list() from public, anon;
grant execute on function public.paper_factor_list() to authenticated;

/** Owners set a factor, always with its source and date; logged. */
create function public.set_paper_factor(p_factor text, p_value numeric, p_source text,
  p_as_of date)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets paper factors' using errcode = '42501';
  end if;
  insert into public.paper_factors (factor, value, source, as_of, set_by)
  values (p_factor, p_value, btrim(p_source), p_as_of, auth.uid())
  on conflict (factor) do update set value = excluded.value, source = excluded.source,
    as_of = excluded.as_of, set_by = excluded.set_by;
  perform public.write_audit('reports.paper_factor', p_factor, null,
    jsonb_build_object('value', p_value, 'source', btrim(p_source), 'as_of', p_as_of), null);
end
$$;
revoke all on function public.set_paper_factor(text, numeric, text, date) from public, anon;
grant execute on function public.set_paper_factor(text, numeric, text, date) to authenticated;

/** Owners clear a factor: its estimate stops showing everywhere. */
create function public.clear_paper_factor(p_factor text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets paper factors' using errcode = '42501';
  end if;
  delete from public.paper_factors where factor = p_factor;
  perform public.write_audit('reports.paper_factor_clear', p_factor, null, null, null);
end
$$;
revoke all on function public.clear_paper_factor(text) from public, anon;
grant execute on function public.clear_paper_factor(text) to authenticated;

/**
 * The platform's paper in a period, by kind: sheets printed (from `paper_sheets`) and learner work
 * on paper and on screen (PU-4). Work counts under the minimum group size come back empty (null).
 */
create function public.paper_summary(p_from date, p_to date)
returns table (kind text, sheets bigint, on_paper bigint, on_screen bigint)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_min int;
begin
  perform public.require_reports();
  v_min := (select min_group from public.report_settings);
  return query
    select s.kind,
           sum(s.value) filter (where s.measure = 'paper_sheets')::bigint,
           case when coalesce(sum(s.value) filter (where s.measure = 'work_on_paper'), 0) >= v_min
             then sum(s.value) filter (where s.measure = 'work_on_paper')::bigint end,
           case when coalesce(sum(s.value) filter (where s.measure = 'work_on_screen'), 0) >= v_min
             then sum(s.value) filter (where s.measure = 'work_on_screen')::bigint end
      from public.stats_daily s
     where s.measure in ('paper_sheets', 'work_on_paper', 'work_on_screen')
       and s.day between p_from and p_to and s.kind is not null
     group by s.kind
     order by s.kind;
end
$$;
revoke all on function public.paper_summary(date, date) from public, anon;
grant execute on function public.paper_summary(date, date) to authenticated;

/**
 * *Paper and online* for one school (PU-7): its formal prints and its learners' work on paper and
 * on screen, by kind, from a date. The school's SMT only; its own counts, so no minimum group.
 */
create function public.school_paper(p_org uuid, p_from date)
returns table (kind text, sheets bigint, on_paper bigint, on_screen bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_smt(p_org) then
    raise exception 'only the school''s SMT sees this' using errcode = '42501';
  end if;
  return query
    select s.kind,
           sum(s.value) filter (where s.measure = 'paper_sheets')::bigint,
           sum(s.value) filter (where s.measure = 'work_on_paper')::bigint,
           sum(s.value) filter (where s.measure = 'work_on_screen')::bigint
      from public.stats_daily s
     where s.organisation_id = p_org
       and s.measure in ('paper_sheets', 'work_on_paper', 'work_on_screen')
       and s.day >= p_from and s.kind is not null
     group by s.kind
     order by s.kind;
end
$$;
revoke all on function public.school_paper(uuid, date) from public, anon;
grant execute on function public.school_paper(uuid, date) to authenticated;
