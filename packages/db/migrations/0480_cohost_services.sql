-- Event builder EV-PAY-c4 (docs/specs/event-builder.md EV-74, EV-73; owner 2026-12-21): on a
-- co-hosted event the host who switches on an event service pays for it. The lead host's order
-- (EV-47) stays the event's own; a joined co-host orders the services it adds in an order of its
-- own, billed to the co-host's organisation (its invoice, card or a foundation's monthly invoice),
-- never taken from ticket money.
--
-- * event_service_orders.host_org: null for the lead host's order, else the co-host it bills. One
--   live order per host per event.
-- * An item is ordered by one host only: an item in another host's live order can't be chosen
--   (shown as taken). The event's lock on its row keeps two hosts from ordering it at once.
-- * A co-host's order is priced for the co-host: its own organisation's prices, its kind's price
--   and discount, its own event_services_pricing module and (for a foundation) its own licence.
-- * The event still opens once the lead host's order is paid (EV-47); a co-host's order waits on
--   its own invoice and never holds the lead's event back (prepay and overdue rules: EV-PAY-d).
-- * A co-host's organiser sees and orders on the event's co-hosts page; a co-host that left keeps
--   its orders and may cancel one still waiting, but orders nothing new.

alter table public.event_service_orders
  add column host_org uuid references public.organisations (id) on delete restrict;
drop index public.event_service_orders_live;
create unique index event_service_orders_live on public.event_service_orders
  (competition_id, coalesce(host_org, '00000000-0000-0000-0000-000000000000'::uuid))
  where status <> 'cancelled';

-- --- Who pays, and at which prices ------------------------------------------------------------

