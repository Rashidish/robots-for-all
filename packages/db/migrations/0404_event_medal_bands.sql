-- Event builder EV-SF-a (docs/specs/event-builder.md EV-86, EV-87): the medal bands block, with
-- its own module (EV-50) and price item (EV-47; free until the owner sets a price).
--
-- Bands on the final mark of each judged stand of the exhibition (EV-k3a, migration 0296): the
--   stand's mark as a percentage of the most it could get (the rubric's points added up), rounded
--   to one decimal. Default gold 80, silver 70, bronze 60, highly commended 50 (each the lowest
--   percentage in the band); the organiser edits the lowest marks and names its own bands, one to
--   six, highest first. A stand below the lowest band, or not judged yet, has no band.
-- Bands and ranking together (the default), or bands only: then everyone but the organiser sees
--   each stand's band and never its mark or place.
-- Shown wherever the stand's results are: once published, and to the organiser always.
-- Certificates follow in EV-SF-a2.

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
  add column medal_bands_only boolean not null default false;

/** The default bands (EV-87), highest first: each band's kind and its lowest percentage. */
create function public.default_medal_bands() returns jsonb
language sql immutable
set search_path = ''
as $$
  select '[{"kind":"gold","name":null,"min":80},{"kind":"silver","name":null,"min":70},
           {"kind":"bronze","name":null,"min":60},{"kind":"commended","name":null,"min":50}]'::jsonb
$$;

/** An event's bands: the organiser's own, else the defaults. */
create function public.event_medal_bands(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select c.medal_bands from public.competitions c where c.id = p_comp),
                  public.default_medal_bands())
$$;

/** The band (its index in the list, from 0) a percentage falls in, or null below every band. */
create function public.medal_band_index(p_bands jsonb, p_percent numeric) returns integer
language sql immutable
set search_path = ''
as $$
  select min(b.i - 1)::int
    from jsonb_array_elements(p_bands) with ordinality as b(v, i)
   where p_percent is not null and p_percent >= (b.v ->> 'min')::numeric
$$;

/**
 * Sets an event's bands (null: back to the defaults) and whether only bands are shown. Each band
 * is {kind: gold | silver | bronze | commended | own, name (own only, 2 to 30 letters), min (0 to
 * 100)}, one to six, highest first, each kind but own once. Audited.
 */
create function public.set_medal_bands(p_comp uuid, p_bands jsonb, p_bands_only boolean)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_out jsonb := '[]'::jsonb;
  v_prev numeric := 101;
  v_kind text;
  v_name text;
  v_min numeric;
  v_kinds text[] := '{}';
  b jsonb;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser sets its medal bands' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_medal_bands') then
    raise exception 'medal bands are switched off for this event' using errcode = '42501';
  end if;
  if p_bands is not null then
    if jsonb_typeof(p_bands) <> 'array' or jsonb_array_length(p_bands) not between 1 and 6 then
      raise exception 'one to six medal bands' using errcode = '22023';
    end if;
    for b in select value from jsonb_array_elements(p_bands) loop
      v_kind := b ->> 'kind';
      if v_kind is null or v_kind not in ('gold', 'silver', 'bronze', 'commended', 'own') then
        raise exception 'a band is gold, silver, bronze, highly commended or your own'
          using errcode = '22023';
      end if;
      if v_kind <> 'own' and v_kind = any (v_kinds) then
        raise exception 'each band once' using errcode = '22023';
      end if;
      v_kinds := v_kinds || v_kind;
      v_name := nullif(btrim(coalesce(b ->> 'name', '')), '');
      if v_kind = 'own' then
        if v_name is null or char_length(v_name) not between 2 and 30 then
          raise exception 'your own band''s name is 2 to 30 letters' using errcode = '22023';
        end if;
        if public.words_flagged(v_name) then
          raise exception 'the band''s name has a word that isn''t allowed' using errcode = '22023';
        end if;
      else
        v_name := null;
      end if;
      if coalesce(jsonb_typeof(b -> 'min'), '') <> 'number' then
        raise exception 'each band''s lowest mark is 0 to 100' using errcode = '22023';
      end if;
      v_min := (b ->> 'min')::numeric;
      if v_min <> trunc(v_min) or v_min not between 0 and 100 then
        raise exception 'each band''s lowest mark is 0 to 100' using errcode = '22023';
      end if;
      if v_min >= v_prev then
        raise exception 'bands go from the highest mark down, each lower than the one before'
          using errcode = '22023';
      end if;
      v_prev := v_min;
      v_out := v_out || jsonb_build_array(jsonb_build_object('kind', v_kind, 'name', v_name,
                                                             'min', v_min::int));
    end loop;
  end if;
  update public.competitions c
     set medal_bands = case when p_bands is null then null else v_out end,
         medal_bands_only = coalesce(p_bands_only, false)
   where c.id = p_comp;
  perform public.write_audit('events.medal_bands', 'competition:' || p_comp, null,
    jsonb_build_object('bands', public.event_medal_bands(p_comp),
                       'bands_only', coalesce(p_bands_only, false)), null);
end
$$;

/**
 * The exhibition (as in 0296), with the medal bands when their module is on: the bands, whether
 * only bands show, and each judged stand's percentage and band wherever its results show. With
 * bands only, everyone but the organiser gets no mark (so no place either) and no percentage.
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
  v_medals boolean;
  v_marks boolean;
  v_bands jsonb;
  v_max numeric;
  c public.competitions;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  select * into c from public.competitions where id = p_comp;
  v_on := public.event_module_on(p_comp, 'event_exhibition');
  v_edit := public.confirms_results(p_comp);
  v_judge := public.current_adult() is not null and public.can_judge(p_comp);
  v_shown := v_edit or c.stand_results_at is not null;
  v_medals := v_on and public.event_module_on(p_comp, 'event_medal_bands');
  v_marks := v_shown and (v_edit or not (v_medals and c.medal_bands_only));
  v_bands := public.event_medal_bands(p_comp);
  select sum(k.max_points) into v_max from public.event_stand_criteria k
   where k.competition_id = p_comp;
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'on', v_on,
    'can_edit', v_edit,
    'can_judge', v_judge,
    'voting_open', v_on and c.peoples_choice_open,
    'published', c.stand_results_at is not null,
    'medals', case when v_medals then jsonb_build_object('bands', v_bands,
                'bands_only', c.medal_bands_only, 'custom', c.medal_bands is not null) end,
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
                'percent', case when v_marks and v_medals and r.judges > 0 and v_max > 0
                                then round(r.mark * 100 / v_max, 1) end,
                'band', case when v_shown and v_medals and r.judges > 0 and v_max > 0
                             then public.medal_band_index(v_bands, round(r.mark * 100 / v_max, 1))
                        end,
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

revoke all on function public.default_medal_bands(), public.event_medal_bands(uuid),
  public.medal_band_index(jsonb, numeric), public.set_medal_bands(uuid, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.set_medal_bands(uuid, jsonb, boolean) to authenticated;
