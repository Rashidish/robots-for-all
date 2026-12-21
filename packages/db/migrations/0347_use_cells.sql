-- Impact reporting IR-8d1 (IR-41): the report builder reads the device and use counts (migration
-- 0345) and the board counts (migration 0346). One month at a time, one measure at a time, split
-- by up to three of the measure's own columns. Devices are a measure of their own and are never
-- added to people. Every cell under the minimum group size is merged into "other" exactly as for
-- the place counts (migration 0344), so no small group can be worked out by subtraction.
--  * hardware_share: lesson uses with a real board (programs sent to a board) against the
--    simulator (runs tapped in the simulator), from the learning actions, split by `source`.
--  * Distinct boards (boards_in_use, expansion_boards) appear once the month has closed; expansion
--    boards are estimates (pairs of scrambled micro:bit ID and driver), labelled so in the page.

create function public.use_measures() returns text[]
language sql immutable
set search_path = ''
as $$
  select array['devices_visited', 'devices_active', 'devices_registered', 'lesson_opens',
               'tool_uses', 'learning_actions', 'board_flashes', 'board_connects',
               'boards_in_use', 'expansion_flashes', 'expansion_boards', 'hardware_share']
$$;

create function public.use_cells(
  p_measure text, p_month date, p_splits text[] default '{}', p_filters jsonb default '{}'
)
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_allowed text[];
  v_source text;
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
    raise exception 'choose one whole month' using errcode = '22023';
  end if;
  if p_measure is null or not p_measure = any (public.use_measures()) then
    raise exception 'not a measure: %', p_measure using errcode = '22023';
  end if;
  if p_measure like 'devices_%' then
    v_allowed := array['signed_in', 'country', 'region', 'city'];
    v_source := format(
      'select signed_in, country, region, city, value from public.use_counts
        where measure = %L and day = $1', p_measure);
  elsif p_measure in ('lesson_opens', 'tool_uses', 'learning_actions') then
    v_allowed := array['item', 'signed_in', 'country', 'region', 'city'];
    v_source := format(
      'select item, signed_in, country, region, city, value from public.use_counts
        where measure = %L and day >= $1 and day < ($1 + interval ''1 month'')::date', p_measure);
  elsif p_measure = 'hardware_share' then
    v_allowed := array['source', 'signed_in', 'country', 'region', 'city'];
    v_source :=
      'select case item when ''board_flash'' then ''board'' else ''simulator'' end as source,
              signed_in, country, region, city, value from public.use_counts
        where measure = ''learning_actions'' and item in (''board_flash'', ''program_run'')
          and day >= $1 and day < ($1 + interval ''1 month'')::date';
  elsif p_measure in ('expansion_flashes', 'expansion_boards') then
    v_allowed := array['profile', 'confirmed', 'country', 'region', 'city'];
    v_source := format(
      'select profile, confirmed, country, region, city, value from public.board_counts
        where measure = %L and month = $1', p_measure);
  else
    v_allowed := array['controller', 'country', 'region', 'city'];
    v_source := format(
      'select controller, country, region, city, value from public.board_counts
        where measure = %L and month = $1', p_measure);
  end if;
  if cardinality(coalesce(p_splits, '{}')) > 3 then
    raise exception 'at most three splits at a time' using errcode = '22023';
  end if;
  foreach v_split in array coalesce(p_splits, '{}') loop
    if not v_split = any (v_allowed) then
      raise exception 'not a split for %: %', p_measure, v_split using errcode = '22023';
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
      raise exception 'not a filter for %: %', p_measure, v_key using errcode = '22023';
    end if;
    v_where := v_where || format(' and %I::text = %L', v_key, p_filters ->> v_key);
  end loop;

  insert into public.audit_log (user_id, action, target, after)
  values (auth.uid(), 'reports.run', 'use_' || p_measure,
          jsonb_build_object('month', p_month, 'splits', to_jsonb(coalesce(p_splits, '{}')),
                             'filters', coalesce(p_filters, '{}')));

  -- Smallest first, so the cells merged into "other" are always the smallest ones.
  for r in execute format(
    $q$
    select %s as cell, sum(value)::bigint as value from (%s) s
     where true %s
     group by () %s
     order by 2, 1::text
    $q$, v_cell, v_source, v_where, v_cols)
  using p_month loop
    v_cells := v_cells || r.cell;
    v_values := v_values || r.value;
  end loop;
  v_n := cardinality(v_values);
  if v_n = 0 then return; end if;

  while v_merged < v_n and (v_values[v_merged + 1] < v_min or (v_merged > 0 and v_sum < v_min)) loop
    v_merged := v_merged + 1;
    v_sum := v_sum + v_values[v_merged];
  end loop;

  if v_merged > 0 then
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

revoke all on function public.use_cells(text, date, text[], jsonb), public.use_measures()
  from public, anon;
grant execute on function public.use_cells(text, date, text[], jsonb) to authenticated;
