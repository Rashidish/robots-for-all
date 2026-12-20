-- Event builder EV-i part 4a (docs/specs/event-builder.md EV-45, EV-49): refunds, transfers and the
-- organiser's dashboard.
--
-- EV-45: a cancelled event refunds every paid ticket automatically (and cancels orders still
-- waiting for payment). A buyer can ask for a change-of-mind refund only where the event's refund
-- rule allows it: none (the default), until a number of days before the event, or any time before
-- it starts. The organiser can refund any order. A refund is per seat, and cancels those seats'
-- passes, so the seats go back on sale (and to the waiting list). How the money goes back follows
-- how it was paid: card payments through the payment provider (the shop service runs these; no
-- card details reach us), invoices by EFT and door cash in cash, each marked done; free tickets
-- need nothing. A refund gives back the whole share of what was paid for those seats, booking fee
-- included (a question for the planning chat: docs/next.md). Paid tickets, and so refunds of them,
-- sit behind the legal switch event_payments, whose sign-off covers the refund wording
-- (lawyer review §3.9).
--
-- A ticket holder can transfer a seat to someone else (before it is used): the old pass is
-- cancelled and a new one made, opened by its own link (and added to the new holder's account
-- when they open it signed in).
--
-- EV-49: the organiser's dashboard: tickets sold by type, money in by how it was paid, door sales,
-- refunds, no-shows, booking fees, and the payout statement's lines for their books.

alter table public.competitions
  add column refund_rule text not null default 'none'
    check (refund_rule in ('none', 'until_days', 'before_start')),
  add column refund_days integer check (refund_days between 1 and 90),
  add constraint competitions_refund_days check ((refund_rule = 'until_days') = (refund_days is not null));

alter table public.tickets
  add column holder_name text check (char_length(btrim(holder_name)) between 2 and 80),
  add column transferred_at timestamptz;

create table public.ticket_refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.ticket_orders (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  seats integer not null check (seats between 1 and 500),
  amount_cents integer not null check (amount_cents >= 0),
  -- event_cancelled: automatic; change_of_mind: the buyer, under the event's rule; organiser.
  reason text not null check (reason in ('event_cancelled', 'change_of_mind', 'organiser')),
  -- How the money goes back: provider (card, by the shop service), eft (invoices), cash and
  -- card_machine (at the door), none (nothing was paid).
  method text not null check (method in ('provider', 'eft', 'cash', 'card_machine', 'none')),
  status text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  provider_ref text check (char_length(provider_ref) between 4 and 200),
  note text check (char_length(note) <= 200),
  requested_by uuid references auth.users (id) on delete set null,
  -- A cash refund paid from a door desk's cash box (counted in its cash-up).
  door_by uuid references auth.users (id) on delete set null,
  door_desk text check (char_length(btrim(door_desk)) between 1 and 40),
  created_at timestamptz not null default now(),
  done_at timestamptz,
  check ((status = 'done') = (done_at is not null)),
  check (method <> 'none' or amount_cents = 0)
);
create index ticket_refunds_order on public.ticket_refunds (order_id);
create index ticket_refunds_competition on public.ticket_refunds (competition_id, status);
alter table public.ticket_refunds enable row level security;
revoke all on public.ticket_refunds from public, anon, authenticated;

