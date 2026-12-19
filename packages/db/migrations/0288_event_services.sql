-- Event builder EV-j part 1 (docs/specs/event-builder.md EV-47, EV-48, EV-50): the event modules
-- and event services as a priced menu.
--
-- EV-50: five modules, mirroring the register in packages/modules/src/modules.ts, each on or off
-- for the platform, per kind of organiser and per organisation: event_checkin_qr (scanning and
-- printed passes at the desk, self check-in), event_tickets (ticket types and orders),
-- event_door_sales (needs tickets), event_booking_fee (our fee on paid tickets; off: none is
-- added) and event_services_pricing (off for every kind of organisation until the owner sets the
-- prices). The server checks them as rows are written, so no screen can get round them.
--
-- EV-47: every event function is an item with its own switch and price in the back office: the
-- services (QR check-in, tickets, door sales, the big screen) and every block in the library
-- (packages/events/src/services.ts holds the same list; a test checks it). A price is free, per
-- event, per participant or per ticket sold; prices start empty (free) for the owner to set.
-- Packages group items for one price; a discount (basis points) is set per kind of organiser;
-- a competition manager can mark an event as paid for by a sponsor. The organiser chooses the
-- items, sees the total worked out here, and orders: by invoice (paid by EFT, marked paid in the
-- back office) or by card (the shop service's checkout comes with EV-j3). While pricing is on for
-- an organiser, their event opens only once its services are paid, free or paid for by a sponsor.
-- EV-48: our own events and class events are never priced.

-- --- The modules (EV-50) ----------------------------------------------------------------------

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_checkin_qr', 'competitions', 'addon', null, '{competitions}', null, null, false, null),
  ('event_tickets', 'competitions', 'addon', null, '{competitions}', null, null, false, null),
  ('event_door_sales', 'competitions', 'addon', null, '{event_tickets}', null, null, false, null),
  ('event_booking_fee', 'competitions', 'addon', null, '{event_tickets}', null, null, false, null),
  ('event_services_pricing', 'competitions', 'addon', null, '{competitions}', null, null, false,
   null);
insert into public.module_kind_defaults (module, kind, is_on)
select m, k, m <> 'event_services_pricing'
  from unnest(array['event_checkin_qr', 'event_tickets', 'event_door_sales', 'event_booking_fee',
                    'event_services_pricing']) as m
 cross join unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values
  ('event_checkin_qr'), ('event_tickets'), ('event_door_sales'), ('event_booking_fee'),
  ('event_services_pricing');

/** Is an event module on for this event's organisation (our own events: no organisation)? */
create function public.event_module_on(p_comp uuid, p_module text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_on(p_module, (select c.organisation_id from public.competitions c
                                      where c.id = p_comp))
$$;

create function public.event_module_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_module text;
begin
  if tg_table_name = 'ticket_types' then
    v_module := 'event_tickets';
  elsif tg_table_name = 'ticket_orders' then
    v_module := case when new.door_by is not null then 'event_door_sales' else 'event_tickets' end;
  elsif tg_table_name = 'event_pass_scans' then
    if new.method = 'door' then return new; end if;
    v_module := 'event_checkin_qr';
  end if;
  if not public.event_module_on(new.competition_id, v_module) then
    raise exception '% is switched off for this event', replace(v_module, '_', ' ')
      using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger ticket_types_module before insert on public.ticket_types
  for each row execute function public.event_module_guard();
create trigger ticket_orders_module before insert on public.ticket_orders
  for each row execute function public.event_module_guard();
create trigger event_pass_scans_module before insert on public.event_pass_scans
  for each row execute function public.event_module_guard();

/** The booking fee on one paid ticket of p_cents (EV-46); none while event_booking_fee is off. */
create or replace function public.ticket_fee(p_comp uuid, p_cents integer) returns integer
language sql stable security definer
set search_path = ''
as $$
  select case when p_cents <= 0 or not public.event_module_on(p_comp, 'event_booking_fee') then 0
    else coalesce((
      select f.fixed_cents + round(p_cents * f.percent_bp / 10000.0)::int
        from public.ticket_fees f where f.organiser = public.ticket_organiser(p_comp)), 0) end
$$;

-- --- The price list (EV-47) -------------------------------------------------------------------

create table public.event_services (
  id text primary key check (id ~ '^[a-z][a-z_]{1,39}$'),
  kind text not null check (kind in ('service', 'block')),
  module text references public.modules (id),
  -- Offered to organisers at all (its own switch).
  is_on boolean not null default true,
  basis text not null default 'free'
    check (basis in ('free', 'per_event', 'per_participant', 'per_ticket')),
  price_cents integer check (price_cents between 0 and 100000000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((basis = 'free') = (price_cents is null))
);
alter table public.event_services enable row level security;
revoke all on public.event_services from public, anon, authenticated;

insert into public.event_services (id, kind, module) values
  ('qr_check_in', 'service', 'event_checkin_qr'),
  ('tickets', 'service', 'event_tickets'),
  ('door_sales', 'service', 'event_door_sales'),
  ('big_screen', 'service', null),
  ('registration', 'block', null), ('simulator_entries', 'block', null),
  ('check_in', 'block', null), ('inspection', 'block', null), ('timed_run', 'block', null),
  ('rubric', 'block', null), ('match_play', 'block', null), ('awards', 'block', null),
  ('certificates', 'block', null), ('categories', 'block', null), ('consents', 'block', null),
  ('round_timer', 'block', null), ('mission_sheet', 'block', null), ('field_draw', 'block', null),
  ('accreditation', 'block', null), ('practice', 'block', null), ('boards', 'block', null),
  ('qualifying', 'block', null), ('knockout_score', 'block', null), ('branding', 'block', null),
  ('exports', 'block', null);

create table public.event_service_packages (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{1,39}$'),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  price_cents integer check (price_cents between 0 and 100000000),
  is_on boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create table public.event_service_package_items (
  package_id text not null references public.event_service_packages (id) on delete cascade,
  service_id text not null references public.event_services (id) on delete cascade,
  primary key (package_id, service_id)
);
create table public.event_service_discounts (
  organiser text primary key
    check (organiser in ('school', 'club', 'family', 'foundation', 'organiser')),
  percent_bp integer not null check (percent_bp between 0 and 10000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.event_service_packages enable row level security;
alter table public.event_service_package_items enable row level security;
alter table public.event_service_discounts enable row level security;
revoke all on public.event_service_packages, public.event_service_package_items,
  public.event_service_discounts from public, anon, authenticated;

-- A sponsor pays for this event's services (a competition manager sets it, EV-47).
alter table public.competitions
  add column services_sponsor text check (char_length(btrim(services_sponsor)) between 2 and 80);

create table public.event_service_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^S-[0-9]{4}-[A-HJ-NP-Z2-9]{6}$'),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  organisation_id uuid references public.organisations (id) on delete set null,
  package_id text references public.event_service_packages (id) on delete set null,
  -- The items as priced when ordered: [{id, basis, unit_cents, cents, included}].
  lines jsonb not null check (jsonb_typeof(lines) = 'array'),
  participants integer not null check (participants between 0 and 100000),
  tickets integer not null check (tickets between 0 and 100000),
  package_cents integer not null check (package_cents >= 0),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  discount_cents integer not null check (discount_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  -- none: nothing to pay (free, or a sponsor pays); invoice: paid by EFT; card: the shop service.
  method text not null check (method in ('none', 'invoice', 'card')),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'paid', 'cancelled')),
  sponsor text,
  ordered_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  check (subtotal_cents - discount_cents = total_cents),
  check ((method = 'none') = (total_cents = 0 or sponsor is not null)),
  check ((status = 'paid') = (paid_at is not null))
);
create unique index event_service_orders_live on public.event_service_orders (competition_id)
  where status <> 'cancelled';
alter table public.event_service_orders enable row level security;
revoke all on public.event_service_orders from public, anon, authenticated;

create function public.new_services_reference() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_ref text;
begin
  loop
    v_ref := 'S-' || to_char(now() at time zone 'Africa/Johannesburg', 'YYYY') || '-';
    for i in 1..6 loop
      v_ref := v_ref || substr(v_letters, 1 + floor(random() * length(v_letters))::int, 1);
    end loop;
    exit when not exists (select 1 from public.event_service_orders o where o.reference = v_ref);
  end loop;
  return v_ref;
end
$$;

-- --- Who pays -----------------------------------------------------------------------------

/**
 * Are this event's services priced? Only for an organisation with event_services_pricing on, and
 * never for our own events or class events (EV-48).
 */
create function public.event_services_priced(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select not c.official and c.class_id is null and c.organisation_id is not null
                          and public.module_on('event_services_pricing', c.organisation_id)
                     from public.competitions c where c.id = p_comp), false)
$$;

/** The discount for this event's kind of organiser, in basis points. */
create function public.event_services_discount(p_comp uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select d.percent_bp from public.event_service_discounts d
                    where d.organiser = public.ticket_organiser(p_comp)), 0)
$$;

/** Items an organiser may choose: switched on, and their module on for the organisation. */
create function public.event_service_items(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'module', s.module,
           'basis', s.basis, 'price_cents', s.price_cents,
           'allowed', s.is_on and (s.module is null or public.event_module_on(p_comp, s.module)))
           order by s.kind desc, s.id), '[]')
    from public.event_services s
