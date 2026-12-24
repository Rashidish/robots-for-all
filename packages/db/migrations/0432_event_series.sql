-- Event builder EV-SF-d1 (docs/specs/event-builder.md EV-90; owner 2026-12-23): levels that feed
-- the next one, first part. A shopping-list block with its own module (EV-50) and price item
-- (EV-47; free until the owner sets a price, never priced on our own or class events, EV-48).
--
-- EV-90: an event can be a round of a series: school, district, regional, provincial or
--   national. The next round's organiser shares a round code; the earlier round's organiser
--   enters it, so their event feeds that one (always a higher level, so a series never loops).
--   Each round's organiser chooses who goes through: every project from a band up (medal bands,
--   EV-87) or the top N in each category, on the final mark (EV-88). The organiser sees their
--   own projects with the ones going through marked; the next round's organiser sees only how
--   many projects each earlier round sends.
--   Inviting the chosen projects and carrying their category, documents and team forward with
--   the families' consent is EV-SF-d2: it passes learners' work to another organisation, so it
--   waits for the lawyer (a legal question in docs/next.md). Nothing about a learner or a team
--   leaves its own round here.
-- Threat notes:
--   * Only each event's organiser (confirms_results) sets its round, its code, its link and its
--     rule, and only while the module is on; every change is audited.
--   * The round code is random, can be closed or changed at once, and linking with it shows the
--     earlier organiser only the next event's name and level.
--   * Organisers are verified before they can make an event (EV-30, CLAUDE.md §7), so both ends
--     of a link are verified organisations.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_series', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_series', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_series');
insert into public.event_services (id, kind, module) values ('series', 'block', 'event_series');

alter table public.competitions
  add column series_round text
    check (series_round in ('school', 'district', 'regional', 'provincial', 'national')),
  add column round_code text,
  add column feeds_into uuid references public.competitions (id) on delete set null,
  add column advance_rule jsonb;
create unique index competitions_round_code on public.competitions (round_code)
  where round_code is not null;
create index competitions_feeds_into on public.competitions (feeds_into);

/** A round's level as a number (school 1 to national 5), or null. */
create function public.series_level(p_round text) returns integer
language sql immutable
set search_path = ''
as $$
  select array_position(array['school', 'district', 'regional', 'provincial', 'national'], p_round)
$$;

/** Only the event's organiser changes its round, and only while the module is on. */
create function public.series_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser sets its round' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_series') then
    raise exception 'rounds of a series are switched off for this event' using errcode = '42501';
  end if;
end
$$;

/**
 * Sets the event's round (school, district, regional, provincial or national; null for none).
 * A round without a level can't feed another or be fed, so its links go with it.
 */