create table public.ticket_transfers (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  pass_id uuid not null references public.event_passes (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  token text not null default public.random_token(),
  created_at timestamptz not null default now()
);
create index ticket_transfers_ticket on public.ticket_transfers (ticket_id);
alter table public.ticket_transfers enable row level security;
revoke all on public.ticket_transfers from public, anon, authenticated;

-- --- Rules ------------------------------------------------------------------------------------

/** Seats of an order still held (not refunded). */
create function public.ticket_seats_held(p_order uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select o.seats - coalesce((select sum(r.seats)::int from public.ticket_refunds r
                              where r.order_id = o.id and r.status <> 'failed'), 0)
    from public.ticket_orders o where o.id = p_order
$$;

/** What goes back for n seats: their share of what was paid; the last seats take the remainder. */
create function public.ticket_refund_amount(p_order uuid, p_seats int) returns integer
language sql stable security definer
set search_path = ''
as $$
  select case when p_seats >= public.ticket_seats_held(o.id)
              then o.total_cents - coalesce((select sum(r.amount_cents)::int
                                               from public.ticket_refunds r
                                              where r.order_id = o.id and r.status <> 'failed'), 0)
              else (o.total_cents * p_seats / o.seats)::int end
    from public.ticket_orders o where o.id = p_order
$$;

/** Why the buyer can't have a change-of-mind refund now, or null when they can (EV-45). */
create function public.ticket_refund_block(p_order uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when o.status <> 'paid' or o.sponsor then 'only a paid order can be refunded'
    when o.pay_method not in ('card', 'invoice', 'cash', 'card_machine', 'free')
      then 'given tickets are not refunded'
    when public.ticket_seats_held(o.id) < 1 then 'every seat is refunded already'
    when c.refund_rule = 'none' then 'this event has no refunds'
    when now() >= c.opens_at then 'the event has started'
    when c.refund_rule = 'until_days' and now() > c.opens_at - make_interval(days => c.refund_days)
      then 'refunds have closed for this event'
    else null end
    from public.ticket_orders o join public.competitions c on c.id = o.competition_id
   where o.id = p_order
$$;

/**
 * Refunds n seats of an order (the newest seats not used yet first): cancels their passes, records
 * the refund (done at once when nothing was paid) and frees the seats for the waiting list.
 * Returns the refund's id.
 */
create function public.refund_ticket_seats(p_order uuid, p_seats int, p_reason text,
  p_by uuid, p_door_desk text, p_note text) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.ticket_orders;
  v_amount int;
  v_method text;
  v_id uuid;
  v_ticket record;
begin
  select * into o from public.ticket_orders where id = p_order for update;
  if o.id is null or o.status <> 'paid' or o.sponsor then
    raise exception 'only a paid order can be refunded' using errcode = '22023';
  end if;
  if p_seats is null or p_seats < 1 or p_seats > public.ticket_seats_held(o.id) then
    raise exception 'choose 1 to % seats', public.ticket_seats_held(o.id) using errcode = '22023';
  end if;
  v_amount := public.ticket_refund_amount(o.id, p_seats);
  v_method := case when v_amount = 0 then 'none'
                   when o.pay_method = 'card' then 'provider'
                   when o.pay_method = 'invoice' then 'eft'
                   else o.pay_method end;
  insert into public.ticket_refunds (order_id, competition_id, seats, amount_cents, reason, method,
    status, requested_by, door_by, door_desk, note, done_at)
  values (o.id, o.competition_id, p_seats, v_amount, p_reason, v_method,
    case when v_method = 'none' or p_door_desk is not null then 'done' else 'pending' end, p_by,
    case when p_door_desk is not null then p_by end, nullif(btrim(coalesce(p_door_desk, '')), ''),
    nullif(btrim(coalesce(p_note, '')), ''),
    case when v_method = 'none' or p_door_desk is not null then now() end)
  returning id into v_id;
  for v_ticket in
    select k.id, k.pass_id from public.tickets k
     where k.order_id = o.id and k.cancelled_at is null
     order by exists (select 1 from public.event_pass_scans s where s.pass_id = k.pass_id), k.seat desc
     limit p_seats
  loop
    update public.tickets set cancelled_at = now() where id = v_ticket.id;
    update public.event_passes set cancelled_at = now()
     where id = v_ticket.pass_id and cancelled_at is null;
  end loop;
  perform public.write_audit('tickets.refund', 'ticket_order:' || o.reference, null,
    jsonb_build_object('seats', p_seats, 'amount_cents', v_amount, 'reason', p_reason,
      'method', v_method, 'desk', p_door_desk), null);
  perform public.offer_waitlist(o.ticket_type_id);
  return v_id;
end
$$;

/** A cancelled event refunds every paid ticket and cancels orders still waiting (EV-45). */
create function public.competition_cancelled_refunds() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare o public.ticket_orders;
begin
  update public.ticket_orders set status = 'cancelled'
   where competition_id = new.id and status = 'awaiting_payment';
  for o in select * from public.ticket_orders x
            where x.competition_id = new.id and x.status = 'paid' and not x.sponsor
              and x.pay_method in ('card', 'invoice', 'cash', 'card_machine', 'free')
  loop
    if public.ticket_seats_held(o.id) > 0 then
      perform public.refund_ticket_seats(o.id, public.ticket_seats_held(o.id), 'event_cancelled',
        public.current_adult(), null, null);
    end if;
  end loop;
  -- Sponsors' money goes back too (the seats they paid for are no longer needed).
  for o in select * from public.ticket_orders x
            where x.competition_id = new.id and x.status = 'paid' and x.sponsor
  loop
    insert into public.ticket_refunds (order_id, competition_id, seats, amount_cents, reason,
      method, requested_by)
    values (o.id, o.competition_id, o.seats, o.total_cents, 'event_cancelled',
      case when o.pay_method = 'card' then 'provider' else 'eft' end, public.current_adult());
  end loop;
  return new;
end
$$;
create trigger competitions_cancelled_refunds
  after update of status on public.competitions
  for each row when (new.status = 'cancelled' and old.status <> 'cancelled')
  execute function public.competition_cancelled_refunds();

-- The ticket order for its buyer now shows its refunds and whether a refund can be asked for.
create or replace function public.ticket_order_json(o public.ticket_orders) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reference', o.reference, 'competition', o.competition_id, 'event', c.name,
    'ticket', t.name, 'kind', t.kind, 'seats', o.seats, 'unit_cents', o.unit_cents,
    'fee_cents', o.fee_cents, 'total_cents', o.total_cents, 'pay_method', o.pay_method,
    'sponsor', o.sponsor, 'status', o.status, 'created_at', o.created_at,
    'expires_at', o.expires_at, 'paid_at', o.paid_at, 'buyer_name', o.buyer_name,
    'seats_held', public.ticket_seats_held(o.id),
    'refund_block', public.ticket_refund_block(o.id),
    'refund_rule', c.refund_rule, 'refund_days', c.refund_days,
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('seats', r.seats,
                           'amount_cents', r.amount_cents, 'reason', r.reason,
                           'method', r.method, 'status', r.status, 'created_at', r.created_at)
                           order by r.created_at)
                           from public.ticket_refunds r where r.order_id = o.id), '[]'),
    'passes', coalesce((select jsonb_agg(public.pass_json(p) || jsonb_build_object(
                          'title', c.name, 'ticket', t.name, 'seat', k.seat,
                          'holder', k.holder_name,
                          'used', exists (select 1 from public.event_pass_scans s
                                           where s.pass_id = p.id)) order by k.seat)
                          from public.tickets k
                          join public.event_passes p on p.id = k.pass_id
                         where k.order_id = o.id and k.cancelled_at is null
                           and p.cancelled_at is null), '[]'))
    from public.competitions c, public.ticket_types t
   where c.id = o.competition_id and t.id = o.ticket_type_id
