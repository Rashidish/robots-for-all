-- Impact reporting IR-8c (docs/specs/impact-reporting.md §4.6, IR-39 and IR-40; lawyer review
-- §3.12): boards by type and distinct boards per month, as counts only.
--  * Flashes and connections are counted by controller (micro:bit V1 and V2, Pico, ESP32), and a
--    micro:bit flash also by the robot profile whose driver went onto it (ADR-0008).
--  * Distinct boards: on connect the phone reads the board's ID (as Meet your board does),
--    scrambles it with the month's code (board_month_code) and sends only the scrambled value,
--    the board type and, for a flash, the profile. board_seen keeps the scrambled values only
--    until the month ends; the first count of a new month closes the old one: the numbers of
--    distinct values go into board_counts and the scrambled values and the month's code are
--    deleted, so a board can't be followed between months. Nothing is tied to an account, a
--    device or a time.
--  * Expansion boards are estimated from distinct pairs of scrambled micro:bit ID and profile.
--    A pair is "confirmed" when the app found the board's chip on a live connection, otherwise
--    "chosen only". Reports label pairs as estimates (IR-8d).
--  * Signed out, through /db/, with the request's area (migration 0343); behind the same two
--    switches as the other use counts (migration 0345): the use_counts legal switch and the
--    lessons module's use_counts sub-switch.