create function public.save_series_round(p_comp uuid, p_round text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_next uuid;
begin
  perform public.series_guard(p_comp);
  if p_round is not null and public.series_level(p_round) is null then
    raise exception 'a round is school, district, regional, provincial or national'
      using errcode = '22023';
  end if;
  select c.feeds_into into v_next from public.competitions c where c.id = p_comp;
  if p_round is not null and v_next is not null and public.series_level(p_round)
       >= coalesce(public.series_level(
            (select n.series_round from public.competitions n where n.id = v_next)), 0) then
    raise exception 'the round it feeds must be a higher level' using errcode = '22023';
  end if;
  if p_round is not null and exists (
       select 1 from public.competitions e
        where e.feeds_into = p_comp
          and public.series_level(e.series_round) >= public.series_level(p_round)) then
    raise exception 'the rounds that feed it must be a lower level' using errcode = '22023';
  end if;
  update public.competitions c
     set series_round = p_round,
         round_code = case when p_round is null then null else c.round_code end,
         feeds_into = case when p_round is null then null else c.feeds_into end
   where c.id = p_comp;
  if p_round is null then
    update public.competitions e set feeds_into = null where e.feeds_into = p_comp;
  end if;
  perform public.write_audit('events.series_round', 'competition:' || p_comp, null,
    jsonb_build_object('round', p_round), null);
end
$$;

/**
 * Opens (or changes) the code the earlier round's organiser enters to feed this event, or closes
 * it (p_open false). Links made before stay until either side removes them. Returns the code.
 */
create function public.set_round_code(p_comp uuid, p_open boolean) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_code text;
  v_letters constant text := 'BCDFGHJKLMNPQRSTVWXZ23456789';
begin
  perform public.series_guard(p_comp);
  if (select c.series_round from public.competitions c where c.id = p_comp) is null then
    raise exception 'choose the event''s round first' using errcode = '22023';
  end if;
  if coalesce(p_open, false) then
    loop
      select string_agg(substr(v_letters, 1 + (get_byte(b, i) % length(v_letters)), 1), '')
        into v_code
        from (select decode(replace(gen_random_uuid()::text, '-', ''), 'hex') as b) r, generate_series(0, 9) i;
      exit when not exists (select 1 from public.competitions c where c.round_code = v_code);
    end loop;
  end if;
  update public.competitions c set round_code = v_code where c.id = p_comp;
  perform public.write_audit('events.round_code', 'competition:' || p_comp, null,
    jsonb_build_object('open', v_code is not null), null);
  return v_code;
end
$$;

/**
 * Links this event to the next round by that round's code (null unlinks). The next round must
 * be a higher level, and another event than this one.
 */
create function public.feed_next_round(p_comp uuid, p_code text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_round text;
  n public.competitions;
begin
  perform public.series_guard(p_comp);
  if p_code is null or btrim(p_code) = '' then
    update public.competitions c set feeds_into = null where c.id = p_comp;
    perform public.write_audit('events.feeds_into', 'competition:' || p_comp, null,
      jsonb_build_object('next', null), null);
    return null;
  end if;
  select c.series_round into v_round from public.competitions c where c.id = p_comp;
  if v_round is null then
    raise exception 'choose the event''s round first' using errcode = '22023';
  end if;
  select * into n from public.competitions c
   where c.round_code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if n.id is null then
    raise exception 'no round has that code' using errcode = 'P0002';
  end if;
  if n.id = p_comp then
    raise exception 'an event can''t feed itself' using errcode = '22023';
  end if;
  if public.series_level(n.series_round) <= public.series_level(v_round) then
    raise exception 'the round it feeds must be a higher level' using errcode = '22023';
  end if;
  update public.competitions c set feeds_into = n.id where c.id = p_comp;
  perform public.write_audit('events.feeds_into', 'competition:' || p_comp, null,
    jsonb_build_object('next', n.id), null);
  return jsonb_build_object('name', n.name, 'round', n.series_round);
end
$$;

/**
 * Sets who goes through: {"by": "band", "band": "gold" | "silver" | "bronze" | "commended"}
 * (every project from that band up) or {"by": "top", "top": 1 to 50} (the top N in each
 * category, ties kept); null for none chosen yet.
 */
create function public.save_advance_rule(p_comp uuid, p_rule jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_rule jsonb;
begin
  perform public.series_guard(p_comp);
  if p_rule is not null and jsonb_typeof(p_rule) <> 'null' then
    if p_rule ->> 'by' = 'band' then
      if (p_rule ->> 'band') is null
         or (p_rule ->> 'band') not in ('gold', 'silver', 'bronze', 'commended') then
        raise exception 'choose gold, silver, bronze or highly commended' using errcode = '22023';
      end if;
      v_rule := jsonb_build_object('by', 'band', 'band', p_rule ->> 'band');
    elsif p_rule ->> 'by' = 'top' then
      if jsonb_typeof(p_rule -> 'top') <> 'number'
         or (p_rule ->> 'top')::numeric <> trunc((p_rule ->> 'top')::numeric)
         or (p_rule ->> 'top')::numeric not between 1 and 50 then
        raise exception 'the top 1 to 50 in each category' using errcode = '22023';
      end if;
      v_rule := jsonb_build_object('by', 'top', 'top', (p_rule ->> 'top')::int);
    else
      raise exception 'projects go through by band or the top in each category'
        using errcode = '22023';
    end if;
  end if;
  update public.competitions c set advance_rule = v_rule where c.id = p_comp;
  perform public.write_audit('events.advance_rule', 'competition:' || p_comp, null,
    jsonb_build_object('rule', v_rule), null);
end
$$;

/**
 * The event's projects with their category, final mark (EV-88), band (EV-87) and whether they go
 * through under the event's rule. Inside the database only: series_round() shows it to the
 * organiser, and counts to the next round's.
 */
create function public.round_projects(p_comp uuid)
returns table (stand_id uuid, name text, category text, final numeric, band text, goes boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rule jsonb;
  v_order constant text[] := array['gold', 'silver', 'bronze', 'commended'];
begin
  select c.advance_rule into v_rule from public.competitions c where c.id = p_comp;
  return query
  with p as (
    select s.id, s.name, coalesce(public.team_bracket(s.team_id), '') as category, f.final,
           public.medal_band(p_comp, f.final) as band
      from public.event_stands s
      join public.stand_final(p_comp) f on f.stand_id = s.id
     where s.competition_id = p_comp
  ), r as (
    select p.*, case when p.final is null then null
                     else rank() over (partition by p.category order by p.final desc nulls last)
                end as place
      from p
  )
  select r.id, r.name, r.category, r.final, r.band,
         case
           when v_rule is null or r.final is null then false
           when v_rule ->> 'by' = 'band' then r.band is not null
             and array_position(v_order, r.band) <= array_position(v_order, v_rule ->> 'band')
           when v_rule ->> 'by' = 'top' then r.place <= (v_rule ->> 'top')::int
           else false
         end
    from r
   order by r.category, r.final desc nulls last, lower(r.name);
end
$$;

/**
 * The event's round for its organiser: the module, the level, the code to share, the round it
 * feeds (name and level only), the rule, its own projects with the ones going through marked, and
 * how many projects each earlier round sends (counts only). Null for anyone else.
 */
create function public.series_round(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
begin
  if not public.confirms_results(p_comp) then return null; end if;
  select * into c from public.competitions where id = p_comp;
  return jsonb_build_object(
    'id', p_comp,
    'name', c.name,
    'on', public.event_module_on(p_comp, 'event_series'),
    'bands_on', public.event_module_on(p_comp, 'event_medal_bands') and c.medal_bands is not null,
    'round', c.series_round,
    'code', c.round_code,
    'feeds', (select jsonb_build_object('name', n.name, 'round', n.series_round)
                from public.competitions n where n.id = c.feeds_into),
    'rule', c.advance_rule,
    'projects', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', p.stand_id, 'name', p.name, 'category', p.category, 'final', p.final,
                   'band', p.band, 'goes', p.goes)), '[]')
                   from public.round_projects(p_comp) p),
    'fed_by', (select coalesce(jsonb_agg(jsonb_build_object(
                 'name', e.name, 'round', e.series_round,
                 'going', (select count(*) from public.round_projects(e.id) p where p.goes))
                 order by lower(e.name)), '[]')
                 from public.competitions e where e.feeds_into = p_comp));
end
$$;

revoke all on function public.series_level(text), public.series_guard(uuid),
  public.save_series_round(uuid, text), public.set_round_code(uuid, boolean),
  public.feed_next_round(uuid, text), public.save_advance_rule(uuid, jsonb),
  public.round_projects(uuid), public.series_round(uuid)
  from public, anon, authenticated;
grant execute on function public.save_series_round(uuid, text), public.set_round_code(uuid, boolean),
  public.feed_next_round(uuid, text), public.save_advance_rule(uuid, jsonb),
  public.series_round(uuid)
  to authenticated;