$$;

/**
 * The total for the chosen items, worked out here as in packages/events/src/services.ts: items in
 * the package cost nothing on their own; the discount comes off the rest and the package; nothing
 * is priced while pricing is off for the event; a sponsor's event costs the organiser nothing.
 */
create function public.event_services_quote(p_comp uuid, p jsonb) returns jsonb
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
  v_in boolean;
  v_cents int;
  v_id text;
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
    if not s.is_on or (s.module is not null and not public.event_module_on(p_comp, s.module)) then
      raise exception '% is not included for this event', v_id using errcode = '22023';
    end if;
    v_in := v_pkg.id is not null and exists (select 1 from public.event_service_package_items i
                                              where i.package_id = v_pkg.id and i.service_id = v_id);
    v_cents := case when not v_priced or v_in or s.basis = 'free' then 0
                    when s.basis = 'per_event' then s.price_cents
                    when s.basis = 'per_participant' then s.price_cents * v_participants
                    else s.price_cents * v_tickets end;
    v_sub := v_sub + v_cents;
    v_lines := v_lines || jsonb_build_object('id', v_id, 'basis', s.basis,
      'unit_cents', s.price_cents, 'cents', v_cents, 'included', v_in);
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

create function public.event_service_order_json(o public.event_service_orders) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object('reference', o.reference, 'package', o.package_id, 'lines', o.lines,
    'participants', o.participants, 'tickets', o.tickets, 'package_cents', o.package_cents,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents,
    'total_cents', o.total_cents, 'method', o.method, 'status', o.status, 'sponsor', o.sponsor,
    'created_at', o.created_at, 'paid_at', o.paid_at)
