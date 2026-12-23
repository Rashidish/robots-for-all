-- Event builder EV-FO-b3a and b3b (docs/specs/event-builder.md EV-71, EV-47; owner 2026-12-20).
--
-- b3b: free is configurable, never fixed. Any event service (event_follow's item 'follow' first)
--   can have its own price for one kind of organiser or for one organisation, set by the owner in
--   the back office, on top of the price list (0288). The organisation's price comes first, then
--   its kind's, then the list. Our own events and class events stay unpriced (EV-48), a
--   foundation's licence still decides what it may choose and what is included (0306), and
--   nothing is charged while event_services_pricing is off for the organiser. event_service_items
--   and event_services_quote (0306) are redefined to use the resolved price; nothing else changes.
-- b3a: follower counts go into impact reporting. build_event_follow_stats() adds, every night,
--   event_follow_views (openings of the Follow page, 0357) and event_team_follows (teams followed,
--   0379) to stats_daily by day and event format (Kind), with the school or club for its own
--   reports, rebuilt for the last 3 days then frozen like the other daily measures. Counts only:
--   neither table it reads names a person in the result, and reports keep the minimum group of 10.

-- --- b3b: prices per kind of organiser and per organisation -------------------------------------

create table public.event_service_prices (
  id uuid primary key default gen_random_uuid(),
  service_id text not null references public.event_services (id) on delete cascade,
  organiser text check (organiser in ('school', 'club', 'family', 'foundation', 'organiser')),
  organisation_id uuid references public.organisations (id) on delete cascade,
  basis text not null check (basis in ('free', 'per_event', 'per_participant', 'per_ticket')),
  price_cents integer check (price_cents between 0 and 100000000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((organiser is null) <> (organisation_id is null)),
  check ((basis = 'free') = (price_cents is null))
);
create unique index event_service_prices_kind on public.event_service_prices (service_id, organiser)
  where organiser is not null;
create unique index event_service_prices_org
  on public.event_service_prices (service_id, organisation_id) where organisation_id is not null;
alter table public.event_service_prices enable row level security;
revoke all on public.event_service_prices from public, anon, authenticated;

/**
 * The price of one item for this event: the organisation's own price, else its kind of
 * organiser's, else the price list. 'source' says which: organisation, kind or list.
 */
create function public.event_service_price(p_comp uuid, p_service text)
returns table (basis text, price_cents integer, source text)
language sql stable security definer
set search_path = ''
as $$
  select x.basis, x.price_cents, x.source
    from (
      select p.basis, p.price_cents, 'organisation' as source, 1 as rank
        from public.event_service_prices p
        join public.competitions c on c.organisation_id = p.organisation_id
       where c.id = p_comp and p.service_id = p_service and not c.official
      union all
      select p.basis, p.price_cents, 'kind', 2
        from public.event_service_prices p
       where p.service_id = p_service and p.organiser = public.ticket_organiser(p_comp)
      union all
      select s.basis, s.price_cents, 'list', 3
        from public.event_services s where s.id = p_service
    ) x
   order by x.rank
   limit 1
$$;

/** Items an organiser may choose, at this event's price; a foundation's licence as in 0306. */
create or replace function public.event_service_items(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'module', s.module,
           'basis', case when l.v = 'included' then 'free' else pr.basis end,
           'price_cents', case when l.v = 'included' then null else pr.price_cents end,
           'price_from', pr.source,
           'licence', l.v,
           'allowed', s.is_on and (s.module is null or public.event_module_on(p_comp, s.module))
                      and coalesce(l.v, '') <> 'none')
           order by s.kind desc, s.id), '[]')
    from public.event_services s
    cross join lateral (select public.licence_item(p_comp, s.id) as v) l
    cross join lateral (select * from public.event_service_price(p_comp, s.id)) pr
$$;