$$;

/** The order by its link, or by its signed-in buyer (or its organiser). */
create function public.ticket_order_for(p_reference text, p_token text) returns public.ticket_orders
language sql stable security definer
set search_path = ''
as $$
  select o.* from public.ticket_orders o
   where o.reference = upper(btrim(p_reference))
     and coalesce(o.token = p_token or o.buyer_user = public.current_adult(), false)
$$;

-- --- The buyer ------------------------------------------------------------------------------

/** A change-of-mind refund, where the event's rule allows it (EV-45). Returns the amount. */
create function public.request_ticket_refund(p_reference text, p_token text, p_seats int)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.ticket_orders := public.ticket_order_for(p_reference, p_token);
  v_block text;
  v_id uuid;
begin
  if o.id is null then
    raise exception 'order not found' using errcode = '22023';
  end if;
  v_block := public.ticket_refund_block(o.id);
  if v_block is not null then raise exception '%', v_block using errcode = '22023'; end if;
  if o.pay_method in ('cash', 'card_machine') then
    raise exception 'tickets bought at the door are refunded at the door' using errcode = '22023';
  end if;
  v_id := public.refund_ticket_seats(o.id, p_seats, 'change_of_mind', public.current_adult(),
    null, null);
  return (select r.amount_cents from public.ticket_refunds r where r.id = v_id);
end
$$;

/**
 * Transfers one seat to someone else (EV-45): its pass is cancelled and a new one made for the new
 * holder, opened by the returned link (id and token). Not for a seat already used.
 */
