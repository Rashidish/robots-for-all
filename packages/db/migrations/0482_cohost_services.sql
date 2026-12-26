-- Event builder EV-PAY-c4 (docs/specs/event-builder.md EV-74, EV-47; owner 2026-12-21): on a
-- co-hosted event the host who switches on an event service pays for it: the lead host by
-- default, a co-host for what it adds. Each host has its own services order on the event, billed
-- to that host (event_service_orders.organisation_id is the host that pays), never taken from
-- ticket money.
--
-- * The price, the pricing switch, the discount, a foundation's licence menu and the monthly
--   invoice are worked out for the host that orders (the *_for functions below); the old
--   functions keep their names and give the lead host's answer, so nothing changes for an event
--   without co-hosts.
-- * Each item is switched on by one host only: an item in one host's live order (waiting or
--   paid) can't be chosen by another; the menu marks it 'taken'.
-- * A co-host's organiser orders, changes and cancels its own order from the co-hosts page
--   (cohost_services_menu, place_cohost_services_order, cancel_cohost_services_order); the lead
--   host can't order for it, and it can't order for the lead.
-- * The event opens only once the lead's services are paid (as before) and no joined co-host's
--   order is still waiting (unless it is on a foundation's monthly invoice). A co-host that leaves
--   or is removed has its waiting order cancelled; a paid one stays on its books.
-- The invoices themselves (prepay, terms, credit limit) come with EV-PAY-d.

-- --- One live order per host ------------------------------------------------------------------

drop index public.event_service_orders_live;
create unique index event_service_orders_live
  on public.event_service_orders (competition_id, organisation_id) nulls not distinct
  where status <> 'cancelled';

-- --- Worked out for the host that orders -----------------------------------------------------

/** The lead host of an event (null: our own event). Internal. */
create function public.event_lead_org(p_comp uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select c.organisation_id from public.competitions c where c.id = p_comp
$$;

/** The kind of organiser for prices and discounts: 'official' for our own events. Internal. */
create function public.services_kind_for(p_comp uuid, p_org uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select case when c.official then 'official'
              else (select o.kind::text from public.organisations o where o.id = p_org) end
    from public.competitions c where c.id = p_comp
$$;

/** Are p_org's services on this event priced (EV-48: never our own or class events)? Internal. */
create function public.event_services_priced_for(p_comp uuid, p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select not c.official and c.class_id is null and p_org is not null
                          and public.module_on('event_services_pricing', p_org)
                     from public.competitions c where c.id = p_comp), false)
$$;

/** The discount for p_org's kind of organiser, in basis points. Internal. */
create function public.event_services_discount_for(p_comp uuid, p_org uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select d.percent_bp from public.event_service_discounts d
                    where d.organiser = public.services_kind_for(p_comp, p_org)), 0)
$$;

/** How p_org's foundation licence covers one item (null: not a foundation). Internal. */
create function public.licence_item_for(p_comp uuid, p_org uuid, p_service text) returns text
language sql stable security definer
set search_path = ''
as $$
  select case when o.kind::text <> 'foundation' or c.official then null
              else coalesce((select i.basis from public.foundation_licence_items i
                              where i.organisation_id = o.id and i.service_id = p_service), 'none')
         end
    from public.competitions c
    join public.organisations o on o.id = p_org
   where c.id = p_comp
$$;

/** One item's price for p_org: its own price, else its kind's, else the list. Internal. */
create function public.event_service_price_for(p_comp uuid, p_org uuid, p_service text)
returns table (basis text, price_cents integer, source text)
language sql stable security definer
set search_path = ''
as $$
  select x.basis, x.price_cents, x.source
    from (
      select p.basis, p.price_cents, 'organisation' as source, 1 as rank
        from public.event_service_prices p
        join public.competitions c on c.id = p_comp
       where p.organisation_id = p_org and p.service_id = p_service and not c.official
      union all
      select p.basis, p.price_cents, 'kind', 2
        from public.event_service_prices p
       where p.service_id = p_service and p.organiser = public.services_kind_for(p_comp, p_org)
      union all
      select s.basis, s.price_cents, 'list', 3
        from public.event_services s where s.id = p_service
    ) x
   order by x.rank
   limit 1
$$;

/** May p_org's order go on its monthly invoice: a foundation with its licence in force. Internal. */
create function public.services_monthly_allowed_for(p_comp uuid, p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select not c.official and o.kind::text = 'foundation'
                          and exists (select 1 from public.foundation_licences l
                                       where l.organisation_id = o.id
                                         and l.starts_on <= current_date
                                         and (l.ends_on is null or l.ends_on >= current_date))
                     from public.competitions c
                     join public.organisations o on o.id = p_org
                    where c.id = p_comp), false)
