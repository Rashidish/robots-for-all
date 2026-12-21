-- Event builder EV-BS3 (docs/design/big-screen-ci.md §2, §2a): what the big screen mock-up shows
-- that event day didn't hold yet. The organiser names where the event runs (the hall) and the day
-- it is part of ("Regional Robotics Day", shown across events in the All events view); the
-- display now also returns each table's last scored run with its score items ("Rhinos found
-- 2 of 3"), the last run across the event, and the special awards once results are confirmed.
-- Team names only, as before: a name waiting for a moderator is never shown. The round comes from
-- the schedule the display already returns.

alter table public.competitions
  add column venue text check (char_length(btrim(venue)) between 2 and 60),
  add column day_name text check (char_length(btrim(day_name)) between 3 and 60);

/** The organiser names the hall and the day for the big screen (empty clears); audited. */
create function public.set_screen_details(p_id uuid, p_venue text, p_day_name text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_venue text := nullif(btrim(coalesce(p_venue, '')), '');
  v_day text := nullif(btrim(coalesce(p_day_name, '')), '');
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser names the hall and the day' using errcode = '42501';
  end if;
  if public.words_flagged(v_venue) or public.words_flagged(v_day) then
    raise exception 'please choose other words' using errcode = '22023';
  end if;
  update public.competitions set venue = v_venue, day_name = v_day where id = p_id;
  perform public.write_audit('competitions.screen_details', 'competition:' || p_id, null,
    jsonb_build_object('venue', v_venue, 'day_name', v_day), null);
end
$$;

/** One scored run as the big screen shows it: the team, time or points and the sheet's items. */
create function public.screen_run(p_comp uuid, s public.competition_scores) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'team', case when t.needs_check then null else t.name end,
    'run', s.run,
    'arena', (select x.arena from public.competition_schedule x
               where x.competition_id = p_comp and x.team_id = s.team_id and x.run = s.run
               limit 1),
    'slot', (select x.slot from public.competition_schedule x
              where x.competition_id = p_comp and x.team_id = s.team_id and x.run = s.run
              limit 1),
    'time_ms', case when s.did_not_finish then null else s.time_ms end,
    'penalties', s.penalties,
    'did_not_finish', s.did_not_finish,
    'points', case when s.counts is not null then public.mission_points(sheet.s, s.counts) end,
    'items', case when s.counts is not null then coalesce((
      select jsonb_agg(jsonb_build_object(
               'label', i ->> 'label',
               'count', coalesce((s.counts ->> (i ->> 'id'))::int, 0),
               'max', (i ->> 'max')::int) order by o)
        from jsonb_array_elements(sheet.s -> 'items') with ordinality as e(i, o)
       where i ? 'max'), '[]'::jsonb) end,
    'at', s.received_at)
  from public.competition_teams t
  cross join lateral (select public.competition_sheet(p_comp, public.team_category(t.id)) as s) sheet
  where t.id = s.team_id
$$;

/**
 * The schedule for on deck and the big screen (CP-17, CP-18), for anyone who may see the
 * leaderboard: team names only (a name waiting for a moderator is null). EV-BS3 adds the hall and
 * the day's name, each table's last scored run, the last run across the event, and the special
 * awards once results are confirmed. A run counts once: the head judge's score, else the latest.
 */
create or replace function public.competition_display(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_see_leaderboard(p_id) then
    raise exception 'this leaderboard isn''t shown to you' using errcode = '42501';
  end if;
  return (
    with runs as (
      select distinct on (s.team_id, s.run) s
        from public.competition_scores s
       where s.competition_id = p_id
       order by s.team_id, s.run, s.head desc, s.received_at desc
    ), shown as (
      select public.screen_run(p_id, r.s) as j, (r.s).received_at as at from runs r
    )
    select jsonb_build_object(
      'name', c.name, 'format', c.format, 'tables', c.tables, 'cycle_seconds', c.cycle_seconds,
      'confirmed', c.results_confirmed_at is not null,
      'venue', c.venue, 'day_name', c.day_name,
      'slots', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'arena', s.arena, 'slot', s.slot, 'starts_at', s.starts_at, 'kind', s.kind,
                 'run', s.run, 'team', case when t.needs_check then null else t.name end)
               order by s.starts_at, s.arena)
          from public.competition_schedule s
          left join public.competition_teams t on t.id = s.team_id
         where s.competition_id = p_id), '[]'::jsonb),
      'tables_last', coalesce((
        select jsonb_agg(x.j order by (x.j ->> 'arena')::int)
          from (select distinct on (sh.j ->> 'arena') sh.j
                  from shown sh
                 where sh.j ->> 'arena' is not null and sh.j ->> 'team' is not null
                 order by sh.j ->> 'arena', sh.at desc) x), '[]'::jsonb),
      'last_run', (select sh.j from shown sh where sh.j ->> 'team' is not null
                    order by sh.at desc limit 1),
      'special_awards', case when c.results_confirmed_at is not null then coalesce((
        select jsonb_agg(jsonb_build_object('kind', a.kind, 'name', a.name, 'team', t.name)
                 order by a.kind, a.name)
          from public.competition_special_awards a
          join public.competition_teams t on t.id = a.team_id
         where a.competition_id = p_id and not t.needs_check), '[]'::jsonb)
        else '[]'::jsonb end)
      from public.competitions c where c.id = p_id and c.event_day
  );
end
$$;

revoke all on function public.set_screen_details(uuid, text, text),
  public.screen_run(uuid, public.competition_scores) from public, anon, authenticated;
grant execute on function public.set_screen_details(uuid, text, text) to authenticated;
