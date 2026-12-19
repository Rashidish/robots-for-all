-- Event builder EV-i part 1 (docs/specs/event-builder.md EV-39, EV-41, EV-42, EV-46, EV-48):
-- tickets. Each event can have ticket types: free, paid (with an early-bird price and a last day
-- for sales), complimentary (given by the organiser) and sponsored (sponsors pay for seats that
-- the organiser gives to someone who can't pay). A paid type can also be booked by invoice (a
-- teacher books seats for a school paying by EFT or purchase order; the organiser marks the money
-- received). Each type has its capacity, a sold-out state and a waiting list that offers freed
-- seats in turn. Every ticket is an event pass (EV-33): one pass per seat.
--
-- Money (EV-42): paid tickets go through the shop service (apps/shop), the only holder of payment
-- keys; the database decides what an order costs and the shop service records the provider's
-- verified result. Our own (official) events: the money comes to Robots For All, and they are
-- free unless the back office lets an event charge (EV-48). Outside organisers' events (event
-- organisers and foundations): the money goes straight to the organiser's own provider account,
-- linked in the back office; our booking fee comes off by split payment, or is invoiced monthly
-- where the provider can't split (EV-46). Schools', clubs', families' and class events stay free
-- (CLAUDE.md §2.6).
--
-- Legal switches (lawyer review §3.9): event_payments (paid tickets and door sales) and
-- event_payments_external (outside organisers selling paid tickets). Free and complimentary
-- tickets need neither.
--
-- Buyers are adults: in the app (signed in) or on the public page with a name and an email address
-- only, after saying they are 18 or older. An order made without an account is opened by its
-- reference and a secret token (the link the buyer keeps); its tickets join the buyer's account
-- once they sign in with that email.

insert into public.legal_switches (key, about, review_ref) values
  ('event_payments',
   'Events: paid tickets, group bookings by invoice, sponsored tickets and door sales on our own events, through the payment provider''s hosted checkout (event builder EV-39 to EV-46).',
   'Event tickets, door sales and booking fees (§3.9)'),
  ('event_payments_external',
   'Events: outside organisers and foundations selling paid tickets, with the money going straight to their own provider account and our booking fee by split payment or monthly invoice (EV-42, EV-46).',
   'Event tickets, door sales and booking fees (§3.9)');

-- --- Settings -------------------------------------------------------------------------------

/**
 * Booking fees per kind of organiser (EV-46), set in the back office: a fixed amount and/or a
 * percentage (basis points) per paid ticket. No row means no fee. 'official' is our own events.
 */
create table public.ticket_fees (
  organiser text primary key
    check (organiser in ('official', 'organiser', 'foundation', 'school', 'club', 'family')),
  fixed_cents integer not null default 0 check (fixed_cents between 0 and 100000),
  percent_bp integer not null default 0 check (percent_bp between 0 and 5000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.ticket_fees enable row level security;
revoke all on public.ticket_fees from public, anon, authenticated;

/**
 * An outside organiser's own payment account at the provider (EV-42), linked in the back office.
 * can_split: the provider takes our fee off before the money lands; otherwise we invoice monthly.
 */
create table public.organiser_pay_accounts (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  provider text not null check (provider ~ '^[a-z0-9_]{2,30}$'),
  account_ref text not null check (char_length(account_ref) between 4 and 200),
  can_split boolean not null default false,
  linked_at timestamptz not null default now(),
  linked_by uuid references auth.users (id) on delete set null
);
alter table public.organiser_pay_accounts enable row level security;
revoke all on public.organiser_pay_accounts from public, anon, authenticated;

alter table public.competitions
  -- EV-48: our own events are free unless the back office lets one charge.
  add column charges_allowed boolean not null default false,
  -- EV-46: who pays the booking fee on this event's paid tickets.
  add column fee_paid_by text not null default 'buyer' check (fee_paid_by in ('buyer', 'organiser'));

-- --- Ticket types, orders, tickets ------------------------------------------------------------

create table public.ticket_types (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  kind text not null check (kind in ('free', 'paid', 'complimentary')),
  price_cents integer not null default 0 check (price_cents between 0 and 10000000),
  early_price_cents integer check (early_price_cents between 0 and 10000000),
  early_until timestamptz,
  sales_end timestamptz,
  capacity integer not null check (capacity between 1 and 100000),
  max_per_order integer not null default 10 check (max_per_order between 1 and 500),
  allow_invoice boolean not null default false,
  sponsorable boolean not null default false,
  -- How long a freed seat offered from the waiting list is held for the next person (organiser).
  offer_hours integer not null default 24 check (offer_hours between 1 and 168),
  open boolean not null default true,
  created_at timestamptz not null default now(),
  check ((kind = 'paid') = (price_cents > 0)),
  check (kind = 'paid' or (early_price_cents is null and not allow_invoice and not sponsorable)),
  check ((early_price_cents is null) = (early_until is null)),
  check (early_price_cents is null or early_price_cents < price_cents)
);
create index ticket_types_competition on public.ticket_types (competition_id);
alter table public.ticket_types enable row level security;
revoke all on public.ticket_types from public, anon, authenticated;

create table public.ticket_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^T-[0-9]{4}-[A-HJ-NP-Z2-9]{6}$'),
  token text not null default public.random_token(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  ticket_type_id uuid not null references public.ticket_types (id) on delete cascade,
  buyer_user uuid references auth.users (id) on delete set null,
  buyer_name text not null check (char_length(btrim(buyer_name)) between 2 and 80),
  buyer_email text not null check (buyer_email ~ '^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$'),
  seats integer not null check (seats between 1 and 500),
  unit_cents integer not null check (unit_cents >= 0),
  fee_cents integer not null default 0 check (fee_cents >= 0),
  total_cents integer not null check (total_cents >= 0),
  -- free | card | invoice | complimentary | sponsored (a seat given from the sponsored pool)
  pay_method text not null
    check (pay_method in ('free', 'card', 'invoice', 'complimentary', 'sponsored')),
  -- A sponsor's order pays for seats in the pool; it makes no tickets itself.
  sponsor boolean not null default false,
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'paid', 'cancelled')),
  -- Where the money goes: null is Robots For All; otherwise the organiser's account (EV-42).
  payee_org uuid references public.organisations (id) on delete set null,
  fee_by text not null default 'none' check (fee_by in ('none', 'split', 'invoice', 'ours')),
  waitlist_id uuid,
  created_at timestamptz not null default now(),
  -- A card order holds its seats until then (an invoice holds them until marked or cancelled).
  expires_at timestamptz,
  paid_at timestamptz,
  check (pay_method in ('card', 'invoice') = (total_cents > 0)),
  check (not sponsor or pay_method in ('card', 'invoice'))
);
create index ticket_orders_competition on public.ticket_orders (competition_id, status);
create index ticket_orders_type on public.ticket_orders (ticket_type_id);
create index ticket_orders_buyer on public.ticket_orders (buyer_user);
create index ticket_orders_email on public.ticket_orders (lower(buyer_email));
alter table public.ticket_orders enable row level security;
revoke all on public.ticket_orders from public, anon, authenticated;

