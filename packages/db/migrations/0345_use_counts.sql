-- Impact reporting IR-8a (docs/specs/impact-reporting.md §4.6, IR-36 to IR-38; lawyer review
-- §3.12): devices, lesson and tool use, and learning actions, as counts only.
--  * The phone keeps a small note in its own storage ("counted in <month>", the lessons and tools
--    counted today) and queues one event the first time each thing happens; the queue is sent
--    signed out through /db/ like the print counter (migration 0038): no account, no session, no
--    cookie, no device id. The only hint is whether someone was signed in on the phone.
--  * Devices (visited, active, registered) count once per device per month and are reported as
--    devices, never added to people. Lesson opens and tool uses count once per device per item
--    per day; learning actions add up.
--  * The area (country, region, city) comes from the x-rfa-area header the /db/ proxy sets from
--    the request (migration 0343); it is read, added to the count and dropped.
--  * Counts go straight into use_counts (one row per day, measure, item, signed in or not and
--    area). Nothing in it is about a person. Reports read it with the minimum group of 10 (IR-8b).
--  * Behind the legal switch use_counts (off until the lawyer signs off §3.12) and the lessons
--    module's sub-switch use_counts (site switch use_counts; off, the phone sends nothing). Both
--    must be on for anything to count.

insert into public.legal_switches (key, about, review_ref) values
  ('use_counts',
   'Devices, lesson and tool use and learning actions counted from signed-out phones, with the request''s area (read and dropped, counts only; impact reporting IR-36 to IR-38).',
   '§3.12 Devices and use');

insert into public.module_subs (id, module, feature) values
  ('lessons.use_counts', 'lessons', 'use_counts');
insert into public.module_sub_values (sub, level, is_on, reason)
values ('lessons.use_counts', 'platform', false,
        'Starts off until the lawyer signs off devices and use counts (impact reporting IR-8a).');

create table public.use_counts (
  id bigint generated always as identity primary key,
  -- The day; for the device measures, the month's first day.
  day date not null,
  measure text not null check (measure in ('devices_visited', 'devices_active', 'devices_registered',
                                           'lesson_opens', 'tool_uses', 'learning_actions')),
  -- The lesson, tool or action; null for the device measures.
  item text check (item is null or item ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
  signed_in boolean not null,
  country text check (country is null or country ~ '^[A-Z]{2}$'),
  region text check (region is null or char_length(region) between 1 and 60),
  city text check (city is null or char_length(city) between 1 and 60),
  value bigint not null check (value >= 0),
  constraint use_counts_cell unique nulls not distinct
    (day, measure, item, signed_in, country, region, city),
  check ((measure like 'devices_%') = (item is null)),
  check (measure not like 'devices_%' or day = date_trunc('month', day)::date)
);
create index use_counts_day on public.use_counts (day);
alter table public.use_counts enable row level security;
revoke all on public.use_counts from public, anon, authenticated;

/** The tools counted by tool_uses (IR-37). */
create function public.use_tools() returns text[]
language sql immutable
set search_path = ''
as $$
  select array['code', 'simulator', 'lab', 'ai_lab', 'junior', 'machines', 'electronics', 'cyber']
$$;

/** The learning actions (IR-38). */
create function public.use_actions() returns text[]
language sql immutable
set search_path = ''
as $$
  select array['program_run', 'board_flash', 'board_connect', 'sensor_reading',
               'mission_finished', 'circuit_works', 'model_trained']
$$;

/**
 * Adds use events (at most 20 a call, so an offline queue goes in a few calls). Each event:
 * {measure, item?, day?}; a queued event keeps its day ('YYYY-MM-DD', up to 2 days back).
 * Unknown fields are ignored; a bad event is skipped, not an error. Shares the counters'
 * per-minute limit. Returns how many counted (0 while either switch is off).
 */
create function public.count_use(p_events jsonb, p_signed_in boolean default false)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_event jsonb;
  v_area jsonb := public.request_area();
  v_country text;
  v_region text;
  v_city text;
  v_measure text;
  v_item text;
  v_day date;
  v_kept int := 0;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'send at most 20 use events at a time' using errcode = '22023';
  end if;
  if not (public.legal_switch_on('use_counts') and public.module_sub_on('lessons.use_counts')) then
    return 0;
  end if;
  if not public.counter_room() then return 0; end if;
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
      v_measure := v_event ->> 'measure';
      v_item := v_event ->> 'item';
      if coalesce(v_event ->> 'day', '') ~ '^\d{4}-\d{2}-\d{2}$' then
        v_day := (v_event ->> 'day')::date;
        if v_day > current_date or v_day < current_date - 2 then v_day := current_date; end if;
      else
        v_day := current_date;
      end if;
      if v_measure in ('devices_visited', 'devices_active', 'devices_registered') then
        v_item := null;
        v_day := date_trunc('month', v_day)::date;
      elsif v_measure = 'lesson_opens' then
        if v_item is null or v_item !~ '^[a-z0-9][a-z0-9-]{0,59}$' then continue; end if;
      elsif v_measure = 'tool_uses' then
        if v_item is null or not v_item = any (public.use_tools()) then continue; end if;
      elsif v_measure = 'learning_actions' then
        if v_item is null or not v_item = any (public.use_actions()) then continue; end if;
      else
        continue;
      end if;
      insert into public.use_counts as c (day, measure, item, signed_in, country, region, city, value)
      values (v_day, v_measure, v_item, coalesce(p_signed_in, false), v_country, v_region, v_city, 1)
      on conflict on constraint use_counts_cell do update set value = c.value + 1;
      v_kept := v_kept + 1;
    exception when others then
      -- A bad event is skipped; the rest still count.
      null;
    end;
  end loop;
  return v_kept;
end
$$;

revoke all on function public.count_use(jsonb, boolean), public.use_tools(), public.use_actions()
  from public, anon, authenticated;
grant execute on function public.count_use(jsonb, boolean) to anon, authenticated;
