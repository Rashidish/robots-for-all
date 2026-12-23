-- Event builder EV-SF, first part (EV-SF-a; docs/specs/event-builder.md EV-86, EV-87; owner
-- 2026-12-23): medal bands on the final mark, a shopping-list block with its own module (EV-50)
-- and price item (EV-47; free until the owner sets a price, never priced on our own or class
-- events, EV-48).
--
-- EV-87: the organiser sets bands on the final mark: gold, silver, bronze and highly commended,
--   each from a lowest percentage (default 80, 70, 60 and 50), any of them left out, each lower
--   than the one before. A project's final mark is its exhibition mark (the judges' average per
--   criterion, added up; migration 0296) as a percentage of the most it can get; its band is the
--   highest band it reaches, or none. Results show the band with the mark and place, or the band
--   only when the organiser chooses bands only: then nobody but the organiser gets the marks.
--   Changing the bands is audited. The final mark moves to the project judging rubric (EV-88)
--   when that block comes; certificates show the band from then (today's certificates are for
--   places, awards and taking part).
-- Threat notes:
--   * Only the event's organiser (confirms_results) changes the bands, and only while the module
--     is on; the database checks every band (known kinds, 1 to 100, falling).
--   * Bands only is kept by the database, not only the page: exhibition() leaves the marks out
--     for everyone but the organiser.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_medal_bands', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_medal_bands', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_medal_bands');
insert into public.event_services (id, kind, module)
values ('medal_bands', 'block', 'event_medal_bands');

alter table public.competitions
  add column medal_bands jsonb,
  add column bands_only boolean not null default false;

/**
 * The band a final mark reaches on this event, or null (no bands set, the module off, or below
 * the lowest band). p_percent is the mark as a percentage of the most it can get.
 */
create function public.medal_band(p_comp uuid, p_percent numeric) returns text
language sql stable security definer
set search_path = ''
as $$
  select b ->> 'kind'
    from public.competitions c, jsonb_array_elements(coalesce(c.medal_bands, '[]')) b
   where c.id = p_comp and p_percent is not null
     and public.event_module_on(p_comp, 'event_medal_bands')
     and p_percent >= (b ->> 'min')::numeric
   order by (b ->> 'min')::numeric desc
   limit 1
$$;

/**
 * Sets the event's medal bands (p_bands: [{kind, min}], highest first; null or [] for none) and
 * whether results show the bands only.
 */
create function public.save_medal_bands(p_comp uuid, p_bands jsonb, p_bands_only boolean)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_bands jsonb := nullif(coalesce(p_bands, '[]'::jsonb), '[]'::jsonb);
  v_prev numeric := 101;
  v_seen text[] := '{}';
  b jsonb;
  v_min numeric;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser sets its medal bands' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_medal_bands') then
    raise exception 'event medal bands is switched off for this event' using errcode = '42501';
  end if;
  if v_bands is not null then
    if jsonb_typeof(v_bands) <> 'array' or jsonb_array_length(v_bands) > 4 then
      raise exception 'at most four medal bands' using errcode = '22023';
    end if;
    for b in select value from jsonb_array_elements(v_bands) loop
      if (b ->> 'kind') is null
         or (b ->> 'kind') not in ('gold', 'silver', 'bronze', 'commended')
         or (b ->> 'kind') = any (v_seen) then
        raise exception 'each band is gold, silver, bronze or highly commended, once'
          using errcode = '22023';
      end if;
      if jsonb_typeof(b -> 'min') <> 'number' then
        raise exception 'a band starts at a whole percentage from 1 to 100' using errcode = '22023';
      end if;
      v_min := (b ->> 'min')::numeric;
      if v_min <> trunc(v_min) or v_min not between 1 and 100 then
        raise exception 'a band starts at a whole percentage from 1 to 100' using errcode = '22023';
      end if;
      if v_min >= v_prev then
        raise exception 'each band starts lower than the one before' using errcode = '22023';
      end if;
      v_prev := v_min;
      v_seen := v_seen || (b ->> 'kind');
    end loop;
    select jsonb_agg(jsonb_build_object('kind', x ->> 'kind', 'min', (x ->> 'min')::int))
      into v_bands from jsonb_array_elements(v_bands) x;
  end if;
  update public.competitions c
     set medal_bands = v_bands, bands_only = coalesce(p_bands_only, false) and v_bands is not null
   where c.id = p_comp;
  perform public.write_audit('events.medal_bands', 'competition:' || p_comp, null,
    jsonb_build_object('bands', v_bands, 'bands_only',
      coalesce(p_bands_only, false) and v_bands is not null), null);
end
$$;

/**
 * The exhibition (migration 0296), now with medal bands: the event's bands, whether results show
 * them only, and each stand's band once results show; with bands only, the marks go to the
 * organiser alone.
 */
create or replace function public.exhibition(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_on boolean;
  v_edit boolean;
  v_judge boolean;
  v_shown boolean;
  v_bands_on boolean;
  v_marks boolean;
  v_max numeric;
  c public.competitions;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  select * into c from public.competitions where id = p_comp;
  v_on := public.event_module_on(p_comp, 'event_exhibition');
  v_edit := public.confirms_results(p_comp);
  v_judge := public.current_adult() is not null and public.can_judge(p_comp);
  v_shown := v_edit or c.stand_results_at is not null;
  v_bands_on := public.event_module_on(p_comp, 'event_medal_bands') and c.medal_bands is not null;
  v_marks := v_shown and (v_edit or not (v_bands_on and c.bands_only));
  select sum(k.max_points) into v_max
    from public.event_stand_criteria k where k.competition_id = p_comp;
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'on', v_on,
    'can_edit', v_edit,
    'can_judge', v_judge,
    'voting_open', v_on and c.peoples_choice_open,
    'published', c.stand_results_at is not null,
    'bands_on', public.event_module_on(p_comp, 'event_medal_bands'),
    'bands', case when v_bands_on then c.medal_bands else '[]'::jsonb end,
    'bands_only', v_bands_on and c.bands_only,
    'criteria', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                  'id', k.id, 'name', k.name, 'max_points', k.max_points)
                  order by k.position, k.created_at), '[]')
                  from public.event_stand_criteria k where k.competition_id = p_comp)
                else '[]'::jsonb end,
    'stands', case when v_on then (select coalesce(jsonb_agg(jsonb_build_object(
                'id', s.id, 'name', s.name, 'place', s.place, 'about', s.about,
                'team_id', s.team_id,
                'team', (select t.name from public.competition_teams t where t.id = s.team_id),
                'mark', case when v_marks then r.mark end,
                'judges', case when v_shown then r.judges end,
                'votes', case when v_shown then r.votes end,
                'band', case when v_shown and v_bands_on and r.judges > 0 and v_max > 0
                             then public.medal_band(p_comp, r.mark * 100 / v_max) end,
                'my_scores', case when v_judge then (select coalesce(jsonb_object_agg(
                               x.criterion_id, x.points), '{}')
                               from public.event_stand_scores x
                              where x.stand_id = s.id and x.judge = public.current_adult()) end)
                order by s.place nulls last, lower(s.name)), '[]')
                from public.event_stands s
                join public.stand_results(p_comp) r on r.stand_id = s.id
               where s.competition_id = p_comp)
              else '[]'::jsonb end,
    'teams', case when v_edit then (select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'name', t.name) order by lower(t.name)), '[]')
               from public.competition_teams t where t.competition_id = p_comp)
             else '[]'::jsonb end);
end
$$;

revoke all on function public.medal_band(uuid, numeric),
  public.save_medal_bands(uuid, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.save_medal_bands(uuid, jsonb, boolean) to authenticated;