/** The organisation a host's order bills: the co-host, or the event's own (null for ours). */
create function public.services_payer(p_comp uuid, p_host uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select coalesce(p_host, (select c.organisation_id from public.competitions c where c.id = p_comp))
$$;

/** The kind of organiser whose prices and discount apply ('official' for our own events). */
create function public.services_kind_for(p_comp uuid, p_host uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select case when p_host is null then public.ticket_organiser(p_comp)
              else (select o.kind::text from public.organisations o where o.id = p_host) end
$$;

/** Is the event module on for this host: the event's organisation for the lead, else the co-host's. */
create function public.service_module_on_for(p_comp uuid, p_host uuid, p_module text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case when p_host is null then public.event_module_on(p_comp, p_module)
              else public.module_on(p_module, p_host) end
$$;

/** Are this host's services priced (EV-48: never on our own events or class events)? */
create function public.event_services_priced_for(p_comp uuid, p_host uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case when p_host is null then public.event_services_priced(p_comp)
    else coalesce((select not c.official and c.class_id is null
                          and public.module_on('event_services_pricing', p_host)
                     from public.competitions c where c.id = p_comp), false) end
$$;

/** The discount for this host's kind of organiser, in basis points. */
create function public.event_services_discount_for(p_comp uuid, p_host uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select d.percent_bp from public.event_service_discounts d
                    where d.organiser = public.services_kind_for(p_comp, p_host)), 0)
$$;

/** An item's price for this host: its organisation's, then its kind's, then the list price. */
create function public.event_service_price_for(p_comp uuid, p_host uuid, p_service text)
returns table (basis text, price_cents integer, source text)
language sql stable security definer
set search_path = ''
as $$
  select x.basis, x.price_cents, x.source
    from (
      select p.basis, p.price_cents, 'organisation' as source, 1 as rank
        from public.event_service_prices p
        join public.competitions c on c.id = p_comp
       where p.organisation_id = public.services_payer(p_comp, p_host)
         and p.service_id = p_service and not c.official
      union all
      select p.basis, p.price_cents, 'kind', 2
        from public.event_service_prices p
       where p.service_id = p_service and p.organiser = public.services_kind_for(p_comp, p_host)
      union all
      select s.basis, s.price_cents, 'list', 3
        from public.event_services s where s.id = p_service
    ) x
   order by x.rank
   limit 1
$$;

/** How a foundation host's licence covers an item (EV-63); null for anyone else. */
create function public.licence_item_for(p_comp uuid, p_host uuid, p_service text) returns text
language sql stable security definer
set search_path = ''
as $$
  select case when p_host is null then public.licence_item(p_comp, p_service)
    else (select case when o.kind::text <> 'foundation' then null
                      else coalesce((select i.basis from public.foundation_licence_items i
                                      where i.organisation_id = o.id
                                        and i.service_id = p_service), 'none') end
            from public.organisations o where o.id = p_host) end
$$;

/** May this host's order go on its foundation's monthly invoice (EV-65)? */
create function public.services_monthly_allowed_for(p_comp uuid, p_host uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case when p_host is null then public.services_monthly_allowed(p_comp)
    else coalesce((select not c.official and o.kind::text = 'foundation'
                          and exists (select 1 from public.foundation_licences l
                                       where l.organisation_id = o.id
                                         and l.starts_on <= current_date
                                         and (l.ends_on is null or l.ends_on >= current_date))
                     from public.competitions c, public.organisations o
                    where c.id = p_comp and o.id = p_host), false) end
$$;

/** The host (null: the lead) whose live order has this item, other than p_host; else no row. */
create function public.service_taken_by(p_comp uuid, p_host uuid, p_service text)
returns table (host uuid)
language sql stable security definer
set search_path = ''
as $$
  select o.host_org from public.event_service_orders o
   where o.competition_id = p_comp and o.status <> 'cancelled'
     and o.host_org is distinct from p_host
     and exists (select 1 from jsonb_array_elements(o.lines) l where l ->> 'id' = p_service)
   limit 1
$$;

/** A host's name on this event, for "ordered by" (the lead host's or a co-host's). */
create function public.services_host_name(p_comp uuid, p_host uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select g.name from public.organisations g
   where g.id = public.services_payer(p_comp, p_host)
$$;

-- --- The menu and the quote for one host ------------------------------------------------------

/** Items this host may choose: on, its module on for the host, its licence, not taken by another. */
create function public.event_service_items_for(p_comp uuid, p_host uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'module', s.module,
           'basis', case when l.v = 'included' then 'free' else pr.basis end,
           'price_cents', case when l.v = 'included' then null else pr.price_cents end,
           'price_from', pr.source,
           'licence', l.v,
           'taken_by', case when tk.taken then public.services_host_name(p_comp, tk.host) end,
           'allowed', s.is_on
                      and (s.module is null or public.service_module_on_for(p_comp, p_host, s.module))
                      and coalesce(l.v, '') <> 'none' and not tk.taken)
           order by s.kind desc, s.id), '[]')
    from public.event_services s
    cross join lateral (select public.licence_item_for(p_comp, p_host, s.id) as v) l
    cross join lateral (select * from public.event_service_price_for(p_comp, p_host, s.id)) pr
    cross join lateral (select exists (select 1 from public.service_taken_by(p_comp, p_host, s.id))
                                 as taken,
                               (select t.host from public.service_taken_by(p_comp, p_host, s.id) t)
                                 as host) tk
$$;

/** The total for one host's chosen items (as 0387, priced for that host; taken items refused). */
create function public.event_services_quote_for(p_comp uuid, p_host uuid, p jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_items text[];
  v_pkg public.event_service_packages;
  v_participants int := coalesce((p ->> 'participants')::int, 0);
  v_tickets int := coalesce((p ->> 'tickets')::int, 0);
  v_priced boolean := public.event_services_priced_for(p_comp, p_host);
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
    v_licence := public.licence_item_for(p_comp, p_host, v_id);
    if not s.is_on
       or (s.module is not null and not public.service_module_on_for(p_comp, p_host, s.module))
       or v_licence = 'none' then
      raise exception '% is not included for this event', v_id using errcode = '22023';
    end if;
    if exists (select 1 from public.service_taken_by(p_comp, p_host, v_id)) then
      raise exception '% is ordered by another host of this event', v_id using errcode = '22023';
    end if;
    select pr.basis, pr.price_cents into v_basis, v_unit
      from public.event_service_price_for(p_comp, p_host, v_id) pr;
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
  v_bp := case when v_priced then public.event_services_discount_for(p_comp, p_host) else 0 end;
  v_disc := floor(v_sub::numeric * v_bp / 10000)::int;
  return jsonb_build_object('priced', v_priced, 'lines', v_lines, 'package', v_pkg.id,
    'package_cents', case when v_priced then coalesce(v_pkg.price_cents, 0) else 0 end,
    'participants', v_participants, 'tickets', v_tickets,
    'subtotal_cents', v_sub, 'discount_bp', v_bp, 'discount_cents', v_disc,
    'total_cents', v_sub - v_disc, 'sponsor', v_sponsor,
    'to_pay_cents', case when v_sponsor is not null then 0 else v_sub - v_disc end);
end
$$;

-- The lead host's items and quote are the same with no co-host named.
create or replace function public.event_service_items(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select public.event_service_items_for(p_comp, null)
$$;

create or replace function public.event_services_quote(p_comp uuid, p jsonb) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select public.event_services_quote_for(p_comp, null, p)
$$;

create or replace function public.event_service_order_json(o public.event_service_orders)
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object('reference', o.reference, 'package', o.package_id, 'lines', o.lines,
    'participants', o.participants, 'tickets', o.tickets, 'package_cents', o.package_cents,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents,
    'total_cents', o.total_cents, 'method', o.method, 'status', o.status, 'sponsor', o.sponsor,
    'host', o.host_org, 'created_at', o.created_at, 'paid_at', o.paid_at)
$$;

/** One host's menu (no checks: the callers check who asks). Internal. */
create function public.services_menu_of(p_comp uuid, p_host uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'priced', public.event_services_priced_for(p_comp, p_host),
    'organiser', public.services_kind_for(p_comp, p_host),
    'host', p_host,
    'host_name', public.services_host_name(p_comp, p_host),
    'discount_bp', case when public.event_services_priced_for(p_comp, p_host)
                        then public.event_services_discount_for(p_comp, p_host) else 0 end,
    'sponsor', (select c.services_sponsor from public.competitions c where c.id = p_comp),
    'monthly', public.services_monthly_allowed_for(p_comp, p_host),
    'items', public.event_service_items_for(p_comp, p_host),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
                  'price_cents', k.price_cents,
                  'items', coalesce((select jsonb_agg(i.service_id order by i.service_id)
                                       from public.event_service_package_items i
                                      where i.package_id = k.id), '[]')) order by k.name)
                  from public.event_service_packages k where k.is_on), '[]'),
    'order', (select public.event_service_order_json(o) from public.event_service_orders o
               where o.competition_id = p_comp and o.host_org is not distinct from p_host
                 and o.status <> 'cancelled'))
$$;

/** One host orders (no checks of who asks: the callers do). A new order replaces one waiting. */
create function public.place_services_order_of(p_comp uuid, p_host uuid, p jsonb, p_method text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  q jsonb;
  o public.event_service_orders;
  v_method text;
begin
  -- One order at a time per event, so two hosts can't both take an item.
  perform 1 from public.competitions c where c.id = p_comp for update;
  if exists (select 1 from public.event_service_orders x
              where x.competition_id = p_comp and x.host_org is not distinct from p_host
                and x.status = 'paid') then
    raise exception 'this event''s services are paid already' using errcode = '22023';
  end if;
  q := public.event_services_quote_for(p_comp, p_host, p);
  v_method := case when (q ->> 'to_pay_cents')::int = 0 then 'none' else p_method end;
  if v_method not in ('none', 'invoice', 'card', 'monthly') then
    raise exception 'choose invoice or card' using errcode = '22023';
  end if;
  if v_method = 'monthly' and not public.services_monthly_allowed_for(p_comp, p_host) then
    raise exception 'only a foundation''s events go on its monthly invoice' using errcode = '22023';
  end if;
  update public.event_service_orders set status = 'cancelled'
   where competition_id = p_comp and host_org is not distinct from p_host
     and status = 'awaiting_payment';
  insert into public.event_service_orders (reference, competition_id, organisation_id, host_org,
    package_id, lines, participants, tickets, package_cents, subtotal_cents, discount_cents,
    total_cents, method, status, sponsor, ordered_by, paid_at)
  values (public.new_services_reference(), p_comp, public.services_payer(p_comp, p_host), p_host,
    q ->> 'package', q -> 'lines', (q ->> 'participants')::int, (q ->> 'tickets')::int,
    (q ->> 'package_cents')::int, (q ->> 'subtotal_cents')::int, (q ->> 'discount_cents')::int,
    (q ->> 'total_cents')::int, v_method,
    case when v_method = 'none' then 'paid' else 'awaiting_payment' end,
    q ->> 'sponsor', public.current_adult(), case when v_method = 'none' then now() end)
  returning * into o;
  perform public.write_audit('events.services_order', 'competition:' || p_comp, null,
    jsonb_build_object('reference', o.reference, 'total_cents', o.total_cents,
      'method', o.method, 'items', jsonb_array_length(o.lines), 'host', p_host), null);
  return public.event_service_order_json(o);
end
$$;

/** One host cancels its order still waiting for payment. Internal. */
create function public.cancel_services_order_of(p_comp uuid, p_host uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  update public.event_service_orders set status = 'cancelled'
   where competition_id = p_comp and host_org is not distinct from p_host
     and status = 'awaiting_payment';
  if not found then raise exception 'no order is waiting' using errcode = '22023'; end if;
  perform public.write_audit('events.services_cancel', 'competition:' || p_comp, null,
    case when p_host is not null then jsonb_build_object('host', p_host) end, null);
end
$$;

-- --- The lead host (the organiser's services page, EV-47) -------------------------------------

create or replace function public.event_services_menu(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  return public.services_menu_of(p_comp, null) - 'host' - 'host_name';
end
$$;

create or replace function public.place_event_services_order(p_comp uuid, p jsonb, p_method text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  return public.place_services_order_of(p_comp, null, p, p_method);
end
$$;

create or replace function public.cancel_event_services_order(p_comp uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  perform public.cancel_services_order_of(p_comp, null);
end
$$;

/** The event opens once the lead host's order is paid, or on its foundation's monthly invoice. */
create or replace function public.event_services_open_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status <> 'open')
     and public.event_services_priced(new.id)
     and not exists (select 1 from public.event_service_orders o
                      where o.competition_id = new.id and o.host_org is null
                        and (o.status = 'paid'
                             or (o.status = 'awaiting_payment' and o.method = 'monthly'
                                 and public.services_monthly_allowed(new.id)))) then
    raise exception 'order and pay for the event''s services before it opens'
      using errcode = '22023';
  end if;
  return new;
end
$$;

-- --- A co-host (the event's co-hosts page) ----------------------------------------------------

/** p_org is a co-host of p_comp (not the lead) whose organiser asks; joined, unless p_left_ok. */
create function public.services_cohost_check(p_comp uuid, p_org uuid, p_left_ok boolean)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_org is null
     or p_org = (select c.organisation_id from public.competitions c where c.id = p_comp)
     or not public.can_organise(p_org)
     or not (public.is_cohost(p_comp, p_org)
             or (p_left_ok and exists (select 1 from public.event_service_orders o
                                        where o.competition_id = p_comp and o.host_org = p_org)))
  then
    raise exception 'only a co-host''s organiser orders its services' using errcode = '42501';
  end if;
end
$$;

/** A co-host's services menu on p_comp: what it may add, at its own prices, and its order. */
create function public.cohost_services_menu(p_comp uuid, p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.services_cohost_check(p_comp, p_org, true);
  return public.services_menu_of(p_comp, p_org);
end
$$;

/** A joined co-host orders the services it adds, billed to its own organisation (EV-74). */
create function public.place_cohost_services_order(p_comp uuid, p_org uuid, p jsonb,
  p_method text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.services_cohost_check(p_comp, p_org, false);
  return public.place_services_order_of(p_comp, p_org, p, p_method);
end
$$;

/** A co-host cancels its own order still waiting (also after it left the event). */
create function public.cancel_cohost_services_order(p_comp uuid, p_org uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.services_cohost_check(p_comp, p_org, true);
  perform public.cancel_services_order_of(p_comp, p_org);
end
$$;

/** Back from the card checkout with a co-host's order: its event, for its own organisers. */
create function public.cohost_services_order_event(p_reference text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('competition', o.competition_id, 'host', o.host_org)
    from public.event_service_orders o
   where o.reference = upper(btrim(p_reference)) and o.host_org is not null
     and public.can_organise(o.host_org)
$$;

-- The lead host's way back stays its own orders only.
create or replace function public.event_services_order_event(p_reference text) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select o.competition_id from public.event_service_orders o
   where o.reference = upper(btrim(p_reference)) and o.host_org is null
     and public.confirms_results(o.competition_id)
$$;

-- --- The back office names the host each order bills ------------------------------------------

create or replace function public.event_services_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind,
               'module', s.module, 'is_on', s.is_on, 'basis', s.basis,
               'price_cents', s.price_cents, 'updated_at', s.updated_at)
               order by s.kind desc, s.id) from public.event_services s), '[]'),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
               'price_cents', k.price_cents, 'is_on', k.is_on,
               'items', coalesce((select jsonb_agg(i.service_id order by i.service_id)
                                    from public.event_service_package_items i
                                   where i.package_id = k.id), '[]')) order by k.name)
               from public.event_service_packages k), '[]'),
    'discounts', coalesce((select jsonb_agg(jsonb_build_object('organiser', d.organiser,
               'percent_bp', d.percent_bp) order by d.organiser)
               from public.event_service_discounts d), '[]'),
    'orders', coalesce((select jsonb_agg(public.event_service_order_json(o)
               || jsonb_build_object('event', c.name, 'organisation', g.name,
                    'cohost', o.host_org is not null)
               order by o.created_at desc)
               from public.event_service_orders o
               join public.competitions c on c.id = o.competition_id
               left join public.organisations g on g.id = o.organisation_id
              where o.status <> 'cancelled'), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name,
               'status', e.status, 'organisation', e.organisation, 'kind', e.kind,
               'sponsor', e.services_sponsor, 'priced', public.event_services_priced(e.id),
               'paid', exists (select 1 from public.event_service_orders o
                                where o.competition_id = e.id and o.host_org is null
                                  and o.status = 'paid'))
               order by e.created_at desc)
               from (select c.id, c.name, c.status, c.services_sponsor, c.created_at,
                            g.name as organisation, g.kind::text as kind
                       from public.competitions c
                       join public.organisations g on g.id = c.organisation_id
                      where not c.official and c.class_id is null
                      order by c.created_at desc limit 200) e), '[]'));
