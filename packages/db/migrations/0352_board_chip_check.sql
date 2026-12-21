-- Impact reporting IR-8c2 (IR-40): the chip check on live connections.
-- While a micro:bit sends readings to the AI Lab, the sensor sender lists the I2C addresses it
-- finds once (rfa_ai.py). When they match a robot profile's `detect` addresses, the phone sends
-- the connection with that profile and `confirmed`. Until now only a flash could carry a profile.
-- A confirmed connection joins the month's distinct pairs only (board_seen), so a pair seen
-- with its chip found counts as confirmed (migration 0346). It is not an expansion flash, and
-- not a second connection: the connection itself was counted when it was made.
-- A connection without `confirmed` still never carries a profile.

/**
 * Adds board events (at most 20 a call). Each event: {kind: 'flash' | 'connect', controller,
 * profile?, confirmed?, scrambled?}. A flash with a profile also counts the expansion board's
 * flash; a connection whose chip was found (confirmed) carries its profile too (IR-8c2). A
 * scrambled value (32 hex characters, made with this month's code) joins this month's
 * distinct count, with the profile as a pair when there is one. A bad event is skipped. Shares
 * the counters' per-minute limit. Returns how many counted (0 while either switch is off).
 */
create or replace function public.count_boards(p_events jsonb)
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
      -- Only a micro:bit takes a robot profile's driver (ADR-0008): flashed onto it, or its
      -- chip found on a live connection (IR-8c2).
      if v_controller not like 'microbit-%'
         or (v_kind = 'connect' and not v_confirmed)
         or coalesce(v_profile, '') !~ '^[a-z0-9][a-z0-9-]{0,59}$' then
        v_profile := null;
      end if;
      if v_scrambled is not null and v_scrambled !~ '^[0-9a-f]{32}$' then v_scrambled := null; end if;
      -- The chip check is a second note about a connection already counted.
      if not (v_kind = 'connect' and v_profile is not null) then
        insert into public.board_counts as c (month, measure, controller, profile, confirmed,
                                             country, region, city, value)
        values (v_this, case v_kind when 'flash' then 'board_flashes' else 'board_connects' end,
                v_controller, null, null, v_country, v_region, v_city, 1)
        on conflict on constraint board_counts_cell do update set value = c.value + 1;
      end if;
      if v_profile is not null and v_kind = 'flash' then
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

revoke all on function public.count_boards(jsonb) from public, anon, authenticated;
grant execute on function public.count_boards(jsonb) to anon, authenticated;