create table public.ticket_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.ticket_orders (id) on delete cascade,
  provider text not null check (provider ~ '^[a-z0-9_]{2,30}$'),
  provider_ref text not null check (char_length(provider_ref) between 4 and 200),
  amount_cents integer not null check (amount_cents > 0),
  status public.payment_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)
);
create index ticket_payments_order on public.ticket_payments (order_id);
alter table public.ticket_payments enable row level security;
revoke all on public.ticket_payments from public, anon, authenticated;

-- Ticket passes: a pass of kind 'ticket', held by the buyer's account once known.
do $$
declare r record;
begin
  for r in select conname from pg_constraint
            where conrelid = 'public.event_passes'::regclass and contype = 'c'
              and (pg_get_constraintdef(oid) like '%''staff''%') loop
    execute format('alter table public.event_passes drop constraint %I', r.conname);
  end loop;
end
$$;
alter table public.event_passes
  add constraint event_passes_kind check (kind in ('team', 'staff', 'ticket')),
  add constraint event_passes_staff_user check (kind <> 'staff' or user_id is not null),
  add constraint event_passes_team_user check (kind <> 'team' or user_id is null);
drop index public.event_passes_staff;
create unique index event_passes_staff on public.event_passes (competition_id, user_id)
  where cancelled_at is null and kind = 'staff';

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.ticket_orders (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  pass_id uuid not null unique references public.event_passes (id) on delete cascade,
  seat integer not null check (seat between 1 and 500),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (order_id, seat)
);
create index tickets_competition on public.tickets (competition_id);
alter table public.tickets enable row level security;
revoke all on public.tickets from public, anon, authenticated;