-- The quote as in 0306, at this event's price for each item.
create or replace function public.event_services_quote(p_comp uuid, p jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_items text[];
  v_pkg public.event_service_packages;
  v_participants int := coalesce((p ->> 'participants')::int, 0);
  v_tickets int := coalesce((p ->> 'tickets')::int, 0);
  v_priced boolean := public.event_services_priced(p_comp);
  v_lines jsonb := '[]';
  v_sub int := 0;
  v_bp int;
  v_disc int;
  s public.event_services;
  v_basis text;
  v_unit int;
  v_in boolean;
  v_cents int;
  v_id text;
  v_licence text;
  v_sponsor text := (select c.services_sponsor from public.competitions c where c.id = p_comp);
begin
  if jsonb_typeof(coalesce(p -> 'items', '[]')) <> 'array' then
    raise exception 'items must be a list' using errcode = '22023';
  end if;
  -- Each item once, in the order chosen (as packages/events does).
  select array_agg(x order by n) into v_items
    from (select a.x, min(a.n) as n
            from jsonb_array_elements_text(coalesce(p -> 'items', '[]')) with ordinality a (x, n)
           group by a.x) s;
  if coalesce(cardinality(v_items), 0) > 100 then
    raise exception 'too many items' using errcode = '22023';
  end if;
  if v_participants not between 0 and 100000 or v_tickets not between 0 and 100000 then
    raise exception 'give 0 to 100000 participants and tickets' using errcode = '22023';
  end if;
  if p ->> 'package' is not null then
    select * into v_pkg from public.event_service_packages
     where id = p ->> 'package' and is_on;
    if v_pkg.id is null then raise exception 'no such package' using errcode = '22023'; end if;
  end if;
  foreach v_id in array coalesce(v_items, '{}') loop
    select * into s from public.event_services where id = v_id;
    if s.id is null then raise exception 'no such item: %', v_id using errcode = '22023'; end if;
    v_licence := public.licence_item(p_comp, v_id);
    if not s.is_on or (s.module is not null and not public.event_module_on(p_comp, s.module))
       or v_licence = 'none' then
      raise exception '% is not included for this event', v_id using errcode = '22023';
    end if;
    select pr.basis, pr.price_cents into v_basis, v_unit
      from public.event_service_price(p_comp, v_id) pr;
    v_in := v_pkg.id is not null and exists (select 1 from public.event_service_package_items i
                                              where i.package_id = v_pkg.id and i.service_id = v_id);
    v_cents := case when not v_priced or v_in or v_basis = 'free'
                         or v_licence = 'included' then 0
                    when v_basis = 'per_event' then v_unit
                    when v_basis = 'per_participant' then v_unit * v_participants
                    else v_unit * v_tickets end;
    v_sub := v_sub + v_cents;
    v_lines := v_lines || jsonb_build_object('id', v_id, 'basis', v_basis,
      'unit_cents', v_unit, 'cents', v_cents, 'included', v_in);
  end loop;
  v_sub := v_sub + case when v_priced then coalesce(v_pkg.price_cents, 0) else 0 end;
  v_bp := case when v_priced then public.event_services_discount(p_comp) else 0 end;
  v_disc := floor(v_sub::numeric * v_bp / 10000)::int;
  return jsonb_build_object('priced', v_priced, 'lines', v_lines, 'package', v_pkg.id,
    'package_cents', case when v_priced then coalesce(v_pkg.price_cents, 0) else 0 end,
    'participants', v_participants, 'tickets', v_tickets,
    'subtotal_cents', v_sub, 'discount_bp', v_bp, 'discount_cents', v_disc,
    'total_cents', v_sub - v_disc, 'sponsor', v_sponsor,
    'to_pay_cents', case when v_sponsor is not null then 0 else v_sub - v_disc end);
end
$$;

/**
 * The owner sets one item's price for a kind of organiser (p_organiser) or one organisation
 * (p_org): give exactly one. A null basis removes that price, so the next one applies again;
 * 'free' makes the item free for them.
 */
create function public.set_event_service_price(p_service text, p_organiser text, p_org uuid,
  p_basis text, p_cents int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets event service prices' using errcode = '42501';
  end if;
  if (p_organiser is null) = (p_org is null) then
    raise exception 'give a kind of organiser or an organisation' using errcode = '22023';
  end if;
  if not exists (select 1 from public.event_services s where s.id = p_service) then
    raise exception 'no such item' using errcode = '22023';
  end if;
  if p_org is not null and not exists (select 1 from public.organisations o where o.id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_basis is not null and p_basis not in ('free', 'per_event', 'per_participant', 'per_ticket')
  then
    raise exception 'priced free, per event, per participant or per ticket' using errcode = '22023';
  end if;
  if p_basis is not null and p_basis <> 'free' and p_cents is null then
    raise exception 'give a price' using errcode = '22023';
  end if;
  delete from public.event_service_prices p
   where p.service_id = p_service
     and (p.organiser = p_organiser or p.organisation_id = p_org);
  if p_basis is not null then
    insert into public.event_service_prices (service_id, organiser, organisation_id, basis,
      price_cents, updated_by)
    values (p_service, p_organiser, p_org, p_basis,
      case when p_basis = 'free' then null else p_cents end, public.current_adult());
  end if;
  perform public.write_audit('events.service_price_for', 'event_service:' || p_service, null,
    jsonb_build_object('organiser', p_organiser, 'organisation', p_org, 'basis', p_basis,
      'price_cents', p_cents), null);
end
$$;

/**
 * The back office's own prices (owners and competition managers): every price set for a kind of
 * organiser or an organisation, and the organisations that have made an event (to choose from).
 */
create function public.event_service_prices_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'prices', coalesce((select jsonb_agg(jsonb_build_object('service', p.service_id,
               'organiser', p.organiser, 'organisation', p.organisation_id,
               'organisation_name', o.name, 'basis', p.basis, 'price_cents', p.price_cents,
               'updated_at', p.updated_at)
               order by p.service_id, p.organiser nulls last, o.name)
               from public.event_service_prices p
               left join public.organisations o on o.id = p.organisation_id), '[]'),
    'organisations', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
               'kind', o.kind) order by o.name)
               from public.organisations o
              where not o.sample
                and exists (select 1 from public.competitions c
                             where c.organisation_id = o.id and not c.official
                               and c.class_id is null)), '[]'));
