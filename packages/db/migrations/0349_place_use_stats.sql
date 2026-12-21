-- Impact reporting IR-8d2 (IR-35, IR-41): the place, device, use and board counts go into
-- stats_daily every night, so the report builder's measures and the public impact page (through a
-- reviewed snapshot, IR-6) can use them with the same minimum group of 10. Counts only: the
-- tables they come from carry no person (migrations 0343, 0345, 0346).
--   * Every measure is monthly (the month's first day). Kind is the country (two lower-case
--     letters, e.g. za); Province is the region only when it is one of South Africa's nine
--     provinces, so a misspelt or foreign region never shows as a province.
--   * active_users_place: User type learner or adult. devices_active, devices_visited,
--     lesson_opens, tool_uses: User type account or anonymous (whether someone was signed in
--     on the phone). lesson_opens and tool_uses: Item is the lesson or tool (ai_lab as ai-lab).
--   * board_flashes, boards_in_use: Item is the board (microbit-v1, microbit-v2, pico, esp32).
--   * hardware_share: Item board (programs sent to a board) or simulator (runs in the simulator).
-- This month and last month are rebuilt every night (last month's distinct boards close on the
-- first count of the new month); earlier months stay as they were.

create function public.za_province(p_country text, p_region text) returns text
language sql immutable
set search_path = ''
as $$
  select case when p_country = 'ZA' and p_region = any (array[
    'Eastern Cape', 'Free State', 'Gauteng', 'KwaZulu-Natal', 'Limpopo', 'Mpumalanga',
    'North West', 'Northern Cape', 'Western Cape']) then p_region end
$$;

create function public.build_place_use_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_this date := date_trunc('month', current_date)::date;
  v_last date := (date_trunc('month', current_date) - interval '1 month')::date;
  v_total int := 0;
  v_n int;
begin
  delete from public.stats_daily
   where day in (v_last, v_this)
     and measure in ('active_users_place', 'devices_active', 'devices_visited', 'lesson_opens',
                     'tool_uses', 'board_flashes', 'boards_in_use', 'hardware_share');

  insert into public.stats_daily as s (day, measure, kind, province, user_type, value)
  select month, 'active_users_place', lower(country), public.za_province(country, region),
         user_type, sum(value)
    from public.place_counts
   where measure = 'active_users_place' and month in (v_last, v_this)
   group by 1, 2, 3, 4, 5
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  insert into public.stats_daily as s (day, measure, item, kind, province, user_type, value)
  select date_trunc('month', day)::date, measure,
         case when measure like 'devices_%' then null else replace(item, '_', '-') end,
         lower(country), public.za_province(country, region),
         case when signed_in then 'account' else 'anonymous' end, sum(value)
    from public.use_counts
   where measure in ('devices_active', 'devices_visited', 'lesson_opens', 'tool_uses')
     and day >= v_last and day < (v_this + interval '1 month')::date
     and country is not null
   group by 1, 2, 3, 4, 5, 6
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  insert into public.stats_daily as s (day, measure, item, kind, province, user_type, value)
  select date_trunc('month', day)::date, 'hardware_share',
         case item when 'board_flash' then 'board' else 'simulator' end,
         lower(country), public.za_province(country, region),
         case when signed_in then 'account' else 'anonymous' end, sum(value)
    from public.use_counts
   where measure = 'learning_actions' and item in ('board_flash', 'program_run')
     and day >= v_last and day < (v_this + interval '1 month')::date
     and country is not null
   group by 1, 2, 3, 4, 5, 6
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  v_total := v_total + v_n;

  insert into public.stats_daily as s (day, measure, item, kind, province, value)
  select month, measure, controller, lower(country), public.za_province(country, region),
         sum(value)
    from public.board_counts
   where measure in ('board_flashes', 'boards_in_use') and month in (v_last, v_this)
     and country is not null
   group by 1, 2, 3, 4, 5
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_total + v_n;
end
$$;

create or replace function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$
  select public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats() + public.build_submission_stats()
       + public.build_paper_work_stats() + public.build_room_stats()
       + public.build_newsletter_stats() + public.build_library_stats()
       + public.build_formal_stats() + public.build_board_stats()
       + public.build_inventory_stats() + public.build_learn_your_way_stats()
       + public.build_place_use_stats()
$$;

revoke all on function public.za_province(text, text), public.build_place_use_stats(),
  public.build_stats() from public, anon, authenticated;
grant execute on function public.build_place_use_stats(), public.build_stats() to service_role;
