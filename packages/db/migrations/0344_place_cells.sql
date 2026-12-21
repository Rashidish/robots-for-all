-- Impact reporting IR-7b1 (IR-34, IR-35): the report builder reads the place counts (migration
-- 0343). One month at a time (people are counted once a month), split by up to three of country,
-- region, city and user type. Every cell under the minimum group size is merged into "other";
-- when "other" itself would still be under the minimum, the next smallest cells join it until it
-- is not, so no small group can be worked out by subtraction. An "other" that is still too small
-- (everything was small) is shown as hidden. The place counts carry no organisation, so a scope
-- can't be used here.

create function public.place_cells(
  p_month date, p_splits text[] default '{}', p_filters jsonb default '{}'
)
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_allowed text[] := array['country', 'region', 'city', 'user_type'];
  v_split text;
  v_key text;
  v_cols text := '';
  v_cell text := '''{}''::jsonb';
  v_other jsonb := '{}';
  v_where text := '';
  v_min int;
  v_cells jsonb[] := '{}';
  v_values bigint[] := '{}';
  v_n int;
  v_i int;
  v_merged int := 0;
  v_sum bigint := 0;
  r record;
begin
  perform public.require_reports();
  select min_group into v_min from public.report_settings;
  if p_month is null or p_month <> date_trunc('month', p_month)::date then
    raise exception 'people are counted per month: choose one whole month' using errcode = '22023';
  end if;
  if cardinality(coalesce(p_splits, '{}')) > 3 then
    raise exception 'at most three splits at a time' using errcode = '22023';
  end if;
  foreach v_split in array coalesce(p_splits, '{}') loop
    if not v_split = any (v_allowed) then
      raise exception 'not a split: %', v_split using errcode = '22023';
    end if;
    v_cols := v_cols || format(', %I', v_split);
    v_cell := v_cell || format(' || jsonb_build_object(%L, %I)', v_split, v_split);
    v_other := v_other || jsonb_build_object(v_split, 'other');
  end loop;
  if jsonb_typeof(coalesce(p_filters, '{}')) <> 'object' then
    raise exception 'filters must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(coalesce(p_filters, '{}')) loop
    if not v_key = any (v_allowed) then
      raise exception 'not a filter: %', v_key using errcode = '22023';
    end if;
    v_where := v_where || format(' and %I = %L', v_key, p_filters ->> v_key);
  end loop;

  insert into public.audit_log (user_id, action, target, after)
  values (auth.uid(), 'reports.run', 'active_users_place',
          jsonb_build_object('month', p_month, 'splits', to_jsonb(coalesce(p_splits, '{}')),
                             'filters', coalesce(p_filters, '{}')));

  -- Smallest first, so the cells merged into "other" are always the smallest ones.
  for r in execute format(
    $q$
    select %s as cell, sum(value)::bigint as value from public.place_counts
     where measure = 'active_users_place' and month = $1 %s
     group by () %s
     order by 2, 1::text
    $q$, v_cell, v_where, v_cols)
  using p_month loop
    v_cells := v_cells || r.cell;
    v_values := v_values || r.value;
  end loop;
  v_n := cardinality(v_values);
  if v_n = 0 then return; end if;

  -- Merge every small cell, then keep merging while "other" is under the minimum.
  while v_merged < v_n and (v_values[v_merged + 1] < v_min or (v_merged > 0 and v_sum < v_min)) loop
    v_merged := v_merged + 1;
    v_sum := v_sum + v_values[v_merged];
  end loop;

  if v_merged > 0 then
    -- With no splits "other" is the whole total, so a small total is simply hidden.
    cell := v_other;
    value := case when v_sum < v_min then null else v_sum end;
    suppressed := v_sum < v_min;
    return next;
  end if;
  for v_i in v_merged + 1 .. v_n loop
    cell := v_cells[v_i]; value := v_values[v_i]; suppressed := false;
    return next;
  end loop;
end
$$;

revoke all on function public.place_cells(date, text[], jsonb) from public, anon;
grant execute on function public.place_cells(date, text[], jsonb) to authenticated;