end
$$;

revoke all on function public.services_payer(uuid, uuid), public.services_kind_for(uuid, uuid),
  public.service_module_on_for(uuid, uuid, text), public.event_services_priced_for(uuid, uuid),
  public.event_services_discount_for(uuid, uuid),
  public.event_service_price_for(uuid, uuid, text), public.licence_item_for(uuid, uuid, text),
  public.services_monthly_allowed_for(uuid, uuid), public.service_taken_by(uuid, uuid, text),
  public.services_host_name(uuid, uuid), public.event_service_items_for(uuid, uuid),
  public.event_services_quote_for(uuid, uuid, jsonb), public.services_menu_of(uuid, uuid),
  public.place_services_order_of(uuid, uuid, jsonb, text),
  public.cancel_services_order_of(uuid, uuid),
  public.services_cohost_check(uuid, uuid, boolean),
  public.cohost_services_menu(uuid, uuid),
  public.place_cohost_services_order(uuid, uuid, jsonb, text),
  public.cancel_cohost_services_order(uuid, uuid), public.cohost_services_order_event(text)
  from public, anon, authenticated;
grant execute on function public.cohost_services_menu(uuid, uuid),
  public.place_cohost_services_order(uuid, uuid, jsonb, text),
  public.cancel_cohost_services_order(uuid, uuid), public.cohost_services_order_event(text)
  to authenticated;