create function public.transfer_ticket(p_reference text, p_token text, p_seat int, p_name text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.ticket_orders := public.ticket_order_for(p_reference, p_token);
  k public.tickets;
  v_pass uuid;
  x public.ticket_transfers;
begin
  if o.id is null then
    raise exception 'order not found' using errcode = '22023';
  end if;
  if (select c.opens_at <= now() - interval '1 day' from public.competitions c
       where c.id = o.competition_id) then
    raise exception 'the event is over' using errcode = '22023';
  end if;
  select * into k from public.tickets t
   where t.order_id = o.id and t.seat = p_seat and t.cancelled_at is null for update;
  if k.id is null then
    raise exception 'no such seat' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_pass_scans s where s.pass_id = k.pass_id) then
    raise exception 'this ticket has been used' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'give the new holder''s name' using errcode = '22023';
  end if;
  update public.event_passes set cancelled_at = now() where id = k.pass_id;
  insert into public.event_passes (competition_id, kind, user_id)
  values (o.competition_id, 'ticket', null) returning id into v_pass;
  update public.tickets set pass_id = v_pass, holder_name = btrim(p_name), transferred_at = now()
   where id = k.id;
  insert into public.ticket_transfers (ticket_id, pass_id, name)
  values (k.id, v_pass, btrim(p_name)) returning * into x;
  perform public.write_audit('tickets.transfer', 'ticket_order:' || o.reference, null,
    jsonb_build_object('seat', p_seat), null);
  return jsonb_build_object('id', x.id, 'token', x.token);
end
$$;

