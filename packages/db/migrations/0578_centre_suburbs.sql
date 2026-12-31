-- Impact reporting IR-7b2b2b1 (IR-33, IR-35): foundation centres' suburbs.
--  * A foundation centre keeps a city and suburb like a school or club (never a street or a
--    number), set by the foundation's admin in the Foundation console (or a coach verifier or
--    support), audited.
--  * When count_place counts a person for the month (migration 0348), a learner in a centre's
--    class, or an adult on that class's staff, is also counted once at the centre's suburb:
--      - in the platform's site measure, active_users_site_suburb (IR-33: school, centre or club);
--      - in the foundation's own measure, active_users_centre_suburb, which also keeps the
--        foundation's id, so the foundation's report reads only its own centres.
--    A person in two classes at the same suburb of one foundation is counted there once. Still
--    count-only: no person, class or centre is kept with a count.
--  * foundation_place_cells: the foundation's admin reads its centres' suburbs for one month, with
--    the same minimum group and merging into "other" as place_cells.

alter table public.foundation_centres
  add column city text check (city is null or char_length(btrim(city)) between 1 and 60),
  add column suburb text check (suburb is null or char_length(btrim(suburb)) between 1 and 60);

alter table public.place_counts
  add column organisation_id uuid references public.organisations (id) on delete cascade;
alter table public.place_counts drop constraint place_counts_measure_check;
alter table public.place_counts add constraint place_counts_measure_check
  check (measure in ('active_users_place', 'active_users_site_suburb', 'active_users_centre_suburb'));
alter table public.place_counts drop constraint place_counts_suburb_only_for_sites;
alter table public.place_counts add constraint place_counts_suburb_only_for_sites
  check ((measure in ('active_users_site_suburb', 'active_users_centre_suburb')) = (suburb is not null));
alter table public.place_counts add constraint place_counts_organisation_only_for_centres
  check ((measure = 'active_users_centre_suburb') = (organisation_id is not null));
alter table public.place_counts drop constraint place_counts_cell;
alter table public.place_counts add constraint place_counts_cell unique nulls not distinct
  (month, measure, user_type, country, region, city, suburb, organisation_id);

/** Sets a foundation centre's city and suburb (no street, no number). */
create function public.set_foundation_centre_place(p_org uuid, p_centre uuid, p_city text,
  p_suburb text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_city text := nullif(btrim(coalesce(p_city, '')), '');
  v_suburb text := nullif(btrim(coalesce(p_suburb, '')), '');
begin
  if not (public.has_role('coach_verifier') or public.has_role('support')) then
    perform public.foundation_admin_check(p_org);
  end if;
  if v_suburb is not null and v_city is null then
    raise exception 'a suburb needs its city' using errcode = '22023';
  end if;
  if coalesce(v_suburb, '') ~ '\d' or coalesce(v_city, '') ~ '\d' then
    raise exception 'a city or suburb, never a street address' using errcode = '22023';
  end if;
  update public.foundation_centres set city = v_city, suburb = v_suburb
   where id = p_centre and organisation_id = p_org;
  if not found then
    raise exception 'no such centre in this foundation' using errcode = 'P0002';
  end if;
  perform public.write_audit('foundation.centre_place_set', 'foundation:' || p_org, null,
    jsonb_build_object('centre', p_centre, 'city', v_city, 'suburb', v_suburb), null);
end
$$;

revoke all on function public.set_foundation_centre_place(uuid, uuid, text, text) from public, anon;
grant execute on function public.set_foundation_centre_place(uuid, uuid, text, text) to authenticated;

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
  -- IR-7b2b2b: once at each suburb of the person's foundation centres (a learner in a centre's
  -- class, an adult on its staff), on the platform's site map and on the foundation's own.
  with centre_cells as (
    select distinct ce.organisation_id, coalesce(ce.province, o.province) as region,
           ce.city, ce.suburb
      from public.foundation_centres ce
      join public.organisations o on o.id = ce.organisation_id
     where ce.suburb is not null and ce.city is not null
       and ce.id in (
         select k.centre_id from public.class_staff cs
           join public.classes k on k.id = cs.class_id
          where p_user_type = 'adult' and cs.user_id = p_adult and k.centre_id is not null
         union
         select k.centre_id from public.class_learners cl
           join public.classes k on k.id = cl.class_id
          where p_user_type = 'learner' and cl.learner_id = p_learner and k.centre_id is not null)
  ), cells as (
    select 'active_users_site_suburb' as measure, region, city, suburb, null::uuid as org
      from (select distinct region, city, suburb from centre_cells) d
    union all
    select 'active_users_centre_suburb', region, city, suburb, organisation_id from centre_cells
  )
  insert into public.place_counts as c
    (month, measure, user_type, country, region, city, suburb, organisation_id, value)
  select v_month, x.measure, p_user_type, 'ZA', x.region, x.city, x.suburb, x.org, 1 from cells x
  on conflict on constraint place_counts_cell do update set value = c.value + 1;
  return true;
end
$$;
revoke all on function public.count_place(text, uuid, uuid, jsonb) from public, anon, authenticated;

/**
 * The foundation's own centres' suburbs for one month (IR-35): one cell per province, city and
 * suburb with its active users; cells under the minimum group merge into "other" (and the next
 * smallest joins until "other" reaches it), as place_cells does.
 */
create function public.foundation_place_cells(p_org uuid, p_month date)
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Africa/Johannesburg')::date;
  v_min int;
  v_cells jsonb[] := '{}';
  v_values bigint[] := '{}';
  v_n int;
  v_i int;
  v_merged int := 0;
  v_sum bigint := 0;
  r record;
begin
  if not public.has_role('owner') then
    perform public.foundation_admin_check(p_org);
  end if;
  if not public.is_foundation_org(p_org) then
    raise exception 'not a foundation' using errcode = '22023';
  end if;
  if not public.has_role('owner') and not public.module_on('impact_reports', p_org) then
    raise exception 'Impact reports are not switched on for this foundation' using errcode = '22023';
  end if;
  if p_month is null or p_month <> date_trunc('month', p_month)::date then
    raise exception 'people are counted per month: choose one whole month' using errcode = '22023';
  end if;
  if not public.has_role('owner') then
    if coalesce((select rr.runs from public.report_runs rr
                  where rr.organisation_id = p_org and rr.day = v_day), 0)
       >= public.module_limit_value('impact_reports.runs_per_organisation_day', p_org) then
      raise exception 'This foundation has run its reports for today; try again tomorrow'
        using errcode = '22023';
    end if;
    insert into public.report_runs as rr (organisation_id, day, runs) values (p_org, v_day, 1)
    on conflict (organisation_id, day) do update set runs = rr.runs + 1;
  end if;
  select min_group into v_min from public.report_settings;
  v_min := greatest(coalesce(v_min, 10), 10);
  perform public.write_audit('foundation.place_report', 'foundation:' || p_org, null,
    jsonb_build_object('month', p_month), null);

  -- Smallest first, so the cells merged into "other" are always the smallest ones.
  for r in
    select jsonb_build_object('region', pc.region, 'city', pc.city, 'suburb', pc.suburb) as cell,
           sum(pc.value)::bigint as value
      from public.place_counts pc
     where pc.measure = 'active_users_centre_suburb' and pc.organisation_id = p_org
       and pc.month = p_month
     group by pc.region, pc.city, pc.suburb
     order by 2, 1::text
  loop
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
    cell := jsonb_build_object('region', 'other', 'city', 'other', 'suburb', 'other');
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

revoke all on function public.foundation_place_cells(uuid, date) from public, anon;
grant execute on function public.foundation_place_cells(uuid, date) to authenticated;
