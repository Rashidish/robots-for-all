-- Impact reporting IR-7a (docs/specs/impact-reporting.md §4.5, IR-30 to IR-32; lawyer review
-- §3.12): active signed-in users counted by place, counts only.
--  * The area (country, region, city) is what Cloudflare derives from the request's IP. Adults: the
--    /db/ proxy sets it as the x-rfa-area header (never from the browser: only listed headers pass)
--    and touch_adult reads it. Learners: the sign-in service passes it after a successful sign-in.
--  * Nothing about the area is kept against the person: only the month they were last counted in
--    (place_counted_month), so they count once a month; the first area seen that month counts.
--  * Counts go straight into place_counts (one row per month, measure, user type and area). No IP,
--    no time and no account id is stored there. Reports read it in IR-7b, minimum group 10.
--  * Behind the legal switch place_counts (off until the lawyer signs off §3.12): while it is off
--    nothing is counted and no flag is set.

insert into public.legal_switches (key, about, review_ref) values
  ('place_counts',
   'Active users counted by country, region and city from the request''s area (read and dropped, counts only; impact reporting IR-30 to IR-35).',
   '§3.12 Where active users are');

alter table public.adults add column place_counted_month date;
alter table public.learners add column place_counted_month date;

create table public.place_counts (
  id bigint generated always as identity primary key,
  -- The month's first day.
  month date not null check (month = date_trunc('month', month)::date),
  measure text not null check (measure in ('active_users_place')),
  user_type text not null check (user_type in ('learner', 'adult')),
  country text not null check (country ~ '^[A-Z]{2}$'),
  region text check (region is null or char_length(region) between 1 and 60),
  city text check (city is null or char_length(city) between 1 and 60),
  value bigint not null check (value >= 0),
  constraint place_counts_cell unique nulls not distinct (month, measure, user_type, country, region, city)
);
alter table public.place_counts enable row level security;
revoke all on public.place_counts from public, anon, authenticated;

/**
 * A place name as it may be counted: trimmed, at most 60 characters, no control characters; null
 * when empty or not text.
 */
create function public.place_name(p jsonb) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when jsonb_typeof(p) <> 'string' then null
    when btrim(p #>> '{}') = '' or (p #>> '{}') ~ '[[:cntrl:]]' then null
    else left(btrim(p #>> '{}'), 60)
  end
$$;
revoke all on function public.place_name(jsonb) from public, anon, authenticated;

/**
 * Adds one to the area's count for this month, once per person per month (IR-30 to IR-32).
 * p_area: {"country": "ZA", "region": "Gauteng", "city": "Johannesburg"}; ignored unless the
 * country is two capital letters. Internal: called by touch_adult and count_learner_place.
 */
create function public.count_place(p_user_type text, p_adult uuid, p_learner uuid, p_area jsonb)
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
  return true;
end
$$;
revoke all on function public.count_place(text, uuid, uuid, jsonb) from public, anon, authenticated;

/** The x-rfa-area header the /db/ proxy sets, as JSON; null when absent or not JSON. */
create function public.request_area() returns jsonb
language plpgsql stable
set search_path = ''
as $$
declare v text;
begin
  v := nullif(current_setting('request.headers', true), '')::json ->> 'x-rfa-area';
  if v is null or char_length(v) > 300 then return null; end if;
  return v::jsonb;
exception when others then
  return null;
end
$$;
revoke all on function public.request_area() from public, anon, authenticated;

/** Signing in also counts the adult once this month by the request's area (IR-31). */
create or replace function public.touch_adult(p_display_name text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v uuid := public.require_adult();
begin
  insert into public.adults (user_id, display_name)
  values (v, coalesce(nullif(btrim(p_display_name), ''), 'Robots For All member'))
  on conflict (user_id) do update
    set last_seen_at = now(), dormancy_notices = 0, deletion_due_at = null,
        display_name = coalesce(nullif(btrim(p_display_name), ''), public.adults.display_name);
  perform public.count_place('adult', v, null, public.request_area());
end
$$;

/** The sign-in service, after a learner signs in: counts them once this month (IR-31). */
create function public.count_learner_place(p_learner uuid, p_area jsonb) returns boolean
language sql security definer
set search_path = ''
as $$
  select public.count_place('learner', null, p_learner, p_area)
$$;
revoke all on function public.count_learner_place(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.count_learner_place(uuid, jsonb) to service_role;
