-- Impact reporting IR-7b2a (IR-33 to IR-35): suburb from the site, never from the IP.
--  * A school or club keeps the city and suburb of its registered address (never the street),
--    set by a coach verifier or support in the back office, or by the organisation's admin.
--  * When a learner or adult who belongs to such a site is counted active for the month
--    (count_place, migration 0343), they are also counted once at each of their sites' suburbs:
--    measure active_users_site_suburb, with the site's province, city and suburb. Home learners
--    and adults without a site stop at city. Nothing about the person or the site is kept with the
--    count.
--  * place_cells takes the measure, and the suburb split for the site measure, with the same
--    minimum group and merging into "other".

alter table public.organisations
  add column city text check (city is null or char_length(btrim(city)) between 1 and 60),
  add column suburb text check (suburb is null or char_length(btrim(suburb)) between 1 and 60);

alter table public.place_counts add column suburb text
  check (suburb is null or char_length(suburb) between 1 and 60);
alter table public.place_counts drop constraint place_counts_measure_check;
alter table public.place_counts add constraint place_counts_measure_check
  check (measure in ('active_users_place', 'active_users_site_suburb'));
alter table public.place_counts drop constraint place_counts_cell;
alter table public.place_counts add constraint place_counts_cell unique nulls not distinct
  (month, measure, user_type, country, region, city, suburb);
alter table public.place_counts add constraint place_counts_suburb_only_for_sites
  check ((measure = 'active_users_site_suburb') = (suburb is not null));

/** Sets a site's city and suburb (no street, no number). */
create function public.set_organisation_place(p_org uuid, p_city text, p_suburb text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_city text := nullif(btrim(coalesce(p_city, '')), '');
  v_suburb text := nullif(btrim(coalesce(p_suburb, '')), '');
begin
  select kind::text into v_kind from public.organisations where id = p_org;
  if not found then raise exception 'no such organisation' using errcode = 'P0002'; end if;
  if not (public.has_role('coach_verifier') or public.has_role('support')
          or exists (select 1 from public.organisation_staff s
                      where s.organisation_id = p_org and s.user_id = auth.uid()
                        and s.role = 'admin')) then
    raise exception 'only the organisation''s admin, a coach verifier or support can set its place'
      using errcode = '42501';
  end if;
  if v_kind not in ('school', 'club') then
    raise exception 'only a school or club has a site suburb' using errcode = '22023';
  end if;
  if v_suburb is not null and v_city is null then
    raise exception 'a suburb needs its city' using errcode = '22023';
  end if;
  if coalesce(v_suburb, '') ~ '\d' or coalesce(v_city, '') ~ '\d' then
    raise exception 'a city or suburb, never a street address' using errcode = '22023';
  end if;
  update public.organisations set city = v_city, suburb = v_suburb where id = p_org;
  perform public.write_audit('organisation.place_set', 'organisation:' || p_org, null,
    jsonb_build_object('city', v_city, 'suburb', v_suburb), null);
end
$$;

revoke all on function public.set_organisation_place(uuid, text, text) from public, anon;
grant execute on function public.set_organisation_place(uuid, text, text) to authenticated;

create or replace function public.count_place(p_user_type text, p_adult uuid, p_learner uuid, p_area jsonb)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now())::date;
  v_country text;
  v_hit int;
begin
  if not public.legal_switch_on('place_counts') then return false; end if;
  if p_area is null or jsonb_typeof(p_area) <> 'object' then return false; end if;
  v_country := upper(coalesce(public.place_name(p_area -> 'country'), ''));
  if v_country !~ '^[A-Z]{2}$' or v_country = 'XX' or v_country = 'T1' then return false; end if;
  if p_user_type = 'adult' then
    update public.adults set place_counted_month = v_month
     where user_id = p_adult and place_counted_month is distinct from v_month;
  elsif p_user_type = 'learner' then
    update public.learners set place_counted_month = v_month
     where id = p_learner and place_counted_month is distinct from v_month;
  else
    return false;
  end if;
  get diagnostics v_hit = row_count;
  if v_hit = 0 then return false; end if;
  insert into public.place_counts as c (month, measure, user_type, country, region, city, value)
  values (v_month, 'active_users_place', p_user_type, v_country,
          public.place_name(p_area -> 'region'), public.place_name(p_area -> 'city'), 1)
  on conflict on constraint place_counts_cell do update set value = c.value + 1;
  -- IR-33: once at each of the person's sites that has a suburb (schools and clubs, in South Africa).
  insert into public.place_counts as c (month, measure, user_type, country, region, city, suburb, value)
  select v_month, 'active_users_site_suburb', p_user_type, 'ZA', o.province, o.city, o.suburb, 1
    from public.organisations o
   where o.suburb is not null and o.city is not null and o.kind::text in ('school', 'club')
     and o.id in (
       select s.organisation_id from public.organisation_staff s
        where p_user_type = 'adult' and s.user_id = p_adult
       union
       select k.organisation_id from public.class_learners cl
         join public.classes k on k.id = cl.class_id
        where p_user_type = 'learner' and cl.learner_id = p_learner)
  on conflict on constraint place_counts_cell do update set value = c.value + 1;
  return true;
end
$$;

drop function public.place_cells(date, text[], jsonb);

create function public.place_cells(
  p_month date, p_splits text[] default '{}', p_filters jsonb default '{}',
  p_measure text default 'active_users_place'
)
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_allowed text[];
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
  if p_measure = 'active_users_place' then
    v_allowed := array['country', 'region', 'city', 'user_type'];
  elsif p_measure = 'active_users_site_suburb' then
    v_allowed := array['region', 'city', 'suburb', 'user_type'];
  else
    raise exception 'not a place measure: %', p_measure using errcode = '22023';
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
    if not v_key = any (v_allowed || array['country']) then
      raise exception 'not a filter: %', v_key using errcode = '22023';
    end if;
    v_where := v_where || format(' and %I = %L', v_key, p_filters ->> v_key);
  end loop;

  insert into public.audit_log (user_id, action, target, after)
  values (auth.uid(), 'reports.run', p_measure,
          jsonb_build_object('month', p_month, 'splits', to_jsonb(coalesce(p_splits, '{}')),
                             'filters', coalesce(p_filters, '{}')));

  -- Smallest first, so the cells merged into "other" are always the smallest ones.
  for r in execute format(
    $q$
    select %s as cell, sum(value)::bigint as value from public.place_counts
     where measure = $2 and month = $1 %s
     group by () %s
     order by 2, 1::text
    $q$, v_cell, v_where, v_cols)
  using p_month, p_measure loop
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

revoke all on function public.place_cells(date, text[], jsonb, text) from public, anon;
grant execute on function public.place_cells(date, text[], jsonb, text) to authenticated;