/** A transferred ticket by its link: the new holder's pass (signed out too). */
create function public.ticket_transfer_view(p_id uuid, p_token text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('event', c.name, 'ticket', t.name, 'holder', x.name,
           'competition', c.id, 'opens_at', c.opens_at,
           'pass', case when p.cancelled_at is null then public.pass_json(p)
                          || jsonb_build_object('title', c.name, 'ticket', t.name, 'seat', k.seat)
                   end)
    from public.ticket_transfers x
    join public.tickets k on k.id = x.ticket_id
    join public.event_passes p on p.id = x.pass_id
    join public.ticket_orders o on o.id = k.order_id
    join public.ticket_types t on t.id = o.ticket_type_id
    join public.competitions c on c.id = o.competition_id
   where x.id = p_id and x.token = p_token
$$;

/** The new holder adds a transferred ticket to their account (its pass joins My event passes). */
create function public.claim_ticket_transfer(p_id uuid, p_token text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  update public.event_passes p set user_id = v_user
    from public.ticket_transfers x
   where x.id = p_id and x.token = p_token and p.id = x.pass_id and p.cancelled_at is null
     and p.user_id is null;
  if not found then
    raise exception 'this ticket can''t be added' using errcode = '22023';
  end if;
end
$$;

-- --- The organiser --------------------------------------------------------------------------

/** The organiser's refund rule for the event (EV-45). Audited. */
create function public.set_refund_rule(p_comp uuid, p_rule text, p_days int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets the refund rule' using errcode = '42501';
  end if;
  update public.competitions
     set refund_rule = p_rule, refund_days = case when p_rule = 'until_days' then p_days end
   where id = p_comp;
  perform public.write_audit('tickets.refund_rule', 'competition:' || p_comp, null,
    jsonb_build_object('rule', p_rule, 'days', p_days), null);
end
$$;

/** The event's refund rule, for the organiser's form. */
create function public.event_refund_rule(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets the refund rule' using errcode = '42501';
  end if;
  return (select jsonb_build_object('rule', c.refund_rule, 'days', c.refund_days)
            from public.competitions c where c.id = p_comp);
end
$$;

/** The organiser refunds seats of any paid order. Returns the amount. */
create function public.organiser_refund(p_reference text, p_seats int, p_note text)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.ticket_orders;
  v_id uuid;
begin
  select * into o from public.ticket_orders where reference = upper(btrim(p_reference));
  if o.id is null or not public.confirms_results(o.competition_id) then
    raise exception 'order not found' using errcode = '42501';
  end if;
  v_id := public.refund_ticket_seats(o.id, p_seats, 'organiser', public.current_adult(), null,
    p_note);
  return (select r.amount_cents from public.ticket_refunds r where r.id = v_id);
end
$$;

/** The organiser marks an EFT or cash refund paid back (or a card machine refund done). */
create function public.mark_ticket_refund_done(p_refund uuid, p_note text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare r public.ticket_refunds;
begin
  select * into r from public.ticket_refunds where id = p_refund for update;
  if r.id is null or not public.confirms_results(r.competition_id) then
    raise exception 'refund not found' using errcode = '42501';
  end if;
  if r.status <> 'pending' or r.method = 'provider' then
    raise exception 'card refunds are done by the payment provider' using errcode = '22023';
  end if;
  update public.ticket_refunds
     set status = 'done', done_at = now(), note = coalesce(nullif(btrim(coalesce(p_note, '')), ''), note)
   where id = r.id;
  perform public.write_audit('tickets.refund_done', 'ticket_refund:' || r.id, null,
    jsonb_build_object('method', r.method, 'amount_cents', r.amount_cents), null);
end
$$;

/** A door sale refunded at the door from the desk's cash box, or on the card machine (EV-44). */
create function public.door_refund(p_id uuid, p_reference text, p_seats int, p_desk text,
  p_note text) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.ticket_orders;
  v_id uuid;
begin
  if not public.sells_at_door(p_id) then
    raise exception 'you don''t sell at this event''s door' using errcode = '42501';
  end if;
  select * into o from public.ticket_orders
   where competition_id = p_id and reference = upper(btrim(p_reference));
  if o.id is null or o.pay_method not in ('cash', 'card_machine') then
    raise exception 'only tickets bought at the door are refunded here' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_desk, ''))) < 1 then
    raise exception 'give your desk' using errcode = '22023';
  end if;
  v_id := public.refund_ticket_seats(o.id, p_seats, 'organiser', public.current_adult(), p_desk,
    p_note);
  return (select r.amount_cents from public.ticket_refunds r where r.id = v_id);
end
$$;

-- Cash-up now takes away cash refunded from the desk's box (0286 had none yet).
create or replace function public.door_cashup_figures(p_id uuid, p_user uuid, p_desk text,
  p_day date) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with sales as (
    select o.* from public.ticket_orders o
     where o.competition_id = p_id and o.door_by = p_user and o.door_desk = p_desk
       and o.status = 'paid' and public.venue_day(o.paid_at) = p_day
  ), cash as (
    select e.* from public.door_cash_entries e
     where e.competition_id = p_id and e.user_id = p_user and e.desk = p_desk and e.day = p_day
  ), refunds as (
    select r.* from public.ticket_refunds r
     where r.competition_id = p_id and r.door_by = p_user and r.door_desk = p_desk
       and r.status = 'done' and public.venue_day(r.done_at) = p_day
  ), f as (
    select
      (select coalesce(sum(seats), 0) from sales)::int as tickets,
      (select coalesce(sum(seats), 0) from sales where pay_method = 'free')::int as free_tickets,
      (select coalesce(sum(total_cents), 0) from sales where pay_method = 'cash')::int as cash_cents,
      (select count(*) from sales where pay_method = 'cash')::int as cash_sales,
      (select coalesce(sum(total_cents), 0) from sales where pay_method = 'card_machine')::int
        as card_machine_cents,
      (select count(*) from sales where pay_method = 'card_machine')::int as card_machine_sales,
      (select coalesce(sum(total_cents), 0) from sales where pay_method = 'card')::int as link_cents,
      (select count(*) from sales where pay_method = 'card')::int as link_sales,
      (select coalesce(sum(amount_cents), 0) from cash where kind = 'float')::int as float_cents,
      (select coalesce(sum(amount_cents), 0) from cash where kind = 'in')::int as in_cents,
      (select coalesce(sum(amount_cents), 0) from cash where kind = 'out')::int as out_cents,
      (select coalesce(sum(amount_cents), 0) from refunds where method = 'cash')::int
        as cash_refund_cents,
      (select coalesce(sum(amount_cents), 0) from refunds where method = 'card_machine')::int
        as card_machine_refund_cents,
      (select count(*) from refunds)::int as refunds
  )
  select to_jsonb(f) || jsonb_build_object('expected_cash_cents',
           f.float_cents + f.cash_cents + f.in_cents - f.out_cents - f.cash_refund_cents)
    from f
$$;

/**
 * The organiser's dashboard (EV-49): tickets by type, money in by how it was paid, door sales,
 * refunds, no-shows, booking fees, and the refunds still to pay back. Audited.
 */
create function public.event_ticket_dashboard(p_comp uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sees the dashboard' using errcode = '42501';
  end if;
  with paid as (
    select o.* from public.ticket_orders o
     where o.competition_id = p_comp and o.status = 'paid'
  ), refunds as (
    select r.* from public.ticket_refunds r where r.competition_id = p_comp and r.status <> 'failed'
  ), held as (
    select k.pass_id from public.tickets k join paid o on o.id = k.order_id
     where k.cancelled_at is null and not o.sponsor
  )
  select jsonb_build_object(
    'name', (select c.name from public.competitions c where c.id = p_comp),
    'refund_rule', (select c.refund_rule from public.competitions c where c.id = p_comp),
    'refund_days', (select c.refund_days from public.competitions c where c.id = p_comp),
    'types', coalesce((select jsonb_agg(jsonb_build_object('name', t.name, 'kind', t.kind,
               'capacity', t.capacity,
               'sold', coalesce((select sum(o.seats) from paid o
                                  where o.ticket_type_id = t.id and not o.sponsor), 0),
               'refunded', coalesce((select sum(r.seats) from refunds r
                                      join public.ticket_orders o on o.id = r.order_id
                                     where o.ticket_type_id = t.id and not o.sponsor), 0),
               'sponsored', coalesce((select sum(o.seats) from paid o
                                       where o.ticket_type_id = t.id and o.sponsor), 0))
               order by t.created_at)
               from public.ticket_types t where t.competition_id = p_comp), '[]'),
    'money', jsonb_build_object(
      'card', (select coalesce(sum(total_cents), 0) from paid
                where pay_method = 'card' and door_by is null),
      'link', (select coalesce(sum(total_cents), 0) from paid
                where pay_method = 'card' and door_by is not null),
      'invoice', (select coalesce(sum(total_cents), 0) from paid where pay_method = 'invoice'),
      'cash', (select coalesce(sum(total_cents), 0) from paid where pay_method = 'cash'),
      'card_machine', (select coalesce(sum(total_cents), 0) from paid
                        where pay_method = 'card_machine'),
      'refunded', (select coalesce(sum(amount_cents), 0) from refunds where status = 'done'),
      'refunds_pending', (select coalesce(sum(amount_cents), 0) from refunds
                           where status = 'pending'),
      'booking_fees', (select coalesce(sum(fee_cents), 0) from paid),
      'fees_by_buyer', (select coalesce(sum(fee_cents), 0) from paid o
                         join public.competitions c on c.id = o.competition_id
                        where c.fee_paid_by = 'buyer')),
    'door_sales', (select count(*) from paid where door_by is not null),
    'door_seats', (select coalesce(sum(seats), 0) from paid where door_by is not null),
    'passes', (select count(*) from held),
    'arrived', (select count(*) from held h
                 where exists (select 1 from public.event_pass_scans s
                                where s.pass_id = h.pass_id and s.direction = 'in')),
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('id', r.id,
                 'reference', o.reference, 'seats', r.seats, 'amount_cents', r.amount_cents,
                 'reason', r.reason, 'method', r.method, 'status', r.status,
                 'created_at', r.created_at) order by r.created_at desc)
                 from refunds r join public.ticket_orders o on o.id = r.order_id), '[]'))
    into v_out;
  perform public.write_audit('tickets.dashboard', 'competition:' || p_comp, null, null, null);
  return v_out;