$$;

/** The items in another host's live order on this event (each item has one host). Internal. */
create function public.services_taken_for(p_comp uuid, p_org uuid) returns text[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct l ->> 'id'), '{}')
    from public.event_service_orders o
    cross join lateral jsonb_array_elements(o.lines) l
   where o.competition_id = p_comp and o.status <> 'cancelled'
     and o.organisation_id is distinct from p_org
$$;

/** Items p_org may choose on this event, at its price; 'taken' when another host has it. */
create function public.event_service_items_for(p_comp uuid, p_org uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'module', s.module,
           'basis', case when l.v = 'included' then 'free' else pr.basis end,
           'price_cents', case when l.v = 'included' then null else pr.price_cents end,
           'price_from', pr.source,
           'licence', l.v,
           'taken', s.id = any (tk.ids),
           'allowed', s.is_on and (s.module is null or public.event_module_on(p_comp, s.module))
                      and coalesce(l.v, '') <> 'none' and not s.id = any (tk.ids))
           order by s.kind desc, s.id), '[]')
    from public.event_services s
    cross join (select public.services_taken_for(p_comp, p_org) as ids) tk
    cross join lateral (select public.licence_item_for(p_comp, p_org, s.id) as v) l
    cross join lateral (select * from public.event_service_price_for(p_comp, p_org, s.id)) pr
$$;

