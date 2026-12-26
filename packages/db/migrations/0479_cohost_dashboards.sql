-- Event builder EV-PAY-c3 (docs/specs/event-builder.md EV-73, EV-49; owner 2026-12-21): on a
-- co-hosted event each host's dashboard and payout statement show only its own sales: the ticket
-- types it hosts (0472), with their orders, door sales, refunds and arrivals. The lead host also
-- sees each co-host's totals (seats, money in, refunds), never their buyers, references or lines.
--
-- * ticket_host_may(comp, host): the lead host (null) is the event's organiser (confirms_results);
--   a co-host is an organiser of that organisation that hosts a ticket type on the event or is
--   still joined (a co-host who left keeps its own books).
-- * event_ticket_dashboard and event_payout_lines (0287, 0470) now cover the lead host's own
--   types only, and the dashboard adds 'cohosts': each co-host's totals.
-- * cohost_ticket_dashboard and cohost_payout_lines: the same for one co-host, for its own
--   organisers only (the lead host can't ask for them).
-- * Each host refunds and marks paid back only its own orders (organiser_refund,
--   mark_ticket_refund_done): the money is that host's.
-- On an event without co-hosts every type is the lead host's, so nothing changes there.

/** May the signed-in adult see and refund p_host's ticket sales on p_comp (null: the lead host)? */
create function public.ticket_host_may(p_comp uuid, p_host uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select case
    when p_host is null
      or p_host = (select c.organisation_id from public.competitions c where c.id = p_comp)
      then public.confirms_results(p_comp)
    else public.can_organise(p_host)
         and (public.is_cohost(p_comp, p_host)
              or exists (select 1 from public.ticket_types t
                          where t.competition_id = p_comp and t.host_org = p_host))
  end
$$;

/** The host (null: the lead) of a ticket order's type. Internal. */
create function public.ticket_order_host(p_order uuid) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select t.host_org from public.ticket_orders o
    join public.ticket_types t on t.id = o.ticket_type_id
   where o.id = p_order
$$;

/** One host's dashboard (EV-49) on p_comp: its own types only (null: the lead host). Internal. */
create function public.host_ticket_dashboard_of(p_comp uuid, p_host uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with mine as (
    select t.* from public.ticket_types t
     where t.competition_id = p_comp and t.host_org is not distinct from p_host
  ), paid as (
    select o.* from public.ticket_orders o join mine t on t.id = o.ticket_type_id
     where o.competition_id = p_comp and o.status = 'paid'
  ), refunds as (
    select r.* from public.ticket_refunds r
      join public.ticket_orders o on o.id = r.order_id
      join mine t on t.id = o.ticket_type_id
     where r.competition_id = p_comp and r.status <> 'failed'
  ), held as (
    select k.pass_id from public.tickets k join paid o on o.id = k.order_id
     where k.cancelled_at is null and not o.sponsor
  )
  select jsonb_build_object(
    'name', (select c.name from public.competitions c where c.id = p_comp),
    'host', (select o.name from public.organisations o
              where o.id = coalesce(p_host,
                (select c.organisation_id from public.competitions c where c.id = p_comp))),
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
               order by t.created_at) from mine t), '[]'),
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
$$;

/** One host's payout statement lines (0470) on p_comp: its own types only. Internal. */
create function public.host_payout_lines_of(p_comp uuid, p_host uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x order by x ->> 'at', x ->> 'reference'), '[]') from (
    select jsonb_build_object('at', o.paid_at, 'reference', o.reference, 'line', 'sale',
             'ticket', t.name, 'method', case when o.door_by is not null and o.pay_method = 'card'
                                              then 'link' else o.pay_method end,
             'seats', o.seats, 'gross_cents', o.total_cents, 'fee_cents', o.fee_cents,
             'fee_by', o.fee_by,
             'net_cents', o.total_cents - case when o.fee_by = 'host' then 0
                                               when c.fee_paid_by = 'buyer' or o.fee_by <> 'none'
                                                then o.fee_cents else 0 end) as x
      from public.ticket_orders o
      join public.ticket_types t on t.id = o.ticket_type_id
      join public.competitions c on c.id = o.competition_id
     where o.competition_id = p_comp and o.status = 'paid' and o.total_cents > 0
       and t.host_org is not distinct from p_host
    union all
    select jsonb_build_object('at', coalesce(r.done_at, r.created_at), 'reference', o.reference,
             'line', 'refund', 'ticket', t.name, 'method', r.method, 'seats', r.seats,
             'gross_cents', -r.amount_cents, 'fee_cents', 0, 'fee_by', o.fee_by,
             'net_cents', -r.amount_cents, 'status', r.status)
      from public.ticket_refunds r
      join public.ticket_orders o on o.id = r.order_id
      join public.ticket_types t on t.id = o.ticket_type_id
     where r.competition_id = p_comp and r.status <> 'failed' and r.amount_cents > 0
       and t.host_org is not distinct from p_host) q
$$;

/**
 * Each co-host's totals on p_comp, for the lead host (EV-73): seats sold, money in, refunds paid
 * and still to pay, never its buyers or order references. Internal.
 */
