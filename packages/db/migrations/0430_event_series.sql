-- Event builder EV-SF, fourth part, first step (EV-SF-d1; docs/specs/event-builder.md EV-86,
-- EV-90; owner 2026-12-23): levels that feed the next one, a shopping-list block with its own
-- module (EV-50) and price item (EV-47; free until the owner sets a price, never priced on our own
-- or class events, EV-48).
--
-- EV-90, first step: an event is marked as a round of a series (school, district, regional,
--   provincial or national). The next round's organiser makes a one-time round code with the rule
--   for going through: every project with at least a medal band (gold, silver, bronze or highly
--   commended), or the top N projects in each category. The earlier round's organiser links their
--   event with the code. Once the earlier round's exhibition results are published, both see the
--   projects the rule chooses, and the next round's organiser invites them: the invited list is
--   kept. Carrying each project's team, category and documents into the next round, with every
--   family's consent, is the second step (EV-SF-d2), behind a legal switch.
-- Threat notes:
--   * Both rounds' organisations are verified by Robots For All (CLAUDE.md §7, verified first), or
--     the round is one of our own official events; class events have no series.
--   * Only each round's organiser makes, links or removes a link, and only while the module is on
--     for that round; every step is audited.
--   * No children's data passes: the next round's organiser sees each chosen project's name, its
--     category and band, never a mark, a team member or a learner. The list comes only from
--     published results, so nothing private to the earlier round shows early.
--   * A code works once and only for an exhibition round; a round feeds at most one next round,
--     and a round is fed by at most 20 earlier rounds.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_series', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_series', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_series');
insert into public.event_services (id, kind, module) values ('series', 'block', 'event_series');

alter table public.competitions
  add column series_level text
    check (series_level in ('school', 'district', 'regional', 'provincial', 'national'));

create table public.event_series_links (
  id uuid primary key default gen_random_uuid(),
  next_comp uuid not null references public.competitions (id) on delete cascade,
  from_comp uuid references public.competitions (id) on delete cascade,
  code text unique check (code ~ '^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$'),
  rule text not null check (rule in ('band', 'top')),
  min_band text check (min_band in ('gold', 'silver', 'bronze', 'commended')),
  top_n integer check (top_n between 1 and 50),
  status text not null default 'waiting' check (status in ('waiting', 'linked')),
  made_by uuid references auth.users (id) on delete set null,
  made_at timestamptz not null default now(),
  linked_by uuid references auth.users (id) on delete set null,
  linked_at timestamptz,
  invited_by uuid references auth.users (id) on delete set null,
  invited_at timestamptz,
  check ((status = 'waiting') = (code is not null)),
  check ((status = 'linked') = (from_comp is not null)),
  check ((rule = 'band') = (min_band is not null)),
  check ((rule = 'top') = (top_n is not null)),
  check (from_comp is distinct from next_comp)
);
create unique index event_series_links_from on public.event_series_links (from_comp)
  where from_comp is not null;
create index event_series_links_next on public.event_series_links (next_comp);
alter table public.event_series_links enable row level security;
revoke all on public.event_series_links from public, anon, authenticated;

create table public.event_series_invites (
  link_id uuid not null references public.event_series_links (id) on delete cascade,
  stand_id uuid not null references public.event_stands (id) on delete cascade,
  category text not null default '',
  band text,
  primary key (link_id, stand_id)
);
alter table public.event_series_invites enable row level security;
revoke all on public.event_series_invites from public, anon, authenticated;

/**
 * A round may be part of a series: an organisation's own event, verified by Robots For All, or one
 * of our official events; class events have none. Internal.
 */
create function public.series_round_ok(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c
     where c.id = p_comp
       and (c.official
            or exists (select 1 from public.organisations o
                        where o.id = c.organisation_id and o.verified_at is not null
                          and o.kind <> 'family')))
$$;

/** Only the round's organiser changes its series, while the module is on and the round may. */
create function public.series_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser changes its rounds' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_series') then
    raise exception 'event series is switched off for this event' using errcode = '42501';
  end if;
  if not public.series_round_ok(p_comp) then
    raise exception 'a round of a series is an event of a verified organisation'
      using errcode = '42501';
  end if;
end
$$;

/** How far a band goes: gold 4, silver 3, bronze 2, highly commended 1, none 0. Internal. */
create function public.band_rank(p_band text) returns integer
language sql immutable
set search_path = ''
as $$
  select case p_band when 'gold' then 4 when 'silver' then 3 when 'bronze' then 2
                     when 'commended' then 1 else 0 end
$$;

/**
 * The projects a link's rule chooses from the earlier round's published results: each team's
 * project (an exhibitor's stand is not a project) with its category and band, best first. Empty
 * until the earlier round is linked and its results are published. Internal.
 */