end
$$;

revoke all on function public.event_service_price(uuid, text),
  public.event_service_items(uuid), public.event_services_quote(uuid, jsonb),
  public.set_event_service_price(text, text, uuid, text, int),
  public.event_service_prices_back_office()
  from public, anon, authenticated;
grant execute on function public.event_services_quote(uuid, jsonb),
  public.set_event_service_price(text, text, uuid, text, int),
  public.event_service_prices_back_office()
  to authenticated;

-- --- b3a: follower counts in impact reporting ------------------------------------------------

create function public.build_event_follow_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_rows int := 0;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from and measure in ('event_follow_views', 'event_team_follows');

  -- Openings of the Follow page, by event format (Kind).
  insert into public.stats_daily as s (day, measure, kind, organisation_id, value)
  select v.day, 'event_follow_views', c.format::text,
         case when o.kind in ('school', 'club') then o.id end, sum(v.views)
    from public.event_follow_views v
    join public.competitions c on c.id = v.competition_id
    left join public.organisations o on o.id = c.organisation_id
   where v.day >= v_from
   group by 1, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Teams followed, on the day the follow began.
  insert into public.stats_daily as s (day, measure, kind, organisation_id, value)
  select f.created_at::date, 'event_team_follows', c.format::text,
         case when o.kind in ('school', 'club') then o.id end, count(*)
    from public.event_team_follows f
    join public.competitions c on c.id = f.competition_id
    left join public.organisations o on o.id = c.organisation_id
   where f.created_at::date >= v_from
   group by 1, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_rows + v_n;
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
       + public.build_place_use_stats() + public.build_event_follow_stats()
$$;

revoke all on function public.build_event_follow_stats(), public.build_stats()
  from public, anon, authenticated;
grant execute on function public.build_event_follow_stats(), public.build_stats() to service_role;