$$;

/** The organiser's services menu for an event: what may be chosen, prices, packages, the order. */
create function public.event_services_menu(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'priced', public.event_services_priced(p_comp),
    'organiser', public.ticket_organiser(p_comp),
    'discount_bp', case when public.event_services_priced(p_comp)
                        then public.event_services_discount(p_comp) else 0 end,
    'sponsor', (select c.services_sponsor from public.competitions c where c.id = p_comp),
    'items', public.event_service_items(p_comp),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
                  'price_cents', k.price_cents,
                  'items', coalesce((select jsonb_agg(i.service_id order by i.service_id)
                                       from public.event_service_package_items i
                                      where i.package_id = k.id), '[]')) order by k.name)
                  from public.event_service_packages k where k.is_on), '[]'),
    'order', (select public.event_service_order_json(o) from public.event_service_orders o
               where o.competition_id = p_comp and o.status <> 'cancelled'));
end
$$;

/**
 * The organiser orders the event's services (EV-47): the total is worked out here. Nothing to
 * pay (free, or a sponsor pays) is paid at once; otherwise by invoice or card. A new order
 * replaces one still waiting for payment; a paid order stays.
 */
create function public.place_event_services_order(p_comp uuid, p jsonb, p_method text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  q jsonb;
  o public.event_service_orders;
  v_method text;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  if exists (select 1 from public.event_service_orders x
              where x.competition_id = p_comp and x.status = 'paid') then
    raise exception 'this event''s services are paid already' using errcode = '22023';
  end if;
  q := public.event_services_quote(p_comp, p);
  v_method := case when (q ->> 'to_pay_cents')::int = 0 then 'none' else p_method end;
  if v_method not in ('none', 'invoice', 'card') then
    raise exception 'choose invoice or card' using errcode = '22023';
  end if;
  update public.event_service_orders set status = 'cancelled'
   where competition_id = p_comp and status = 'awaiting_payment';
  insert into public.event_service_orders (reference, competition_id, organisation_id, package_id,
    lines, participants, tickets, package_cents, subtotal_cents, discount_cents, total_cents,
    method, status, sponsor, ordered_by, paid_at)
  select public.new_services_reference(), p_comp, c.organisation_id, q ->> 'package', q -> 'lines',
    (q ->> 'participants')::int, (q ->> 'tickets')::int, (q ->> 'package_cents')::int,
    (q ->> 'subtotal_cents')::int, (q ->> 'discount_cents')::int, (q ->> 'total_cents')::int,
    v_method, case when v_method = 'none' then 'paid' else 'awaiting_payment' end,
    q ->> 'sponsor', public.current_adult(), case when v_method = 'none' then now() end
    from public.competitions c where c.id = p_comp
  returning * into o;
  perform public.write_audit('events.services_order', 'competition:' || p_comp, null,
    jsonb_build_object('reference', o.reference, 'total_cents', o.total_cents,
      'method', o.method, 'items', jsonb_array_length(o.lines)), null);
  return public.event_service_order_json(o);
end
$$;

/** The organiser cancels an order still waiting for payment. */
create function public.cancel_event_services_order(p_comp uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  update public.event_service_orders set status = 'cancelled'
   where competition_id = p_comp and status = 'awaiting_payment';
  if not found then raise exception 'no order is waiting' using errcode = '22023'; end if;
  perform public.write_audit('events.services_cancel', 'competition:' || p_comp, null, null, null);
end
$$;

/** While pricing is on, an organiser's event opens only once its services are paid for. */
create function public.event_services_open_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status <> 'open')
     and public.event_services_priced(new.id)
     and not exists (select 1 from public.event_service_orders o
                      where o.competition_id = new.id and o.status = 'paid') then
    raise exception 'order and pay for the event''s services before it opens'
      using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger competitions_services_open after insert or update of status on public.competitions
  for each row execute function public.event_services_open_guard();

-- --- The back office (EV-47) ----------------------------------------------------------------

create function public.event_services_back_office() returns jsonb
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
               || jsonb_build_object('event', c.name, 'organisation', g.name)
               order by o.created_at desc)
               from public.event_service_orders o
               join public.competitions c on c.id = o.competition_id
               left join public.organisations g on g.id = o.organisation_id
              where o.status <> 'cancelled'), '[]'));