create function public.cohost_ticket_totals(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('organisation', h.id, 'name', h.name,
           'joined', public.is_cohost(p_comp, h.id),
           'seats', coalesce((select sum(o.seats) from public.ticket_orders o
                               join public.ticket_types t on t.id = o.ticket_type_id
                              where t.competition_id = p_comp and t.host_org = h.id
                                and o.status = 'paid' and not o.sponsor), 0),
           'money_in', coalesce((select sum(o.total_cents) from public.ticket_orders o
                                  join public.ticket_types t on t.id = o.ticket_type_id
                                 where t.competition_id = p_comp and t.host_org = h.id
                                   and o.status = 'paid'), 0),
           'refunded', coalesce((select sum(r.amount_cents) from public.ticket_refunds r
                                  join public.ticket_orders o on o.id = r.order_id
                                  join public.ticket_types t on t.id = o.ticket_type_id
                                 where t.competition_id = p_comp and t.host_org = h.id
                                   and r.status = 'done'), 0),
           'refunds_pending', coalesce((select sum(r.amount_cents) from public.ticket_refunds r
                                         join public.ticket_orders o on o.id = r.order_id
                                         join public.ticket_types t on t.id = o.ticket_type_id
                                        where t.competition_id = p_comp and t.host_org = h.id
                                          and r.status = 'pending'), 0))
           order by lower(h.name)), '[]')
    from (select distinct o.id, o.name from public.organisations o
           where o.id in (select t.host_org from public.ticket_types t
                           where t.competition_id = p_comp and t.host_org is not null)
              or o.id in (select x.organisation_id from public.event_cohosts x
                           where x.competition_id = p_comp and x.status = 'joined')) h
$$;

/** The lead host's dashboard (0287): its own sales, and each co-host's totals. Audited. */
create or replace function public.event_ticket_dashboard(p_comp uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sees the dashboard' using errcode = '42501';
  end if;
  v_out := public.host_ticket_dashboard_of(p_comp, null)
           || jsonb_build_object('cohosts', public.cohost_ticket_totals(p_comp));
  perform public.write_audit('tickets.dashboard', 'competition:' || p_comp, null, null, null);
  return v_out;
end
$$;

/** The lead host's payout statement lines (0470): its own sales only. Audited. */
create or replace function public.event_payout_lines(p_comp uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sees the payout statement' using errcode = '42501';
  end if;
  v_out := public.host_payout_lines_of(p_comp, null);
  perform public.write_audit('tickets.payout', 'competition:' || p_comp, null, null, null);
  return v_out;
end
$$;

/** A co-host's own dashboard on p_comp, for its own organisers only. Audited. */
create function public.cohost_ticket_dashboard(p_comp uuid, p_org uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if p_org is null
     or p_org = (select c.organisation_id from public.competitions c where c.id = p_comp)
     or not public.ticket_host_may(p_comp, p_org) then
    raise exception 'a host sees only its own sales' using errcode = '42501';
  end if;
  v_out := public.host_ticket_dashboard_of(p_comp, p_org);
  perform public.write_audit('tickets.dashboard', 'competition:' || p_comp, null,
    jsonb_build_object('host', p_org), null);
  return v_out;
end
$$;

/** A co-host's own payout statement lines on p_comp, for its own organisers only. Audited. */
create function public.cohost_payout_lines(p_comp uuid, p_org uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if p_org is null
     or p_org = (select c.organisation_id from public.competitions c where c.id = p_comp)
     or not public.ticket_host_may(p_comp, p_org) then
    raise exception 'a host sees only its own sales' using errcode = '42501';
  end if;
  v_out := public.host_payout_lines_of(p_comp, p_org);
  perform public.write_audit('tickets.payout', 'competition:' || p_comp, null,
    jsonb_build_object('host', p_org), null);
  return v_out;
end
$$;

/** A host refunds one of its own orders by reference (0287): the money is that host's. */
create or replace function public.organiser_refund(p_reference text, p_seats int, p_note text)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.ticket_orders;
  v_id uuid;
begin
  select * into o from public.ticket_orders where reference = upper(btrim(p_reference));
  if o.id is null
     or not public.ticket_host_may(o.competition_id, public.ticket_order_host(o.id)) then
    raise exception 'order not found' using errcode = '42501';
  end if;
  v_id := public.refund_ticket_seats(o.id, p_seats, 'organiser', public.current_adult(), null,
    p_note);
  return (select r.amount_cents from public.ticket_refunds r where r.id = v_id);
end
$$;

/** A host marks one of its own EFT, cash or card machine refunds paid back (0287). */
create or replace function public.mark_ticket_refund_done(p_refund uuid, p_note text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare r public.ticket_refunds;
begin
  select * into r from public.ticket_refunds where id = p_refund for update;
  if r.id is null
     or not public.ticket_host_may(r.competition_id, public.ticket_order_host(r.order_id)) then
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

revoke all on function public.ticket_host_may(uuid, uuid), public.ticket_order_host(uuid),
  public.host_ticket_dashboard_of(uuid, uuid), public.host_payout_lines_of(uuid, uuid),
  public.cohost_ticket_totals(uuid), public.cohost_ticket_dashboard(uuid, uuid),
  public.cohost_payout_lines(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.cohost_ticket_dashboard(uuid, uuid),
  public.cohost_payout_lines(uuid, uuid) to authenticated;