create function public.series_chosen(p_link uuid)
returns table (stand_id uuid, name text, category text, band text, place integer)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  l public.event_series_links;
begin
  select * into l from public.event_series_links x where x.id = p_link;
  if l.id is null or l.from_comp is null
     or (select c.stand_results_at from public.competitions c where c.id = l.from_comp) is null
  then
    return;
  end if;
  return query
  select r.id, r.name, r.category, r.band, r.place
    from (
      select s.id, s.name, coalesce(public.team_bracket(s.team_id), '') as category,
             public.medal_band(l.from_comp, f.final) as band,
             (rank() over (partition by coalesce(public.team_bracket(s.team_id), '')
                           order by f.final desc))::int as place
        from public.event_stands s
        join public.stand_final(l.from_comp) f on f.stand_id = s.id
       where s.competition_id = l.from_comp and s.team_id is not null and f.final is not null
    ) r
   where (l.rule = 'band' and public.band_rank(r.band) >= public.band_rank(l.min_band))
      or (l.rule = 'top' and r.place <= l.top_n)
   order by r.category, r.place, lower(r.name);
end
$$;

/** The organiser marks the event as a round of a series (a level), or not (null). */
create function public.set_series_level(p_comp uuid, p_level text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.series_guard(p_comp);
  if p_level is not null
     and p_level not in ('school', 'district', 'regional', 'provincial', 'national') then
    raise exception 'a round is school, district, regional, provincial or national'
      using errcode = '22023';
  end if;
  update public.competitions c set series_level = p_level where c.id = p_comp;
  perform public.write_audit('events.series_level', 'competition:' || p_comp, null,
    jsonb_build_object('level', p_level), null);
end
$$;

/**
 * The next round's organiser makes a one-time round code with the rule for going through: at
 * least a band (p_rule 'band', p_min_band) or the top N in each category (p_rule 'top', p_top_n).
 */
create function public.make_series_code(p_comp uuid, p_rule text, p_min_band text,
  p_top_n integer) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  perform public.series_guard(p_comp);
  if p_rule = 'band' then
    if p_min_band is null or p_min_band not in ('gold', 'silver', 'bronze', 'commended') then
      raise exception 'choose the lowest band that goes through' using errcode = '22023';
    end if;
  elsif p_rule = 'top' then
    if p_top_n is null or p_top_n not between 1 and 50 then
      raise exception 'the top 1 to 50 projects in each category go through'
        using errcode = '22023';
    end if;
  else
    raise exception 'projects go through by band or the top in each category'
      using errcode = '22023';
  end if;
  if (select count(*) from public.event_series_links x where x.next_comp = p_comp) >= 20 then
    raise exception 'a round is fed by at most 20 earlier rounds' using errcode = '22023';
  end if;
  loop
    v_code := public.new_invite_code();
    exit when not exists (select 1 from public.event_series_links x where x.code = v_code)
          and not exists (select 1 from public.event_cohosts h where h.code = v_code);
  end loop;
  insert into public.event_series_links (next_comp, code, rule, min_band, top_n, made_by)
    values (p_comp, v_code, p_rule, case when p_rule = 'band' then p_min_band end,
            case when p_rule = 'top' then p_top_n end, public.current_adult());
  perform public.write_audit('events.series_code', 'competition:' || p_comp, null,
    jsonb_build_object('rule', p_rule, 'min_band', p_min_band, 'top_n', p_top_n), null);
  return v_code;
end
$$;

/**
 * The earlier round's organiser links their exhibition to the next round with its code. Returns
 * the next round's id.
 */
create function public.join_series(p_code text, p_comp uuid) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  l public.event_series_links;
begin
  perform public.series_guard(p_comp);
  if not public.event_module_on(p_comp, 'event_exhibition') then
    raise exception 'only an event with an exhibition feeds the next round'
      using errcode = '22023';
  end if;
  select * into l from public.event_series_links x
   where x.code = upper(btrim(coalesce(p_code, ''))) and x.status = 'waiting';
  if l.id is null then raise exception 'no such round code' using errcode = '22023'; end if;
  if l.next_comp = p_comp then
    raise exception 'an event doesn''t feed itself' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_series_links x where x.from_comp = p_comp) then
    raise exception 'this event already feeds a next round' using errcode = '22023';
  end if;
  if not public.series_round_ok(l.next_comp) then
    raise exception 'a round of a series is an event of a verified organisation'
      using errcode = '42501';
  end if;
  update public.event_series_links
     set status = 'linked', code = null, from_comp = p_comp,
         linked_by = public.current_adult(), linked_at = now()
   where id = l.id;
  perform public.write_audit('events.series_linked', 'competition:' || p_comp, null,
    jsonb_build_object('next', l.next_comp), null);
  return l.next_comp;
end
$$;