end
$$;

/** The owner switches an item on or off and sets its price (null basis: free). */
create function public.set_event_service(p_id text, p_on boolean, p_basis text, p_cents int)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets event service prices' using errcode = '42501';
  end if;
  update public.event_services
     set is_on = p_on, basis = coalesce(p_basis, 'free'),
         price_cents = case when coalesce(p_basis, 'free') = 'free' then null else p_cents end,
         updated_by = public.current_adult(), updated_at = now()
   where id = p_id;
  if not found then raise exception 'no such item' using errcode = '22023'; end if;
  perform public.write_audit('events.service_price', 'event_service:' || p_id, null,
    jsonb_build_object('on', p_on, 'basis', p_basis, 'price_cents', p_cents), null);
end
$$;

/** The owner saves a package: its name, price, items and whether it is offered. */
create function public.save_event_service_package(p_id text, p_name text, p_cents int,
  p_items text[], p_on boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets event service packages' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(coalesce(p_items, '{}')) x
              where not exists (select 1 from public.event_services s where s.id = x)) then
    raise exception 'no such item in the package' using errcode = '22023';
  end if;
  insert into public.event_service_packages (id, name, price_cents, is_on, updated_by)
  values (p_id, btrim(p_name), p_cents, coalesce(p_on, false), public.current_adult())
  on conflict (id) do update set name = excluded.name, price_cents = excluded.price_cents,
    is_on = excluded.is_on, updated_by = excluded.updated_by, updated_at = now();
  delete from public.event_service_package_items where package_id = p_id;
  insert into public.event_service_package_items (package_id, service_id)
  select p_id, x from unnest(coalesce(p_items, '{}')) x group by x;
  perform public.write_audit('events.service_package', 'event_service_package:' || p_id, null,
    jsonb_build_object('price_cents', p_cents, 'items', p_items, 'on', p_on), null);