create table public.ticket_waitlist (
  id uuid primary key default gen_random_uuid(),
  ticket_type_id uuid not null references public.ticket_types (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  email text not null check (email ~ '^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$'),
  user_id uuid references auth.users (id) on delete set null,
  seats integer not null check (seats between 1 and 500),
  token text not null default public.random_token(),
  created_at timestamptz not null default now(),
  offered_at timestamptz,
  offer_until timestamptz,
  done_at timestamptz,
  unique (ticket_type_id, email)
);
create index ticket_waitlist_type on public.ticket_waitlist (ticket_type_id, created_at);
alter table public.ticket_waitlist enable row level security;
revoke all on public.ticket_waitlist from public, anon, authenticated;
alter table public.ticket_orders
  add constraint ticket_orders_waitlist foreign key (waitlist_id)
  references public.ticket_waitlist (id) on delete set null;

-- --- Rules ---------------------------------------------------------------------------------

/** A new ticket order reference, e.g. T-2026-7KQ4MZ. */
create function public.new_ticket_reference() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_ref text;
begin
  loop
    v_ref := 'T-' || to_char(now() at time zone 'Africa/Johannesburg', 'YYYY') || '-';
    for i in 1..6 loop
      v_ref := v_ref || substr(v_letters, 1 + floor(random() * length(v_letters))::int, 1);
    end loop;
    exit when not exists (select 1 from public.ticket_orders o where o.reference = v_ref);
  end loop;
  return v_ref;
end
$$;

/** The kind of organiser for booking fees: 'official' for our own events, else the organisation's kind. */
create function public.ticket_organiser(p_comp uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select case when c.official then 'official' else o.kind::text end
    from public.competitions c left join public.organisations o on o.id = c.organisation_id
   where c.id = p_comp
$$;

/**
 * Why an event can't sell paid tickets, or null when it can (EV-42, EV-48): class events and
 * schools', clubs' and families' events stay free; our own events need the back office's say-so;
 * outside organisers need their own linked account; and the legal switches.
 */
create function public.ticket_charge_block(p_comp uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_kind text := public.ticket_organiser(p_comp);
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null then return 'no such event'; end if;
  if c.class_id is not null then return 'class events stay free'; end if;
  if not public.legal_switch_on('event_payments') then return 'paid tickets are not open yet'; end if;
  if c.official then
    if not c.charges_allowed then return 'our own events are free unless the back office lets this one charge'; end if;
    return null;
  end if;
  if v_kind not in ('organiser', 'foundation') then
    return 'events of schools, clubs and families stay free';
  end if;
  if not public.legal_switch_on('event_payments_external') then
    return 'outside organisers can''t sell paid tickets yet';
  end if;
  if not exists (select 1 from public.organiser_pay_accounts a
                  where a.organisation_id = c.organisation_id) then
    return 'link your payment account first';
  end if;
  return null;
end
$$;

/** The ticket price now: the early-bird price until its day, then the full price. */
create function public.ticket_unit_price(t public.ticket_types, p_at timestamptz) returns integer
language sql stable
set search_path = ''
as $$
  select case when t.early_until is not null and p_at < t.early_until then t.early_price_cents
              else t.price_cents end
$$;

/** The booking fee on one paid ticket of p_cents (EV-46). */
create function public.ticket_fee(p_comp uuid, p_cents integer) returns integer
language sql stable security definer
set search_path = ''
as $$
  select case when p_cents <= 0 then 0 else coalesce((
    select f.fixed_cents + round(p_cents * f.percent_bp / 10000.0)::int
      from public.ticket_fees f where f.organiser = public.ticket_organiser(p_comp)), 0) end
$$;

/** Seats a type has given or holds now: paid orders, card orders still in time, invoices waiting, offered waiting-list seats. */
create function public.ticket_seats_taken(p_type uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select sum(o.seats)::int from public.ticket_orders o
                    where o.ticket_type_id = p_type and not o.sponsor
                      and (o.status = 'paid'
                           or (o.status = 'awaiting_payment'
                               and (o.pay_method = 'invoice' or o.expires_at > now())))), 0)
       - coalesce((select count(*)::int from public.tickets k
                     join public.ticket_orders o on o.id = k.order_id
                    where o.ticket_type_id = p_type and k.cancelled_at is not null), 0)
       + coalesce((select sum(w.seats)::int from public.ticket_waitlist w
                    where w.ticket_type_id = p_type and w.done_at is null
                      and w.offer_until > now()), 0)
$$;

/** Sponsored seats paid for and not yet given (EV-39 Sponsor a ticket). */
create function public.ticket_sponsored_left(p_type uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select sum(o.seats)::int from public.ticket_orders o
                    where o.ticket_type_id = p_type and o.sponsor and o.status = 'paid'), 0)
       - coalesce((select sum(o.seats)::int from public.ticket_orders o
                    where o.ticket_type_id = p_type and o.pay_method = 'sponsored'
                      and o.status = 'paid'), 0)
$$;

/** Makes one pass per seat for a paid order (not a sponsor's). */
create function public.issue_tickets(p_order uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.ticket_orders;
  v_pass uuid;
begin
  select * into o from public.ticket_orders where id = p_order;
  if o.sponsor or o.status <> 'paid' then return; end if;
  for i in 1..o.seats loop
    if not exists (select 1 from public.tickets where order_id = o.id and seat = i) then
      insert into public.event_passes (competition_id, kind, user_id)
      values (o.competition_id, 'ticket', o.buyer_user) returning id into v_pass;
      insert into public.tickets (order_id, competition_id, pass_id, seat)
      values (o.id, o.competition_id, v_pass, i);
    end if;
  end loop;
end
$$;

/** Offers freed seats to the waiting list in turn (EV-39). Returns how many were offered. */
create function public.offer_waitlist(p_type uuid) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  t public.ticket_types;
  w public.ticket_waitlist;
  v_left int;
  v_n int := 0;
begin
  select * into t from public.ticket_types where id = p_type for update;
  if t.id is null or not t.open then return 0; end if;
  -- An offer that ran out loses its turn.
  update public.ticket_waitlist set done_at = now()
   where ticket_type_id = p_type and done_at is null and offer_until <= now();
  for w in select * from public.ticket_waitlist x
            where x.ticket_type_id = p_type and x.done_at is null and x.offered_at is null
            order by x.created_at loop
    v_left := t.capacity - public.ticket_seats_taken(p_type);
    exit when v_left < w.seats;
    update public.ticket_waitlist
       set offered_at = now(), offer_until = now() + make_interval(hours => t.offer_hours)
     where id = w.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;

/** One ticket type for the organiser and the public page. */
create function public.ticket_type_json(t public.ticket_types) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'kind', t.kind, 'price_cents', t.price_cents,
    'early_price_cents', t.early_price_cents, 'early_until', t.early_until,
    'sales_end', t.sales_end, 'capacity', t.capacity, 'max_per_order', t.max_per_order,
    'allow_invoice', t.allow_invoice, 'sponsorable', t.sponsorable, 'offer_hours', t.offer_hours,
    'open', t.open,
    'price_now', public.ticket_unit_price(t, now()),
    'fee_now', case when c.fee_paid_by = 'buyer'
                    then public.ticket_fee(t.competition_id, public.ticket_unit_price(t, now()))
                    else 0 end,
    'left', greatest(t.capacity - public.ticket_seats_taken(t.id), 0),
    'sponsored_left', public.ticket_sponsored_left(t.id),
    'on_sale', t.open and t.kind <> 'complimentary'
               and (t.sales_end is null or t.sales_end > now()))
    from public.competitions c where c.id = t.competition_id
$$;

/**
 * The organiser adds or changes a ticket type (p_id null adds). Keys: name, kind, price_cents,
 * early_price_cents, early_until, sales_end, capacity, max_per_order, allow_invoice, sponsorable,
 * offer_hours, open. A paid type needs the event to be allowed to charge.
 */
create function public.save_ticket_type(p_comp uuid, p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_kind text := p ->> 'kind';
  v_block text;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets up tickets' using errcode = '42501';
  end if;
  if v_kind = 'paid' then
    v_block := public.ticket_charge_block(p_comp);
    if v_block is not null then raise exception '%', v_block using errcode = '42501'; end if;
  end if;
  if v_id is null then
    if (select count(*) from public.ticket_types where competition_id = p_comp) >= 20 then
      raise exception 'at most 20 ticket types per event' using errcode = '22023';
    end if;
    insert into public.ticket_types (competition_id, name, kind, price_cents, early_price_cents,
      early_until, sales_end, capacity, max_per_order, allow_invoice, sponsorable, offer_hours, open)
    values (p_comp, btrim(p ->> 'name'), v_kind, coalesce((p ->> 'price_cents')::int, 0),
      (p ->> 'early_price_cents')::int, (p ->> 'early_until')::timestamptz,
      (p ->> 'sales_end')::timestamptz, (p ->> 'capacity')::int,
      coalesce((p ->> 'max_per_order')::int, 10), coalesce((p ->> 'allow_invoice')::boolean, false),
      coalesce((p ->> 'sponsorable')::boolean, false), coalesce((p ->> 'offer_hours')::int, 24),
      coalesce((p ->> 'open')::boolean, true))
    returning id into v_id;
  else
    if exists (select 1 from public.ticket_orders o where o.ticket_type_id = v_id)
       and (select kind from public.ticket_types where id = v_id) is distinct from v_kind then
      raise exception 'a ticket type that has orders keeps its kind' using errcode = '22023';
    end if;
    update public.ticket_types set
      name = btrim(p ->> 'name'), kind = v_kind,
      price_cents = coalesce((p ->> 'price_cents')::int, 0),
      early_price_cents = (p ->> 'early_price_cents')::int,
      early_until = (p ->> 'early_until')::timestamptz,
      sales_end = (p ->> 'sales_end')::timestamptz, capacity = (p ->> 'capacity')::int,
      max_per_order = coalesce((p ->> 'max_per_order')::int, 10),
      allow_invoice = coalesce((p ->> 'allow_invoice')::boolean, false),
      sponsorable = coalesce((p ->> 'sponsorable')::boolean, false),
      offer_hours = coalesce((p ->> 'offer_hours')::int, 24),
      open = coalesce((p ->> 'open')::boolean, true)
     where id = v_id and competition_id = p_comp;
    if not found then raise exception 'no such ticket type' using errcode = '22023'; end if;
  end if;
  perform public.offer_waitlist(v_id);
  perform public.write_audit('tickets.type', 'ticket_type:' || v_id, null, p, null);
  return v_id;
end
$$;

/** The organiser sets who pays the booking fee (EV-46). */
create function public.set_ticket_fee_payer(p_comp uuid, p_by text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets this' using errcode = '42501';
  end if;
  update public.competitions set fee_paid_by = p_by where id = p_comp;
  perform public.write_audit('tickets.fee_payer', 'competition:' || p_comp, null,
    jsonb_build_object('by', p_by), null);
end
$$;

/** The organiser's ticket set-up: types, whether it may charge and why not, who pays the fee. */
create function public.event_ticket_setup(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sees the ticket set-up' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'name', (select name from public.competitions where id = p_comp),
    'official', (select official from public.competitions where id = p_comp),
    'types', coalesce((select jsonb_agg(public.ticket_type_json(t) order by t.created_at)
                         from public.ticket_types t where t.competition_id = p_comp), '[]'),
    'charge_block', public.ticket_charge_block(p_comp),
    'fee_paid_by', (select fee_paid_by from public.competitions where id = p_comp),
    'waiting', (select count(*) from public.ticket_waitlist w
                  join public.ticket_types t on t.id = w.ticket_type_id
                 where t.competition_id = p_comp and w.done_at is null));
end
$$;

/** An event's tickets on sale, for anyone who can see the public event (signed out too). */
create function public.event_tickets(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.ticket_type_json(t) - 'offer_hours' - 'open'
                            order by t.price_cents, t.created_at), '[]')
    from public.ticket_types t
    join public.competitions c on c.id = t.competition_id
   where t.competition_id = p_comp and t.open and t.kind <> 'complimentary'
     and c.status = 'open' and c.hidden_at is null and c.visibility = 'public'
     and (t.kind <> 'paid' or public.ticket_charge_block(p_comp) is null)
$$;

/** What the shop service needs to take a payment: amount, fee and where the money goes. */
create function public.ticket_order_pay_json(o public.ticket_orders) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('reference', o.reference, 'token', o.token, 'status', o.status,
    'pay_method', o.pay_method, 'total_cents', o.total_cents, 'fee_cents', o.fee_cents,
    'fee_by', o.fee_by,
    'payee', (select jsonb_build_object('provider', a.provider, 'account', a.account_ref,
                                        'can_split', a.can_split)
                from public.organiser_pay_accounts a where a.organisation_id = o.payee_org))
$$;

/**
 * The shop service makes an order (service role; it has rate-limited the caller and, for an
 * account, checked the adult). p: type, seats, name, email, method (free | card | invoice),
 * sponsor, adult (true: the buyer said they are 18 or older), user (the adult's id or null),
 * waitlist and waitlist_token (taking an offered seat). Returns the order.
 */
create function public.ticket_order_create(p jsonb) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  t public.ticket_types;
  c public.competitions;
  w public.ticket_waitlist;
  v_seats int := (p ->> 'seats')::int;
  v_method text := p ->> 'method';
  v_sponsor boolean := coalesce((p ->> 'sponsor')::boolean, false);
  v_user uuid := (p ->> 'user')::uuid;
  v_email text := lower(btrim(coalesce(p ->> 'email', '')));
  v_unit int;
  v_fee int := 0;
  v_block text;
  v_acc public.organiser_pay_accounts;
  o public.ticket_orders;
begin
  if not coalesce((p ->> 'adult')::boolean, false) then
    raise exception 'tickets are bought by adults' using errcode = '22023';
  end if;
  select * into t from public.ticket_types where id = (p ->> 'type')::uuid for update;
  select * into c from public.competitions where id = t.competition_id;
  if t.id is null or not t.open or t.kind = 'complimentary' or c.status <> 'open'
     or c.hidden_at is not null or c.visibility <> 'public' then
    raise exception 'these tickets are not on sale' using errcode = '22023';
  end if;
  if t.sales_end is not null and t.sales_end <= now() then
    raise exception 'ticket sales have closed' using errcode = '22023';
  end if;
  if v_seats is null or v_seats < 1 or v_seats > t.max_per_order then
    raise exception 'choose 1 to % seats', t.max_per_order using errcode = '22023';
  end if;
  if v_user is not null then
    select lower(u.email) into v_email from auth.users u where u.id = v_user;
  end if;
  -- Taking a seat offered from the waiting list.
  if p ? 'waitlist' then
    select * into w from public.ticket_waitlist x
     where x.id = (p ->> 'waitlist')::uuid and x.token = p ->> 'waitlist_token'
       and x.ticket_type_id = t.id and x.done_at is null and x.offer_until > now()
     for update;
    if w.id is null then
      raise exception 'this offer has ended' using errcode = '22023';
    end if;
    v_seats := w.seats;
    update public.ticket_waitlist set done_at = now() where id = w.id;
  end if;
  if t.kind = 'free' then
    if v_method <> 'free' or v_sponsor then
      raise exception 'these tickets are free' using errcode = '22023';
    end if;
    v_unit := 0;
  else
    v_block := public.ticket_charge_block(c.id);
    if v_block is not null then raise exception '%', v_block using errcode = '42501'; end if;
    if v_method not in ('card', 'invoice') then
      raise exception 'pay by card or invoice' using errcode = '22023';
    end if;
    if v_method = 'invoice' and (not t.allow_invoice or v_user is null) then
      raise exception 'booking by invoice is for signed-in adults, where the organiser allows it'
        using errcode = '22023';
    end if;
    if v_sponsor and not t.sponsorable then
      raise exception 'this ticket can''t be sponsored' using errcode = '22023';
    end if;
    v_unit := public.ticket_unit_price(t, now());
    v_fee := public.ticket_fee(c.id, v_unit) * v_seats;
  end if;
  if not v_sponsor and w.id is null
     and public.ticket_seats_taken(t.id) + v_seats > t.capacity then
    raise exception 'sold out' using errcode = '22023';
  end if;
  if not c.official then
    select * into v_acc from public.organiser_pay_accounts where organisation_id = c.organisation_id;
  end if;
  insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_user,
    buyer_name, buyer_email, seats, unit_cents, fee_cents, total_cents, pay_method, sponsor,
    status, payee_org, fee_by, waitlist_id, expires_at, paid_at)
  values (public.new_ticket_reference(), c.id, t.id, v_user, btrim(coalesce(p ->> 'name', '')),
    v_email, v_seats, v_unit, v_fee,
    v_unit * v_seats + case when c.fee_paid_by = 'buyer' then v_fee else 0 end,
    v_method, v_sponsor,
    case when v_unit = 0 then 'paid' else 'awaiting_payment' end,
    case when v_unit > 0 and not c.official then c.organisation_id end,
    case when v_fee = 0 then 'none' when c.official then 'ours'
         when v_acc.can_split then 'split' else 'invoice' end,
    w.id,
    case when v_method = 'card' then now() + interval '30 minutes' end,
    case when v_unit = 0 then now() end)
  returning * into o;
  perform public.issue_tickets(o.id);
  return public.ticket_order_pay_json(o);
end
$$;

/** The shop service's view of a ticket order to pay (service role): by its link. */
create function public.ticket_order_pay_view(p_reference text, p_token text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select public.ticket_order_pay_json(o) from public.ticket_orders o
   where o.reference = upper(btrim(p_reference)) and o.token = p_token
$$;

/** Joins a full ticket type's waiting list (shop service, service role). */
create function public.ticket_waitlist_join(p jsonb) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  t public.ticket_types;
  v_user uuid := (p ->> 'user')::uuid;
  v_email text := lower(btrim(coalesce(p ->> 'email', '')));
  w public.ticket_waitlist;
begin
  if not coalesce((p ->> 'adult')::boolean, false) then
    raise exception 'tickets are bought by adults' using errcode = '22023';
  end if;
  select * into t from public.ticket_types where id = (p ->> 'type')::uuid;
  if t.id is null or not t.open or t.kind = 'complimentary'
     or not exists (select 1 from public.competitions c where c.id = t.competition_id
                     and c.status = 'open' and c.hidden_at is null and c.visibility = 'public') then
    raise exception 'these tickets are not on sale' using errcode = '22023';
  end if;
  if (p ->> 'seats')::int not between 1 and t.max_per_order then
    raise exception 'choose 1 to % seats', t.max_per_order using errcode = '22023';
  end if;
  if v_user is not null then
    select lower(u.email) into v_email from auth.users u where u.id = v_user;
  end if;
  insert into public.ticket_waitlist (ticket_type_id, name, email, user_id, seats)
  values (t.id, btrim(coalesce(p ->> 'name', '')), v_email, v_user, (p ->> 'seats')::int)
  on conflict (ticket_type_id, email) do update set seats = excluded.seats
  returning * into w;
  perform public.offer_waitlist(t.id);
  select * into w from public.ticket_waitlist where id = w.id;
  return jsonb_build_object('id', w.id, 'token', w.token, 'offered', w.offer_until is not null,
    'offer_until', w.offer_until);
end
$$;

/** A waiting-list place by its link: still waiting, or offered until when (signed out too). */
create function public.my_waitlist_place(p_id uuid, p_token text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('type', w.ticket_type_id, 'competition', t.competition_id,
           'event', c.name, 'ticket', t.name, 'seats', w.seats,
           'ahead', (select count(*) from public.ticket_waitlist x
                      where x.ticket_type_id = w.ticket_type_id and x.done_at is null
                        and x.offered_at is null and x.created_at < w.created_at),
           'offer_until', case when w.offer_until > now() then w.offer_until end,
           'done', w.done_at is not null)
    from public.ticket_waitlist w
    join public.ticket_types t on t.id = w.ticket_type_id
    join public.competitions c on c.id = t.competition_id
   where w.id = p_id and w.token = p_token
$$;

/** The shop service starts a card payment for a ticket order (service role). Returns the amount. */
create function public.ticket_payment_start(p_reference text, p_token text, p_provider text,
  p_provider_ref text) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.ticket_orders;
begin
  select * into o from public.ticket_orders x
   where x.reference = upper(btrim(p_reference)) and x.token = p_token for update;
  if o.id is null then raise exception 'order not found' using errcode = '22023'; end if;
  if o.status <> 'awaiting_payment' or o.pay_method <> 'card' then
    raise exception 'this order is not waiting for a card payment' using errcode = '22023';
  end if;
  if o.expires_at <= now() then
    raise exception 'this order''s time ran out: start again' using errcode = '22023';
  end if;
  if public.ticket_charge_block(o.competition_id) is not null then
    raise exception 'paid tickets are not open' using errcode = '42501';
  end if;
  insert into public.ticket_payments (order_id, provider, provider_ref, amount_cents)
  values (o.id, p_provider, p_provider_ref, o.total_cents);
  return o.total_cents;
end
$$;

/**
 * The shop service records a verified webhook for a ticket payment (service role). Paid only if the
 * amount matches; then the passes are made. Returns the order's status, or null when the provider's
 * reference is not a ticket payment.
 */
create function public.ticket_payment_result(p_provider text, p_provider_ref text,
  p_succeeded boolean, p_amount_cents integer) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  p public.ticket_payments;
  o public.ticket_orders;
begin
  select * into p from public.ticket_payments x
   where x.provider = p_provider and x.provider_ref = p_provider_ref for update;
  if p.id is null then return null; end if;
  select * into o from public.ticket_orders x where x.id = p.order_id for update;
  if p.status <> 'pending' then return o.status; end if;
  if p_succeeded and p_amount_cents is distinct from p.amount_cents then
    raise exception 'the amount paid does not match the order' using errcode = '22023';
  end if;
  update public.ticket_payments x
     set status = case when p_succeeded then 'succeeded'::public.payment_status
                       else 'failed'::public.payment_status end,
         updated_at = now()
   where x.id = p.id;
  -- Paid after its hold ran out still counts: the money was taken, so the seats are given.
  if p_succeeded and o.status = 'awaiting_payment' then
    update public.ticket_orders x set status = 'paid', paid_at = now() where x.id = o.id;
    perform public.issue_tickets(o.id);
    perform public.write_audit('tickets.paid', 'ticket_order:' || o.reference, null,
      jsonb_build_object('provider', p_provider, 'amount_cents', p_amount_cents), null);
    return 'paid';
  end if;
  return o.status;
end
$$;

/** One order with its passes (the pass secrets let the phone show the code without signal). */
create function public.ticket_order_json(o public.ticket_orders) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reference', o.reference, 'competition', o.competition_id, 'event', c.name,
    'ticket', t.name, 'kind', t.kind, 'seats', o.seats, 'unit_cents', o.unit_cents,
    'fee_cents', o.fee_cents, 'total_cents', o.total_cents, 'pay_method', o.pay_method,
    'sponsor', o.sponsor, 'status', o.status, 'created_at', o.created_at,
    'expires_at', o.expires_at, 'paid_at', o.paid_at, 'buyer_name', o.buyer_name,
    'passes', coalesce((select jsonb_agg(public.pass_json(p) || jsonb_build_object(
                          'title', c.name, 'ticket', t.name, 'seat', k.seat) order by k.seat)
                          from public.tickets k
                          join public.event_passes p on p.id = k.pass_id
                         where k.order_id = o.id and k.cancelled_at is null
                           and p.cancelled_at is null), '[]'))
    from public.competitions c, public.ticket_types t
   where c.id = o.competition_id and t.id = o.ticket_type_id
$$;

/** A ticket order by its link: reference and token (signed out too). */
create function public.ticket_order_by_link(p_reference text, p_token text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select public.ticket_order_json(o) from public.ticket_orders o
   where o.reference = upper(btrim(p_reference)) and o.token = p_token
$$;

/**
 * The signed-in adult's ticket orders. Orders made with their email address without an account
 * join their account here, and so do those orders' passes (EV-41 Add to the app).
 */
create function public.my_ticket_orders() returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_email text := (select lower(u.email) from auth.users u where u.id = v_user);
begin
  update public.ticket_orders set buyer_user = v_user
   where buyer_user is null and lower(buyer_email) = v_email;
  update public.event_passes p set user_id = v_user
    from public.tickets k join public.ticket_orders o on o.id = k.order_id
   where p.id = k.pass_id and o.buyer_user = v_user and p.user_id is null;
  return coalesce((select jsonb_agg(public.ticket_order_json(o) - 'passes'
                                    || jsonb_build_object('token', o.token)
                                    order by o.created_at desc)
                     from public.ticket_orders o where o.buyer_user = v_user), '[]');
end
$$;

/** The organiser marks an invoice booking's money received: the passes are made (EV-39). */
create function public.mark_ticket_invoice_paid(p_reference text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.ticket_orders;
begin
  select * into o from public.ticket_orders where reference = upper(btrim(p_reference)) for update;
  if o.id is null or not public.confirms_results(o.competition_id) then
    raise exception 'only the organiser marks bookings paid' using errcode = '42501';
  end if;
  if o.pay_method <> 'invoice' or o.status <> 'awaiting_payment' then
    raise exception 'this booking is not waiting for an invoice payment' using errcode = '22023';
  end if;
  update public.ticket_orders set status = 'paid', paid_at = now() where id = o.id;
  perform public.issue_tickets(o.id);
  perform public.write_audit('tickets.invoice_paid', 'ticket_order:' || o.reference, null,
    jsonb_build_object('amount_cents', o.total_cents), null);
end
$$;

/**
 * Cancels an order still waiting for payment: the buyer (by account or link) or the organiser.
 * Freed seats go to the waiting list. (Refunds of paid orders come with EV-45.)
 */
create function public.cancel_ticket_order(p_reference text, p_token text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.ticket_orders;
begin
  select * into o from public.ticket_orders where reference = upper(btrim(p_reference)) for update;
  if o.id is null or not coalesce(o.token = p_token
                          or o.buyer_user = public.current_adult()
                          or public.confirms_results(o.competition_id), false) then
    raise exception 'order not found' using errcode = '22023';
  end if;
  if o.status <> 'awaiting_payment' then
    raise exception 'only an order waiting for payment can be cancelled' using errcode = '22023';
  end if;
  update public.ticket_orders set status = 'cancelled' where id = o.id;
  perform public.write_audit('tickets.cancel', 'ticket_order:' || o.reference, null, null, null);
  perform public.offer_waitlist(o.ticket_type_id);
end
$$;

/**
 * The organiser gives tickets (EV-39): complimentary ones (judges, volunteers, VIPs, sponsors) of a
 * complimentary type, or sponsored seats from a paid type's sponsored pool. Returns the order.
 */
create function public.give_tickets(p_type uuid, p_seats int, p_name text, p_email text,
  p_sponsored boolean) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  t public.ticket_types;
  o public.ticket_orders;
begin
  select * into t from public.ticket_types where id = p_type for update;
  if t.id is null or not public.confirms_results(t.competition_id) then
    raise exception 'only the organiser gives tickets' using errcode = '42501';
  end if;
  if p_seats is null or p_seats < 1 or p_seats > 500 then
    raise exception 'choose 1 to 500 seats' using errcode = '22023';
  end if;
  if p_sponsored then
    if t.kind <> 'paid' or public.ticket_sponsored_left(t.id) < p_seats then
      raise exception 'not enough sponsored seats' using errcode = '22023';
    end if;
  elsif t.kind <> 'complimentary' then
    raise exception 'give tickets of a complimentary type' using errcode = '22023';
  end if;
  if public.ticket_seats_taken(t.id) + p_seats > t.capacity then
    raise exception 'sold out' using errcode = '22023';
  end if;
  insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_user,
    buyer_name, buyer_email, seats, unit_cents, total_cents, pay_method, status, paid_at)
  values (public.new_ticket_reference(), t.competition_id, t.id,
    (select u.id from auth.users u where lower(u.email) = lower(btrim(p_email)) limit 1),
    btrim(coalesce(p_name, '')), lower(btrim(coalesce(p_email, ''))), p_seats, 0, 0,
    case when p_sponsored then 'sponsored' else 'complimentary' end, 'paid', now())
  returning * into o;
  perform public.issue_tickets(o.id);
  perform public.write_audit('tickets.give', 'ticket_order:' || o.reference, null,
    jsonb_build_object('seats', p_seats, 'sponsored', p_sponsored), null);
  return jsonb_build_object('reference', o.reference, 'token', o.token);
end
$$;

/** The organiser's list of orders for an event (latest first, at most 500). */
create function public.event_ticket_orders(p_comp uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sees the orders' using errcode = '42501';
  end if;
  -- Card orders whose time ran out, and offers that ran out, free their seats.
  perform public.offer_waitlist(t.id) from public.ticket_types t where t.competition_id = p_comp;
  select coalesce(jsonb_agg(x order by x ->> 'created_at' desc), '[]') into v_out from (
    select public.ticket_order_json(o) - 'passes'
           || jsonb_build_object('email', o.buyer_email,
                'expired', o.status = 'awaiting_payment' and o.expires_at <= now()) as x
      from public.ticket_orders o where o.competition_id = p_comp
     order by o.created_at desc limit 500) q;
  perform public.write_audit('tickets.orders', 'competition:' || p_comp, null, null, null);
  return v_out;
end
$$;

-- --- Back office ---------------------------------------------------------------------------

/** Booking fees, payout accounts and events allowed to charge (owners and competition managers). */
create function public.ticket_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'fees', coalesce((select jsonb_agg(jsonb_build_object('organiser', f.organiser,
              'fixed_cents', f.fixed_cents, 'percent_bp', f.percent_bp, 'updated_at', f.updated_at)
              order by f.organiser) from public.ticket_fees f), '[]'),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('organisation', a.organisation_id,
              'name', o.name, 'provider', a.provider, 'can_split', a.can_split,
              'linked_at', a.linked_at) order by o.name)
              from public.organiser_pay_accounts a
              join public.organisations o on o.id = a.organisation_id), '[]'),
    'switches', jsonb_build_object('event_payments', public.legal_switch_on('event_payments'),
              'event_payments_external', public.legal_switch_on('event_payments_external')));
end
$$;

/** The owner sets the booking fee for a kind of organiser (null amounts remove it). */
create function public.set_ticket_fee(p_organiser text, p_fixed_cents int, p_percent_bp int)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets booking fees' using errcode = '42501';
  end if;
  if p_fixed_cents is null and p_percent_bp is null then
    delete from public.ticket_fees where organiser = p_organiser;
  else
    insert into public.ticket_fees (organiser, fixed_cents, percent_bp, updated_by)
    values (p_organiser, coalesce(p_fixed_cents, 0), coalesce(p_percent_bp, 0),
            public.current_adult())
    on conflict (organiser) do update set fixed_cents = excluded.fixed_cents,
      percent_bp = excluded.percent_bp, updated_at = now(), updated_by = excluded.updated_by;
  end if;
  perform public.write_audit('tickets.fee', 'ticket_fee:' || p_organiser, null,
    jsonb_build_object('fixed_cents', p_fixed_cents, 'percent_bp', p_percent_bp), null);
end
$$;

/** The owner links (or with a null account removes) an outside organiser's payment account. */
create function public.set_organiser_pay_account(p_org uuid, p_provider text, p_account text,
  p_can_split boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner links payment accounts' using errcode = '42501';
  end if;
  if p_account is null then
    delete from public.organiser_pay_accounts where organisation_id = p_org;
  else
    if not exists (select 1 from public.organisations o where o.id = p_org
                    and o.kind::text in ('organiser', 'foundation')) then
      raise exception 'only event organisers and foundations take money for events'
        using errcode = '22023';
    end if;
    insert into public.organiser_pay_accounts (organisation_id, provider, account_ref, can_split,
      linked_by)
    values (p_org, p_provider, btrim(p_account), coalesce(p_can_split, false),
            public.current_adult())
    on conflict (organisation_id) do update set provider = excluded.provider,
      account_ref = excluded.account_ref, can_split = excluded.can_split, linked_at = now(),
      linked_by = excluded.linked_by;
  end if;
  perform public.write_audit('tickets.pay_account', 'organisation:' || p_org, null,
    jsonb_build_object('provider', p_provider, 'can_split', p_can_split,
                       'removed', p_account is null), null);
end
$$;

/** A competition manager lets one of our own events charge (EV-48), or stops it. */
create function public.set_event_charges(p_comp uuid, p_on boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager' using errcode = '42501';
  end if;
  update public.competitions set charges_allowed = p_on where id = p_comp and official;
  if not found then raise exception 'only our own events' using errcode = '22023'; end if;
  perform public.write_audit('tickets.charges', 'competition:' || p_comp, null,
    jsonb_build_object('on', p_on), null);
end
$$;

-- --- Passes: tickets are passes too ------------------------------------------------------

create or replace function public.pass_json(p public.event_passes) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'pass', p.id, 'competition', p.competition_id, 'kind', p.kind,
    'team', p.team_id,
    'team_name', (select t.name from public.competition_teams t where t.id = p.team_id),
    'roles', case when p.kind = 'staff' then
      coalesce((select to_jsonb(j.roles) from public.competition_judges j
                 where j.competition_id = p.competition_id and j.user_id = p.user_id),
               '["organiser"]'::jsonb) end,
    'ticket', (select y.name from public.tickets k
                 join public.ticket_orders o on o.id = k.order_id
                 join public.ticket_types y on y.id = o.ticket_type_id
                where k.pass_id = p.id),
    'secret', translate(encode(p.secret, 'base64'), '+/', '-_'))
$$;

/** As 0281, plus the adult's ticket passes. */
create or replace function public.my_event_passes() returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  c record;
  v_out jsonb := '[]';
  p public.event_passes;
begin
  perform public.my_ticket_orders();
  for c in select x.id, x.name from public.competitions x
            where x.event_day and x.status = 'open' and x.hidden_at is null
            order by x.name loop
    if public.can_judge(c.id) or public.confirms_results(c.id) then
      select * into p from public.event_passes
       where competition_id = c.id and user_id = v_user and kind = 'staff' and cancelled_at is null;
      if p.id is null then
        insert into public.event_passes (competition_id, kind, user_id)
        values (c.id, 'staff', v_user) returning * into p;
      end if;
      v_out := v_out || jsonb_build_array(public.pass_json(p) || jsonb_build_object('title', c.name));
    end if;
    perform public.ensure_event_passes(c.id);
    for p in select e.* from public.event_passes e
               join public.competition_teams t on t.id = e.team_id
              where e.competition_id = c.id and e.cancelled_at is null
                and public.holds_team_pass(t.id)
              order by lower(t.name) loop
      v_out := v_out || jsonb_build_array(public.pass_json(p) || jsonb_build_object('title', c.name));
    end loop;
    for p in select e.* from public.event_passes e
              where e.competition_id = c.id and e.kind = 'ticket' and e.user_id = v_user
                and e.cancelled_at is null
              order by e.created_at loop
      v_out := v_out || jsonb_build_array(public.pass_json(p) || jsonb_build_object('title', c.name));
    end loop;
  end loop;
  return v_out;
end
$$;

/** As 0281: a ticket pass is the holder's own, like a staff pass. */
create or replace function public.self_check_in(p_pass uuid, p_desk_code text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  p public.event_passes;
  m text[] := regexp_match(coalesce(p_desk_code, ''),
    '^rfa-desk:([0-9a-f-]{36})\.([0-9]{1,12})\.([A-Za-z0-9_-]{16})$');
  v_secret bytea;
  v_reason text;
begin
  perform public.require_adult();
  select * into p from public.event_passes where id = p_pass and cancelled_at is null;
  if p.id is null or not (case when p.kind = 'team' then public.holds_team_pass(p.team_id)
                               else p.user_id = public.current_adult() end) then
    raise exception 'this isn''t your pass' using errcode = '42501';
  end if;
  select secret into v_secret from public.event_desks where competition_id = p.competition_id;
  if m is null or m[1]::uuid <> p.competition_id or v_secret is null
     or public.pass_mac(v_secret, m[1] || '.' || m[2]) <> m[3]
     or floor(extract(epoch from now()) / 30) - m[2]::bigint not between 0 and 1 then
    raise exception 'scan the code on the desk screen again' using errcode = '22023';
  end if;
  if not exists (select 1 from public.competitions c
                  where c.id = p.competition_id and c.event_day and c.status = 'open') then
    raise exception 'check-in isn''t open for this event' using errcode = '22023';
  end if;
  if p.kind = 'team' then
    v_reason := public.pass_arrive_team(p.team_id);
    if v_reason = 'consents' then
      raise exception 'every member''s consents are recorded before the team takes part'
        using errcode = '22023';
    end if;
  end if;
  return jsonb_build_object('flagged',
    public.record_pass_scan(p.id, now(), 'in', 'self', null, null));
end
$$;

/** As 0283: a ticket brings one person. */
create or replace function public.record_pass_scan(p_pass uuid, p_at timestamptz,
  p_direction text, p_method text, p_present uuid[], p_present_count int) returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  p public.event_passes;
  v_day date := public.venue_day(p_at);
  v_flag boolean;
  v_people int;
begin
  select * into p from public.event_passes where id = p_pass;
  v_flag := p_direction = 'in' and exists (
    select 1 from public.event_pass_scans s
     where s.pass_id = p_pass and s.direction = 'in' and s.day = v_day);
  insert into public.event_pass_scans (pass_id, competition_id, day, at, direction, method,
    by_user, present, present_count, flagged)
  values (p_pass, p.competition_id, v_day, p_at, p_direction, p_method, public.current_adult(),
    p_present, p_present_count, v_flag);
  if p_direction = 'in' and not v_flag then
    v_people := case when p.kind <> 'team' then 1
                     else coalesce(cardinality(p_present), p_present_count,
                                   (select count(*)::int from public.competition_team_members m
                                     where m.team_id = p.team_id), 0) end;
    if v_people > 0 then
      insert into public.stats_daily as s (day, measure, item, kind, value)
      values (v_day, 'event_arrivals', p.kind, p_method, v_people)
      on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
    end if;
  end if;
  return v_flag;
end
$$;

/** As 0283, with tickets as their own group. */
create or replace function public.event_attendance(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v_today date := public.venue_day(now());
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser sees attendance' using errcode = '42501';
  end if;
  return (
    with passes as (
      select p.id, case when p.kind = 'team' then 'team'
                        when p.kind = 'ticket' then 'ticket'
                        when j.user_id is null then 'organiser'
                        else j.roles[1] end as grp
        from public.event_passes p
        left join public.competition_judges j
          on j.competition_id = p.competition_id and j.user_id = p.user_id and p.kind = 'staff'
       where p.competition_id = p_id and p.cancelled_at is null
    ), last as (
      select distinct on (s.pass_id) s.pass_id, s.direction
        from public.event_pass_scans s
       where s.competition_id = p_id and s.day = v_today
       order by s.pass_id, s.at desc
    ), arrived as (
      select s.pass_id, min(s.at) as at
        from public.event_pass_scans s
       where s.competition_id = p_id and s.day = v_today and s.direction = 'in'
       group by s.pass_id
    )
    select jsonb_build_object(
      'groups', coalesce((select jsonb_agg(g order by g ->> 'group') from (
        select jsonb_build_object('group', x.grp, 'passes', count(*),
                 'here', count(*) filter (where l.direction = 'in'),
                 'arrived', count(a.pass_id),
                 'not_yet', count(*) filter (where a.pass_id is null)) as g
          from passes x
          left join last l on l.pass_id = x.id
          left join arrived a on a.pass_id = x.id
         group by x.grp) q), '[]'::jsonb),
      'hours', coalesce((select jsonb_agg(jsonb_build_object('hour', h, 'n', n) order by h) from (
        select extract(hour from a.at at time zone 'Africa/Johannesburg')::int as h, count(*) as n
          from arrived a group by 1) q), '[]'::jsonb),
      'flagged', (select count(*) from public.event_pass_scans s
                   where s.competition_id = p_id and s.day = v_today and s.flagged),
      'unlock', (select passes_unlock from public.competitions where id = p_id))
  );
end
$$;

revoke all on function public.new_ticket_reference(), public.ticket_organiser(uuid),
  public.ticket_charge_block(uuid), public.ticket_unit_price(public.ticket_types, timestamptz),
  public.ticket_fee(uuid, integer), public.ticket_seats_taken(uuid),
  public.ticket_sponsored_left(uuid), public.issue_tickets(uuid), public.offer_waitlist(uuid),
  public.ticket_type_json(public.ticket_types), public.save_ticket_type(uuid, uuid, jsonb),
  public.set_ticket_fee_payer(uuid, text), public.event_ticket_setup(uuid),
  public.event_tickets(uuid), public.ticket_order_pay_json(public.ticket_orders),
  public.ticket_order_pay_view(text, text), public.ticket_order_create(jsonb), public.ticket_waitlist_join(jsonb),
  public.my_waitlist_place(uuid, text), public.ticket_payment_start(text, text, text, text),
  public.ticket_payment_result(text, text, boolean, integer),
  public.ticket_order_json(public.ticket_orders), public.ticket_order_by_link(text, text),
  public.my_ticket_orders(), public.mark_ticket_invoice_paid(text),
  public.cancel_ticket_order(text, text), public.give_tickets(uuid, int, text, text, boolean),
  public.event_ticket_orders(uuid), public.ticket_back_office(),
  public.set_ticket_fee(text, int, int), public.set_organiser_pay_account(uuid, text, text, boolean),
  public.set_event_charges(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.event_tickets(uuid), public.ticket_order_by_link(text, text),
  public.my_waitlist_place(uuid, text), public.cancel_ticket_order(text, text)
  to anon, authenticated;
grant execute on function public.save_ticket_type(uuid, uuid, jsonb),
  public.set_ticket_fee_payer(uuid, text), public.event_ticket_setup(uuid),
  public.my_ticket_orders(), public.mark_ticket_invoice_paid(text),
  public.give_tickets(uuid, int, text, text, boolean), public.event_ticket_orders(uuid),
  public.ticket_back_office(), public.set_ticket_fee(text, int, int),
  public.set_organiser_pay_account(uuid, text, text, boolean), public.set_event_charges(uuid, boolean)
  to authenticated;
grant execute on function public.ticket_order_create(jsonb), public.ticket_waitlist_join(jsonb),
  public.ticket_order_pay_view(text, text),
  public.ticket_payment_start(text, text, text, text),
  public.ticket_payment_result(text, text, boolean, integer)
  to service_role;