/** Either round's organiser removes a link or cancels a code at once; invites go with it. */
create function public.remove_series_link(p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  l public.event_series_links;
begin
  select * into l from public.event_series_links x where x.id = p_id;
  if l.id is null
     or not (public.confirms_results(l.next_comp)
             or (l.from_comp is not null and public.confirms_results(l.from_comp))) then
    raise exception 'only a round''s organiser removes its link' using errcode = '42501';
  end if;
  delete from public.event_series_links x where x.id = p_id;
  perform public.write_audit('events.series_removed', 'competition:' || l.next_comp, null,
    jsonb_build_object('from', l.from_comp), null);
end
$$;

/**
 * The next round's organiser invites the projects the rule chooses from the earlier round's
 * published results. Inviting again adds projects chosen since (a project once invited stays).
 * Returns how many are invited.
 */
create function public.invite_series_projects(p_id uuid) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  l public.event_series_links;
  v_count integer;
begin
  select * into l from public.event_series_links x where x.id = p_id;
  if l.id is null then raise exception 'no such round link' using errcode = '22023'; end if;
  perform public.series_guard(l.next_comp);
  if l.from_comp is null then
    raise exception 'the earlier round hasn''t linked its event yet' using errcode = '22023';
  end if;
  if (select c.stand_results_at from public.competitions c where c.id = l.from_comp) is null then
    raise exception 'the earlier round''s results aren''t published yet' using errcode = '22023';
  end if;
  insert into public.event_series_invites (link_id, stand_id, category, band)
  select l.id, x.stand_id, x.category, x.band from public.series_chosen(l.id) x
  on conflict (link_id, stand_id) do nothing;
  update public.event_series_links
     set invited_by = public.current_adult(), invited_at = now()
   where id = l.id;
  select count(*)::int into v_count from public.event_series_invites i where i.link_id = l.id;
  perform public.write_audit('events.series_invited', 'competition:' || l.next_comp, null,
    jsonb_build_object('from', l.from_comp, 'invited', v_count), null);
  return v_count;
end
$$;

/**
 * The event's series, for its organiser: its level, the rounds that feed it (codes while they
 * wait, each earlier round's name, organisation, rule, whether its results are published, the
 * projects chosen and those invited) and the round it feeds (name, organisation, rule, the
 * projects chosen and whether each is invited). Null for anyone else.
 */
create function public.event_series(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null or not public.confirms_results(p_comp) then return null; end if;
  return jsonb_build_object(
    'on', public.event_module_on(p_comp, 'event_series'),
    'may', public.series_round_ok(p_comp),
    'exhibition', public.event_module_on(p_comp, 'event_exhibition'),
    'level', c.series_level,
    'fed_by', coalesce((select jsonb_agg(jsonb_build_object(
        'id', l.id, 'code', l.code, 'rule', l.rule, 'min_band', l.min_band, 'top_n', l.top_n,
        'event', f.name, 'level', f.series_level,
        'organisation', case when f.official then null else o.name end,
        'official', coalesce(f.official, false),
        'published', f.stand_results_at is not null,
        'invited_at', l.invited_at,
        'chosen', (select coalesce(jsonb_agg(jsonb_build_object('stand', x.stand_id,
            'name', x.name, 'category', x.category, 'band', x.band,
            'invited', exists (select 1 from public.event_series_invites i
                                where i.link_id = l.id and i.stand_id = x.stand_id))), '[]')
            from public.series_chosen(l.id) x),
        'invited', (select count(*)::int from public.event_series_invites i
                     where i.link_id = l.id))
        order by l.made_at)
        from public.event_series_links l
        left join public.competitions f on f.id = l.from_comp
        left join public.organisations o on o.id = f.organisation_id
       where l.next_comp = p_comp), '[]'),
    'feeds', (select jsonb_build_object(
        'id', l.id, 'rule', l.rule, 'min_band', l.min_band, 'top_n', l.top_n,
        'event', n.name, 'level', n.series_level,
        'organisation', case when n.official then null else o.name end,
        'official', n.official,
        'published', c.stand_results_at is not null,
        'chosen', (select coalesce(jsonb_agg(jsonb_build_object('stand', x.stand_id,
            'name', x.name, 'category', x.category, 'band', x.band,
            'invited', exists (select 1 from public.event_series_invites i
                                where i.link_id = l.id and i.stand_id = x.stand_id))), '[]')
            from public.series_chosen(l.id) x))
        from public.event_series_links l
        join public.competitions n on n.id = l.next_comp
        left join public.organisations o on o.id = n.organisation_id
       where l.from_comp = p_comp));
end
$$;

revoke all on function public.series_round_ok(uuid), public.series_guard(uuid),
  public.band_rank(text), public.series_chosen(uuid), public.set_series_level(uuid, text),
  public.make_series_code(uuid, text, text, integer), public.join_series(text, uuid),
  public.remove_series_link(uuid), public.invite_series_projects(uuid),
  public.event_series(uuid)
  from public, anon, authenticated;
grant execute on function public.set_series_level(uuid, text),
  public.make_series_code(uuid, text, text, integer), public.join_series(text, uuid),
  public.remove_series_link(uuid), public.invite_series_projects(uuid),
  public.event_series(uuid) to authenticated;