end
$$;

/** The owner sets the discount for a kind of organiser (null removes it). */
create function public.set_event_service_discount(p_organiser text, p_bp int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets discounts' using errcode = '42501';
  end if;
  if p_bp is null then
    delete from public.event_service_discounts where organiser = p_organiser;
  else
    insert into public.event_service_discounts (organiser, percent_bp, updated_by)
    values (p_organiser, p_bp, public.current_adult())
    on conflict (organiser) do update set percent_bp = excluded.percent_bp,
      updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform public.write_audit('events.service_discount', 'event_service_discount:' || p_organiser,
    null, jsonb_build_object('percent_bp', p_bp), null);
end
$$;

/** A competition manager marks an event's services as paid for by a sponsor (null: not). */
create function public.set_event_services_sponsor(p_comp uuid, p_sponsor text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager' using errcode = '42501';
  end if;
  update public.competitions set services_sponsor = nullif(btrim(coalesce(p_sponsor, '')), '')
   where id = p_comp;
  if not found then raise exception 'no such event' using errcode = '22023'; end if;
  perform public.write_audit('events.services_sponsor', 'competition:' || p_comp, null,
    jsonb_build_object('sponsor', p_sponsor), null);
end
$$;

/** The owner or a competition manager marks an invoice for services paid (money received). */
create function public.mark_event_services_paid(p_reference text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.event_service_orders;
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  update public.event_service_orders set status = 'paid', paid_at = now()
   where reference = upper(btrim(p_reference)) and status = 'awaiting_payment'
     and method = 'invoice'
  returning * into o;
  if o.id is null then raise exception 'no invoice waiting with that reference' using errcode = '22023'; end if;
  perform public.write_audit('events.services_paid', 'event_service_order:' || o.reference, null,
    jsonb_build_object('total_cents', o.total_cents), null);
end
$$;

revoke all on function public.event_module_on(uuid, text), public.event_module_guard(),
  public.new_services_reference(), public.event_services_priced(uuid),
  public.event_services_discount(uuid), public.event_service_items(uuid),
  public.event_services_quote(uuid, jsonb),
  public.event_service_order_json(public.event_service_orders),
  public.event_services_menu(uuid), public.place_event_services_order(uuid, jsonb, text),
  public.cancel_event_services_order(uuid), public.event_services_open_guard(),
  public.event_services_back_office(), public.set_event_service(text, boolean, text, int),
  public.save_event_service_package(text, text, int, text[], boolean),
  public.set_event_service_discount(text, int), public.set_event_services_sponsor(uuid, text),
  public.mark_event_services_paid(text)
  from public, anon, authenticated;
grant execute on function public.event_services_quote(uuid, jsonb),
  public.event_services_menu(uuid), public.place_event_services_order(uuid, jsonb, text),
  public.cancel_event_services_order(uuid), public.event_services_back_office(),
  public.set_event_service(text, boolean, text, int),
  public.save_event_service_package(text, text, int, text[], boolean),
  public.set_event_service_discount(text, int), public.set_event_services_sponsor(uuid, text),
  public.mark_event_services_paid(text)
  to authenticated;