end
$$;

/**
 * The payout statement's lines for the organiser's books (EV-49): every paid order and every
 * refund, with the booking fee and what is theirs. Audited.
 */
create function public.event_payout_lines(p_comp uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sees the payout statement' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x order by x ->> 'at', x ->> 'reference'), '[]') into v_out from (
    select jsonb_build_object('at', o.paid_at, 'reference', o.reference, 'line', 'sale',
             'ticket', t.name, 'method', case when o.door_by is not null and o.pay_method = 'card'
                                              then 'link' else o.pay_method end,
             'seats', o.seats, 'gross_cents', o.total_cents, 'fee_cents', o.fee_cents,
             'fee_by', o.fee_by,
             'net_cents', o.total_cents - case when c.fee_paid_by = 'buyer' or o.fee_by <> 'none'
                                                then o.fee_cents else 0 end) as x
      from public.ticket_orders o
      join public.ticket_types t on t.id = o.ticket_type_id
      join public.competitions c on c.id = o.competition_id
     where o.competition_id = p_comp and o.status = 'paid' and o.total_cents > 0
    union all
    select jsonb_build_object('at', coalesce(r.done_at, r.created_at), 'reference', o.reference,
             'line', 'refund', 'ticket', t.name, 'method', r.method, 'seats', r.seats,
             'gross_cents', -r.amount_cents, 'fee_cents', 0, 'fee_by', o.fee_by,
             'net_cents', -r.amount_cents, 'status', r.status)
      from public.ticket_refunds r
      join public.ticket_orders o on o.id = r.order_id
      join public.ticket_types t on t.id = o.ticket_type_id
     where r.competition_id = p_comp and r.status <> 'failed' and r.amount_cents > 0) q;
  perform public.write_audit('tickets.payout', 'competition:' || p_comp, null, null, null);
  return v_out;