/** The quote as in 0387, for the host p_org; an item another host has can't be chosen. */
create function public.event_services_quote_for(p_comp uuid, p_org uuid, p jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_items text[];
  v_pkg public.event_service_packages;
  v_participants int := coalesce((p ->> 'participants')::int, 0);
  v_tickets int := coalesce((p ->> 'tickets')::int, 0);
  v_priced boolean := public.event_services_priced_for(p_comp, p_org);
  v_taken text[] := public.services_taken_for(p_comp, p_org);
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
    if v_id = any (v_taken) then
      raise exception '% is switched on by another host of this event', v_id
        using errcode = '22023';
    end if;
    v_licence := public.licence_item_for(p_comp, p_org, v_id);
    if not s.is_on or (s.module is not null and not public.event_module_on(p_comp, s.module))
       or v_licence = 'none' then
      raise exception '% is not included for this event', v_id using errcode = '22023';
    end if;
    select pr.basis, pr.price_cents into v_basis, v_unit
      from public.event_service_price_for(p_comp, p_org, v_id) pr;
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
  v_bp := case when v_priced then public.event_services_discount_for(p_comp, p_org) else 0 end;
  v_disc := floor(v_sub::numeric * v_bp / 10000)::int;
  return jsonb_build_object('priced', v_priced, 'lines', v_lines, 'package', v_pkg.id,
    'package_cents', case when v_priced then coalesce(v_pkg.price_cents, 0) else 0 end,
    'participants', v_participants, 'tickets', v_tickets,
    'subtotal_cents', v_sub, 'discount_bp', v_bp, 'discount_cents', v_disc,
    'total_cents', v_sub - v_disc, 'sponsor', v_sponsor,
    'to_pay_cents', case when v_sponsor is not null then 0 else v_sub - v_disc end);
end
$$;

-- --- The old names give the lead host's answer -------------------------------------------------

create or replace function public.event_services_priced(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.event_services_priced_for(p_comp, public.event_lead_org(p_comp))
$$;

create or replace function public.event_services_discount(p_comp uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select public.event_services_discount_for(p_comp, public.event_lead_org(p_comp))
$$;

create or replace function public.licence_item(p_comp uuid, p_service text) returns text
language sql stable security definer
set search_path = ''
as $$
  select public.licence_item_for(p_comp, public.event_lead_org(p_comp), p_service)
$$;

create or replace function public.event_service_price(p_comp uuid, p_service text)
returns table (basis text, price_cents integer, source text)
language sql stable security definer
set search_path = ''
as $$
  select * from public.event_service_price_for(p_comp, public.event_lead_org(p_comp), p_service)
$$;

create or replace function public.services_monthly_allowed(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.services_monthly_allowed_for(p_comp, public.event_lead_org(p_comp))
$$;

create or replace function public.event_service_items(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select public.event_service_items_for(p_comp, public.event_lead_org(p_comp))
$$;

create or replace function public.event_services_quote(p_comp uuid, p jsonb) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select public.event_services_quote_for(p_comp, public.event_lead_org(p_comp), p)
$$;

-- --- Orders, menus and cancelling, per host ---------------------------------------------------

/** The menu for host p_org on p_comp: its items, prices, packages and its own order. Internal. */
create function public.services_menu_for(p_comp uuid, p_org uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'priced', public.event_services_priced_for(p_comp, p_org),
    'organiser', public.services_kind_for(p_comp, p_org),
    'discount_bp', case when public.event_services_priced_for(p_comp, p_org)
                        then public.event_services_discount_for(p_comp, p_org) else 0 end,
    'sponsor', (select c.services_sponsor from public.competitions c where c.id = p_comp),
    'monthly', public.services_monthly_allowed_for(p_comp, p_org),
    'items', public.event_service_items_for(p_comp, p_org),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
                  'price_cents', k.price_cents,
                  'items', coalesce((select jsonb_agg(i.service_id order by i.service_id)
                                       from public.event_service_package_items i
                                      where i.package_id = k.id), '[]')) order by k.name)
                  from public.event_service_packages k where k.is_on), '[]'),
    'order', (select public.event_service_order_json(o) from public.event_service_orders o
               where o.competition_id = p_comp and o.status <> 'cancelled'
                 and o.organisation_id is not distinct from p_org))
$$;

/** Host p_org orders its services on p_comp (callers check who may). Internal. */
create function public.place_services_for(p_comp uuid, p_org uuid, p jsonb, p_method text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  q jsonb;
  o public.event_service_orders;
  v_method text;
begin
  -- One host at a time on an event, so two hosts can't take the same item at once.
  perform 1 from public.competitions c where c.id = p_comp for update;
  if exists (select 1 from public.event_service_orders x
              where x.competition_id = p_comp and x.status = 'paid'
                and x.organisation_id is not distinct from p_org) then
    raise exception 'this event''s services are paid already' using errcode = '22023';
  end if;
  q := public.event_services_quote_for(p_comp, p_org, p);
  v_method := case when (q ->> 'to_pay_cents')::int = 0 then 'none' else p_method end;
  if v_method is null or v_method not in ('none', 'invoice', 'card', 'monthly') then
    raise exception 'choose invoice or card' using errcode = '22023';
  end if;
  if v_method = 'monthly' and not public.services_monthly_allowed_for(p_comp, p_org) then
    raise exception 'only a foundation''s events go on its monthly invoice' using errcode = '22023';
  end if;
  update public.event_service_orders set status = 'cancelled'
   where competition_id = p_comp and status = 'awaiting_payment'
     and organisation_id is not distinct from p_org;
  insert into public.event_service_orders (reference, competition_id, organisation_id, package_id,
    lines, participants, tickets, package_cents, subtotal_cents, discount_cents, total_cents,
    method, status, sponsor, ordered_by, paid_at)
  values (public.new_services_reference(), p_comp, p_org, q ->> 'package', q -> 'lines',
    (q ->> 'participants')::int, (q ->> 'tickets')::int, (q ->> 'package_cents')::int,
    (q ->> 'subtotal_cents')::int, (q ->> 'discount_cents')::int, (q ->> 'total_cents')::int,
    v_method, case when v_method = 'none' then 'paid' else 'awaiting_payment' end,
    q ->> 'sponsor', public.current_adult(), case when v_method = 'none' then now() end)
  returning * into o;
  perform public.write_audit('events.services_order', 'competition:' || p_comp, null,
    jsonb_build_object('reference', o.reference, 'total_cents', o.total_cents,
      'method', o.method, 'items', jsonb_array_length(o.lines),
      'host', case when p_org is distinct from public.event_lead_org(p_comp) then p_org end),
    null);
  return public.event_service_order_json(o);
end
$$;

create or replace function public.event_services_menu(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  return public.services_menu_for(p_comp, public.event_lead_org(p_comp));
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
  return public.place_services_for(p_comp, public.event_lead_org(p_comp), p, p_method);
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
  update public.event_service_orders set status = 'cancelled'
   where competition_id = p_comp and status = 'awaiting_payment'
     and organisation_id is not distinct from public.event_lead_org(p_comp);
  if not found then raise exception 'no order is waiting' using errcode = '22023'; end if;
  perform public.write_audit('events.services_cancel', 'competition:' || p_comp, null, null, null);
end
$$;

/** May the signed-in adult act for co-host p_org's services on p_comp (joined: to order)? */
create function public.cohost_services_may(p_comp uuid, p_org uuid, p_to_order boolean)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_org is not null and p_org is distinct from public.event_lead_org(p_comp)
     and public.can_organise(p_org)
     and (public.is_cohost(p_comp, p_org)
          or (not p_to_order and exists (
                select 1 from public.event_service_orders o
                 where o.competition_id = p_comp and o.organisation_id = p_org
                   and o.status <> 'cancelled')))
$$;

/** A co-host's services menu on p_comp, for its own organisers (a co-host that left: its order). */
create function public.cohost_services_menu(p_comp uuid, p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.cohost_services_may(p_comp, p_org, false) then
    raise exception 'only the co-host''s organisers order its event services'
      using errcode = '42501';
  end if;
  return public.services_menu_for(p_comp, p_org)
    || jsonb_build_object('host', jsonb_build_object('organisation', p_org,
         'name', (select o.name from public.organisations o where o.id = p_org),
         'joined', public.is_cohost(p_comp, p_org)));
end
$$;

/** A joined co-host orders the services it adds to p_comp, on its own bill (EV-74). */
create function public.place_cohost_services_order(p_comp uuid, p_org uuid, p jsonb,
  p_method text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.cohost_services_may(p_comp, p_org, true) then
    raise exception 'only the co-host''s organisers order its event services'
      using errcode = '42501';
  end if;
  return public.place_services_for(p_comp, p_org, p, p_method);
end
$$;

/** A co-host cancels its own order still waiting for payment. */
create function public.cancel_cohost_services_order(p_comp uuid, p_org uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.cohost_services_may(p_comp, p_org, false) then
    raise exception 'only the co-host''s organisers order its event services'
      using errcode = '42501';
  end if;
  update public.event_service_orders set status = 'cancelled'
   where competition_id = p_comp and organisation_id = p_org and status = 'awaiting_payment';
  if not found then raise exception 'no order is waiting' using errcode = '22023'; end if;
  perform public.write_audit('events.services_cancel', 'competition:' || p_comp, null,
    jsonb_build_object('host', p_org), null);
end
$$;

/**
 * Back from the card checkout (/competitions/services/#S-…): the order's event and its host (null
 * for the lead host), for that host's organisers; null for anyone else.
 */
create function public.event_services_order_place(p_reference text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('competition', o.competition_id,
           'host', case when o.organisation_id is distinct from c.organisation_id
                        then o.organisation_id end)
    from public.event_service_orders o
    join public.competitions c on c.id = o.competition_id
   where o.reference = upper(btrim(p_reference))
     and case when o.organisation_id is not distinct from c.organisation_id
              then public.confirms_results(o.competition_id)
              else public.cohost_services_may(o.competition_id, o.organisation_id, false) end
$$;

-- --- Opening the event, and a co-host that leaves ----------------------------------------------

/**
 * An event opens once the lead's services are paid (or on a foundation's monthly invoice, 0308),
 * and while no joined co-host's order is still waiting for payment.
 */
create or replace function public.event_services_open_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status <> 'open') then
    if public.event_services_priced(new.id)
       and not exists (select 1 from public.event_service_orders o
                        where o.competition_id = new.id
                          and o.organisation_id is not distinct from new.organisation_id
                          and (o.status = 'paid'
                               or (o.status = 'awaiting_payment' and o.method = 'monthly'
                                   and public.services_monthly_allowed(new.id)))) then
      raise exception 'order and pay for the event''s services before it opens'
        using errcode = '22023';
    end if;
    if exists (select 1 from public.event_service_orders o
                where o.competition_id = new.id and o.status = 'awaiting_payment'
                  and o.organisation_id is distinct from new.organisation_id
                  and public.is_cohost(new.id, o.organisation_id)
                  and not (o.method = 'monthly'
                           and public.services_monthly_allowed_for(new.id, o.organisation_id)))
    then
      raise exception 'a co-host''s event services are still waiting for payment'
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;

/** A co-host that leaves or is removed: its order still waiting is cancelled (a paid one stays). */
create function public.cohost_services_on_leave() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if old.status = 'joined' and new.status <> 'joined' and old.organisation_id is not null then
    update public.event_service_orders set status = 'cancelled'
     where competition_id = old.competition_id and organisation_id = old.organisation_id
       and status = 'awaiting_payment';
    if found then
      perform public.write_audit('events.services_cancel', 'competition:' || old.competition_id,
        null, jsonb_build_object('host', old.organisation_id, 'cohost', new.status), null);
    end if;
  end if;
  return new;
end
$$;
create trigger event_cohosts_services_leave after update of status on public.event_cohosts
  for each row execute function public.cohost_services_on_leave();

revoke all on function public.event_lead_org(uuid), public.services_kind_for(uuid, uuid),
  public.event_services_priced_for(uuid, uuid), public.event_services_discount_for(uuid, uuid),
  public.licence_item_for(uuid, uuid, text), public.event_service_price_for(uuid, uuid, text),
  public.services_monthly_allowed_for(uuid, uuid), public.services_taken_for(uuid, uuid),
  public.event_service_items_for(uuid, uuid), public.event_services_quote_for(uuid, uuid, jsonb),
  public.services_menu_for(uuid, uuid), public.place_services_for(uuid, uuid, jsonb, text),
  public.cohost_services_may(uuid, uuid, boolean), public.cohost_services_menu(uuid, uuid),
  public.place_cohost_services_order(uuid, uuid, jsonb, text),
  public.cancel_cohost_services_order(uuid, uuid), public.event_services_order_place(text),
  public.cohost_services_on_leave()
  from public, anon, authenticated;
grant execute on function public.cohost_services_menu(uuid, uuid),
  public.place_cohost_services_order(uuid, uuid, jsonb, text),
  public.cancel_cohost_services_order(uuid, uuid), public.event_services_order_place(text)
  to authenticated;