create table public.board_counts (
  id bigint generated always as identity primary key,
  -- The month's first day.
  month date not null check (month = date_trunc('month', month)::date),
  measure text not null check (measure in ('board_flashes', 'board_connects', 'boards_in_use',
                                           'expansion_flashes', 'expansion_boards')),
  controller text check (controller is null
                         or controller in ('microbit-v1', 'microbit-v2', 'pico', 'esp32')),
  profile text check (profile is null or profile ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  confirmed boolean,
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  region text check (region is null or char_length(region) between 1 and 60),
  city text check (city is null or char_length(city) between 1 and 60),
  value bigint not null check (value >= 0),
  constraint board_counts_cell unique nulls not distinct
    (month, measure, controller, profile, confirmed, country, region, city),
  check ((measure like 'expansion_%') = (profile is not null)),
  check ((measure like 'expansion_%') = (confirmed is not null)),
  check ((measure like 'expansion_%') = (controller is null))
);
create index board_counts_month on public.board_counts (month);
alter table public.board_counts enable row level security;
revoke all on public.board_counts from public, anon, authenticated;

-- The month's code: random, made on the first count of the month, deleted when the month closes.
create table public.board_month_codes (
  month date primary key check (month = date_trunc('month', month)::date),
  code text not null check (code ~ '^[0-9a-f]{32}$')
);
alter table public.board_month_codes enable row level security;
revoke all on public.board_month_codes from public, anon, authenticated;

-- This month's scrambled values, only to count how many differ; deleted when the month closes.
create table public.board_seen (
  month date not null check (month = date_trunc('month', month)::date),
  controller text check (controller is null
                         or controller in ('microbit-v1', 'microbit-v2', 'pico', 'esp32')),
  -- Null for a board; the profile for an expansion board pair.
  profile text check (profile is null or profile ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  confirmed boolean not null default false,
  scrambled text not null check (scrambled ~ '^[0-9a-f]{32}$'),
  country text,
  region text,
  city text,
  constraint board_seen_once unique nulls not distinct
    (month, controller, profile, scrambled, country, region, city)
);
alter table public.board_seen enable row level security;
revoke all on public.board_seen from public, anon, authenticated;

/**
 * Closes every month before this one: counts the distinct boards and expansion board pairs into
 * board_counts, then deletes the month's scrambled values and its code. Returns how many months
 * it closed. Runs at the start of count_boards and board_month_code, so no job is needed.
 */
create function public.close_board_months() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_this date := date_trunc('month', current_date)::date;
  v_months int;
begin
  select count(distinct m) into v_months from (
    select month as m from public.board_seen where month < v_this
    union select month from public.board_month_codes where month < v_this
  ) old;
  if v_months = 0 then return 0; end if;
  insert into public.board_counts as c (month, measure, controller, profile, confirmed,
                                       country, region, city, value)
  select month, 'boards_in_use', controller, null, null, country, region, city,
         count(distinct scrambled)
    from public.board_seen
   where month < v_this and profile is null
   group by month, controller, country, region, city
  on conflict on constraint board_counts_cell do update set value = c.value + excluded.value;
  -- A pair seen once with its chip found counts as confirmed.
  insert into public.board_counts as c (month, measure, controller, profile, confirmed,
                                       country, region, city, value)
  select month, 'expansion_boards', null, profile, confirmed, country, region, city, count(*)
    from (select month, profile, scrambled, country, region, city, bool_or(confirmed) as confirmed
            from public.board_seen
           where month < v_this and profile is not null
           group by month, profile, scrambled, country, region, city) pairs
   group by month, profile, confirmed, country, region, city
  on conflict on constraint board_counts_cell do update set value = c.value + excluded.value;
  delete from public.board_seen where month < v_this;
  delete from public.board_month_codes where month < v_this;
  return v_months;
end
$$;

/** This month's code for scrambling board IDs on the phone; null while either switch is off. */
create function public.board_month_code() returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_this date := date_trunc('month', current_date)::date;
  v_code text;
begin
  if not (public.legal_switch_on('use_counts') and public.module_sub_on('lessons.use_counts')) then
    return null;
  end if;
  perform public.close_board_months();
  insert into public.board_month_codes (month, code)
  values (v_this, replace(gen_random_uuid()::text, '-', ''))
  on conflict (month) do nothing;
  select code into v_code from public.board_month_codes where month = v_this;
  return v_code;
end
$$;

/**
 * Adds board events (at most 20 a call). Each event: {kind: 'flash' | 'connect', controller,
 * profile?, confirmed?, scrambled?}. A flash with a profile also counts the expansion board's
 * flash; a scrambled value (32 hex characters, made with this month's code) joins this month's
 * distinct count, with the profile as a pair when there is one. A bad event is skipped. Shares
 * the counters' per-minute limit. Returns how many counted (0 while either switch is off).
 */
create function public.count_boards(p_events jsonb)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_event jsonb;
  v_this date := date_trunc('month', current_date)::date;
  v_area jsonb := public.request_area();
  v_country text;
  v_region text;
  v_city text;
  v_kind text;
  v_controller text;
  v_profile text;
  v_confirmed boolean;
  v_scrambled text;
  v_kept int := 0;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'send at most 20 board events at a time' using errcode = '22023';
  end if;
  if not (public.legal_switch_on('use_counts') and public.module_sub_on('lessons.use_counts')) then
    return 0;
  end if;
  if not public.counter_room() then return 0; end if;
  perform public.close_board_months();
  if v_area is not null and jsonb_typeof(v_area) = 'object' then
    v_country := upper(coalesce(public.place_name(v_area -> 'country'), ''));
    if v_country ~ '^[A-Z]{2}$' and v_country not in ('XX', 'T1') then
      v_region := public.place_name(v_area -> 'region');
      v_city := public.place_name(v_area -> 'city');
    else
      v_country := null;
    end if;
  end if;
  for v_event in select * from jsonb_array_elements(p_events) loop
    begin
      v_kind := v_event ->> 'kind';
      v_controller := v_event ->> 'controller';
      v_profile := v_event ->> 'profile';
      v_confirmed := coalesce(v_event ->> 'confirmed', '') = 'true';
      v_scrambled := v_event ->> 'scrambled';
      if v_kind not in ('flash', 'connect')
         or v_controller is null
         or v_controller not in ('microbit-v1', 'microbit-v2', 'pico', 'esp32') then
        continue;
      end if;
      -- Only a micro:bit takes a robot profile's driver (ADR-0008).
      if v_kind <> 'flash' or v_controller not like 'microbit-%'
         or coalesce(v_profile, '') !~ '^[a-z0-9][a-z0-9-]{0,59}$' then
        v_profile := null;
      end if;
      if v_scrambled is not null and v_scrambled !~ '^[0-9a-f]{32}$' then v_scrambled := null; end if;
      insert into public.board_counts as c (month, measure, controller, profile, confirmed,
                                           country, region, city, value)
      values (v_this, case v_kind when 'flash' then 'board_flashes' else 'board_connects' end,
              v_controller, null, null, v_country, v_region, v_city, 1)
      on conflict on constraint board_counts_cell do update set value = c.value + 1;
      if v_profile is not null then
        insert into public.board_counts as c (month, measure, controller, profile, confirmed,
                                             country, region, city, value)
        values (v_this, 'expansion_flashes', null, v_profile, v_confirmed,
                v_country, v_region, v_city, 1)
        on conflict on constraint board_counts_cell do update set value = c.value + 1;
      end if;
      if v_scrambled is not null then
        insert into public.board_seen (month, controller, profile, confirmed, scrambled,
                                       country, region, city)
        values (v_this, v_controller, null, false, v_scrambled, v_country, v_region, v_city)
        on conflict on constraint board_seen_once do nothing;
        if v_profile is not null then
          insert into public.board_seen as s (month, controller, profile, confirmed, scrambled,
                                              country, region, city)
          values (v_this, null, v_profile, v_confirmed, v_scrambled, v_country, v_region, v_city)
          on conflict on constraint board_seen_once
            do update set confirmed = s.confirmed or excluded.confirmed;
        end if;
      end if;
      v_kept := v_kept + 1;
    exception when others then
      -- A bad event is skipped; the rest still count.
      null;
    end;
  end loop;
  return v_kept;
end
$$;

revoke all on function public.close_board_months(), public.board_month_code(),
  public.count_boards(jsonb) from public, anon, authenticated;
grant execute on function public.board_month_code(), public.count_boards(jsonb)
  to anon, authenticated;