end
$$;

-- --- The shop service (card refunds through the provider) -------------------------------------

/** Card refunds waiting for the provider (service role): the refund and the payment it reverses. */
create function public.ticket_refunds_due() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reference', o.reference,
           'amount_cents', r.amount_cents, 'provider', p.provider,
           'payment_ref', p.provider_ref, 'payee', o.payee_org) order by r.created_at), '[]')
    from public.ticket_refunds r
    join public.ticket_orders o on o.id = r.order_id
    join lateral (select x.* from public.ticket_payments x
                   where x.order_id = o.id and x.status = 'succeeded'
                   order by x.updated_at desc limit 1) p on true
   where r.status = 'pending' and r.method = 'provider'
$$;

/** The shop service records the provider's answer to a refund (service role). */
create function public.ticket_refund_result(p_refund uuid, p_ok boolean, p_provider_ref text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  update public.ticket_refunds
     set status = case when p_ok then 'done' else 'failed' end,
         done_at = case when p_ok then now() end,
         provider_ref = p_provider_ref
   where id = p_refund and status = 'pending' and method = 'provider';
  if found then
    perform public.write_audit('tickets.refund_result', 'ticket_refund:' || p_refund, null,
      jsonb_build_object('ok', p_ok), null);
  end if;
end
$$;

revoke all on function public.ticket_seats_held(uuid), public.ticket_refund_amount(uuid, int),
  public.ticket_refund_block(uuid),
  public.refund_ticket_seats(uuid, int, text, uuid, text, text),
  public.competition_cancelled_refunds(), public.ticket_order_for(text, text),
  public.request_ticket_refund(text, text, int), public.transfer_ticket(text, text, int, text),
  public.ticket_transfer_view(uuid, text), public.claim_ticket_transfer(uuid, text),
  public.set_refund_rule(uuid, text, int), public.event_refund_rule(uuid),
  public.organiser_refund(text, int, text),
  public.mark_ticket_refund_done(uuid, text), public.door_refund(uuid, text, int, text, text),
  public.event_ticket_dashboard(uuid), public.event_payout_lines(uuid),
  public.ticket_refunds_due(), public.ticket_refund_result(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.request_ticket_refund(text, text, int),
  public.transfer_ticket(text, text, int, text), public.ticket_transfer_view(uuid, text)
  to anon, authenticated;
grant execute on function public.claim_ticket_transfer(uuid, text),
  public.set_refund_rule(uuid, text, int), public.event_refund_rule(uuid),
  public.organiser_refund(text, int, text),
  public.mark_ticket_refund_done(uuid, text), public.door_refund(uuid, text, int, text, text),
  public.event_ticket_dashboard(uuid), public.event_payout_lines(uuid)
  to authenticated;
grant execute on function public.ticket_refunds_due(), public.ticket_refund_result(uuid, boolean, text)
  to service_role;
