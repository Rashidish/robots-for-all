-- Event builder EV-PAY-d2 (docs/specs/event-builder.md EV-79, EV-46; owner 2026-12-21): sales-based
-- fees invoiced monthly, a credit limit per organiser and a deposit for large events. Builds on the
-- host invoices of 0489.
--
-- * Sales-based fees: our service fee on each paid ticket sold through a host's own linked checkout
--   (card orders paid into the host's account, EV-72) is worked out at the rate the back office
--   sets for the host's kind of organiser (Shop → Event tickets, `ticket_fees`: a fixed amount
--   and/or a percentage of the ticket's price, never of the host's own booking fee). Once a month,
--   for the month before, each host gets one invoice: its sales by event, less the fee on tickets
--   refunded through the provider that month, due after its payment terms. No fee, no invoice. The
--   fee is never taken from ticket money (EV-46). Our own events and foundations are not invoiced
--   here (foundations stay on their licence's monthly invoice, EV-65).
-- * Credit limit: the owner may set one per organisation. A services order by invoice that would
--   take the host's open invoices over it is refused (pay by card, or pay an open invoice first),
--   and while its open invoices are over the limit it can't start a new paid event (as with an
--   overdue invoice, 0489; existing events keep running and refunds still work).
-- * Deposit: for a large event the owner may ask the lead host for a deposit, invoiced like the
--   rest and due after its terms; the event opens only once it is paid. How a deposit is credited
--   or returned follows the organiser agreement and is recorded by hand.
-- Every invoice, payment, limit and deposit is in the audit log.

-- --- Invoices of three kinds ----------------------------------------------------------------------

alter table public.host_invoices drop constraint host_invoices_kind_check;
alter table public.host_invoices
  add constraint host_invoices_kind_check check (kind in ('prepay', 'sales', 'deposit')),
  alter column order_id drop not null,
  alter column competition_id drop not null,
  -- sales: the month the fees are for (its first day) and the lines by event.
  add column period date check (period is null or extract(day from period) = 1),
  add column lines jsonb not null default '[]' check (jsonb_typeof(lines) = 'array'),
  add constraint host_invoices_kind_shape check (
    (kind = 'prepay' and order_id is not null and competition_id is not null and period is null)
    or (kind = 'sales' and order_id is null and period is not null and organisation_id is not null)
    or (kind = 'deposit' and order_id is null and competition_id is not null and period is null));
create unique index host_invoices_sales_month on public.host_invoices (organisation_id, period)
  where kind = 'sales';
create unique index host_invoices_deposit_open on public.host_invoices (competition_id)
  where kind = 'deposit' and status = 'open';

/** Issue an invoice that has no services order (sales, deposit). Internal. Returns its number. */
create function public.issue_host_invoice_plain(p_kind text, p_org uuid, p_comp uuid,
  p_period date, p_lines jsonb, p_cents int) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_no text := public.new_invoice_number();
  v_today date := public.sa_today();
begin
  insert into public.host_invoices (number, organisation_id, kind, competition_id, period, lines,
    total_cents, issued_on, due_on)
  values (v_no, p_org, p_kind, p_comp, p_period, coalesce(p_lines, '[]'), p_cents, v_today,
    v_today + public.host_terms_days(p_org));
  perform public.write_audit('events.invoice_issued', 'host_invoice:' || v_no, null,
    jsonb_build_object('kind', p_kind, 'organisation', p_org, 'competition', p_comp,
      'period', p_period, 'total_cents', p_cents, 'terms_days', public.host_terms_days(p_org)),
    null);
  return v_no;
end
$$;

-- --- Sales-based fees, invoiced monthly ----------------------------------------------------------

/** Our fee on p_seats tickets of p_unit cents each, at the rate for kind p_kind. Internal. */
create function public.host_sales_fee(p_kind text, p_seats int, p_unit int) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select p_seats * (f.fixed_cents + round(p_unit * f.percent_bp / 10000.0)::int)
                     from public.ticket_fees f where f.organiser = p_kind), 0)
$$;

/**
 * The sales-based fees of every host for the month starting p_month (Africa/Johannesburg): one
 * row per host and event with tickets sold and refunded through its own checkout. Internal.
 */
create function public.host_sales_fees(p_month date)
returns table (organisation_id uuid, competition_id uuid, event text, seats int, sales_cents int,
  refunded_seats int, fee_cents int)
language sql stable security definer
set search_path = ''
as $$
  with bounds as (
    select (p_month::timestamp at time zone 'Africa/Johannesburg') as from_at,
           ((p_month + interval '1 month')::timestamp at time zone 'Africa/Johannesburg') as to_at
  ),
  hosts as (
    -- Outside organisers' events only; foundations stay on their licence's invoice.
    select o.id, o.kind::text as kind from public.organisations o
     where o.kind::text not in ('foundation')
  ),
  sold as (
    select t.payee_org as org, t.competition_id as comp, sum(t.seats)::int as seats,
           sum(t.seats * t.unit_cents)::int as sales,
           sum(public.host_sales_fee(h.kind, t.seats, t.unit_cents))::int as fee
      from public.ticket_orders t
      join hosts h on h.id = t.payee_org
      join public.competitions c on c.id = t.competition_id and not c.official
      cross join bounds b
     where t.status = 'paid' and t.pay_method = 'card' and t.unit_cents > 0
       and t.paid_at >= b.from_at and t.paid_at < b.to_at
     group by 1, 2
  ),
  refunded as (
    select t.payee_org as org, t.competition_id as comp, sum(r.seats)::int as seats,
           sum(public.host_sales_fee(h.kind, r.seats, t.unit_cents))::int as fee
      from public.ticket_refunds r
      join public.ticket_orders t on t.id = r.order_id
      join hosts h on h.id = t.payee_org
      join public.competitions c on c.id = t.competition_id and not c.official
      cross join bounds b
     where r.status = 'done' and r.method = 'provider' and t.pay_method = 'card'
       and t.unit_cents > 0 and r.done_at >= b.from_at and r.done_at < b.to_at
     group by 1, 2
  )
  select coalesce(s.org, f.org), coalesce(s.comp, f.comp), c.name,
         coalesce(s.seats, 0), coalesce(s.sales, 0), coalesce(f.seats, 0),
         coalesce(s.fee, 0) - coalesce(f.fee, 0)
    from sold s
    full join refunded f on f.org = s.org and f.comp = s.comp
    join public.competitions c on c.id = coalesce(s.comp, f.comp)
$$;

/**
 * Issue the monthly invoice of sales-based fees for the month starting p_month to every host that
 * owes a fee and has none for that month yet. A month that has not ended is refused. Internal: the
 * shop service runs it daily for the month before, and the back office through
 * issue_host_sales_invoices. Returns how many were issued.
 */
create function public.issue_host_sales_invoices_for(p_month date) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_count int := 0;
  r record;
begin
  if v_month + interval '1 month' > public.sa_today() then
    raise exception 'that month has not ended' using errcode = '22023';
  end if;
  for r in
    select f.organisation_id as org, sum(f.fee_cents)::int as total,
           jsonb_agg(jsonb_build_object('competition', f.competition_id, 'event', f.event,
             'seats', f.seats, 'sales_cents', f.sales_cents, 'refunded_seats', f.refunded_seats,
             'fee_cents', f.fee_cents) order by f.event) as lines
      from public.host_sales_fees(v_month) f
     group by f.organisation_id
  loop
    continue when r.total <= 0;
    continue when exists (select 1 from public.host_invoices i
                           where i.kind = 'sales' and i.organisation_id = r.org
                             and i.period = v_month);
    perform public.issue_host_invoice_plain('sales', r.org, null, v_month, r.lines, r.total);
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

/** The shop service, daily: last month's sales invoices (none twice). */
create function public.shop_issue_host_sales_invoices() returns integer
language sql volatile security definer
set search_path = ''
as $$
  select public.issue_host_sales_invoices_for(
    (date_trunc('month', public.sa_today()) - interval '1 month')::date)
$$;

/** The back office: issue a month's sales invoices now (the month must have ended). */
create function public.issue_host_sales_invoices(p_month date) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return public.issue_host_sales_invoices_for(p_month);
end
$$;

-- --- Credit limit ---------------------------------------------------------------------------------

create table public.host_credit_limits (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  limit_cents integer not null check (limit_cents between 0 and 100000000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.host_credit_limits enable row level security;
revoke all on public.host_credit_limits from public, anon, authenticated;

/** What the host owes on open invoices. Internal. */
create function public.host_open_cents(p_org uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select sum(i.total_cents)::int from public.host_invoices i
                    where i.organisation_id = p_org and i.status = 'open'), 0)
$$;

/** Are the host's open invoices over its credit limit? Internal. */
create function public.host_over_credit(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select public.host_open_cents(p_org) > l.limit_cents
                     from public.host_credit_limits l where l.organisation_id = p_org), false)
$$;

/** A services order by invoice may not take the host over its credit limit. */
create function public.event_service_orders_credit_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_limit int;
begin
  if new.method = 'invoice' and new.status = 'awaiting_payment' and new.organisation_id is not null
  then
    select l.limit_cents into v_limit from public.host_credit_limits l
     where l.organisation_id = new.organisation_id;
    if v_limit is not null
       and public.host_open_cents(new.organisation_id) + new.total_cents > v_limit then
      raise exception 'this order would go over your credit limit: pay by card, or pay an open invoice first'
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;
create trigger event_service_orders_credit before insert on public.event_service_orders
  for each row execute function public.event_service_orders_credit_guard();

/** The owner sets an organisation's credit limit (null: no limit). */
create function public.set_host_credit_limit(p_org uuid, p_cents int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets credit limits' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organisations o where o.id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_cents is null then
    delete from public.host_credit_limits where organisation_id = p_org;
  elsif p_cents not between 0 and 100000000 then
    raise exception 'a credit limit is R0 to R1 000 000' using errcode = '22023';
  else
    insert into public.host_credit_limits (organisation_id, limit_cents, updated_by)
    values (p_org, p_cents, public.current_adult())
    on conflict (organisation_id) do update set limit_cents = excluded.limit_cents,
      updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform public.write_audit('events.credit_limit', 'organisation:' || p_org, null,
    jsonb_build_object('limit_cents', p_cents), null);
end
$$;

-- The overdue rule of 0489 now also holds while the host is over its credit limit.
create or replace function public.ticket_types_overdue_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_host uuid;
begin
  if new.kind = 'paid' and (tg_op = 'INSERT' or old.kind <> 'paid') then
    select coalesce(new.host_org, c.organisation_id) into v_host
      from public.competitions c where c.id = new.competition_id;
    if (public.host_invoice_overdue(v_host) or public.host_over_credit(v_host))
       and not exists (select 1 from public.ticket_types x
                        where x.competition_id = new.competition_id and x.id <> new.id
                          and x.kind = 'paid'
                          and coalesce(x.host_org, (select c.organisation_id
                                                      from public.competitions c
                                                     where c.id = x.competition_id))
                              = v_host) then
      if public.host_invoice_overdue(v_host) then
        raise exception 'an invoice is overdue: pay it before you sell paid tickets on a new event'
          using errcode = '22023';
      end if;
      raise exception 'your open invoices are over your credit limit: pay one before you sell paid tickets on a new event'
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;

-- --- Deposit for large events ---------------------------------------------------------------------

/**
 * The owner asks the lead host of an outside organiser's event for a deposit (0 or null removes an
 * unpaid one). A paid deposit is not changed here.
 */
create function public.set_event_deposit(p_comp uuid, p_cents int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_kind text;
  v_no text;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner asks for a deposit' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_comp;
  if c.id is null then raise exception 'no such event' using errcode = '22023'; end if;
  select o.kind::text into v_kind from public.organisations o where o.id = c.organisation_id;
  if c.official or v_kind is distinct from 'organiser' then
    raise exception 'a deposit is for an outside organiser''s event' using errcode = '22023';
  end if;
  if c.status not in ('draft', 'open') then
    raise exception 'the event has ended or been cancelled' using errcode = '22023';
  end if;
  if p_cents is not null and p_cents not between 0 and 100000000 then
    raise exception 'a deposit is R0 to R1 000 000' using errcode = '22023';
  end if;
  if exists (select 1 from public.host_invoices i
              where i.competition_id = p_comp and i.kind = 'deposit' and i.status = 'paid') then
    raise exception 'the deposit is already paid' using errcode = '22023';
  end if;
  update public.host_invoices set status = 'void'
   where competition_id = p_comp and kind = 'deposit' and status = 'open'
  returning number into v_no;
  if v_no is not null then
    perform public.write_audit('events.invoice_void', 'host_invoice:' || v_no, null,
      jsonb_build_object('kind', 'deposit'), null);
  end if;
  if coalesce(p_cents, 0) > 0 then
    perform public.issue_host_invoice_plain('deposit', c.organisation_id, p_comp, null, '[]',
      p_cents);
  end if;
  perform public.write_audit('events.deposit', 'competition:' || p_comp, null,
    jsonb_build_object('deposit_cents', coalesce(p_cents, 0)), null);
end
$$;

/** An event with an unpaid deposit doesn't open. */
create function public.competitions_deposit_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status <> 'open')
     and exists (select 1 from public.host_invoices i
                  where i.competition_id = new.id and i.kind = 'deposit' and i.status = 'open')
  then
    raise exception 'pay the event''s deposit before it opens' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger competitions_deposit before insert or update of status on public.competitions
  for each row execute function public.competitions_deposit_guard();

-- --- Paying an invoice without a services order --------------------------------------------------

/** The money for an invoice is in (EFT): a services invoice with its order, others on their own. */
create or replace function public.mark_host_invoice_paid(p_number text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare i public.host_invoices;
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  select * into i from public.host_invoices
   where number = upper(btrim(p_number)) and status = 'open';
  if i.id is null then
    raise exception 'no open invoice with that number' using errcode = '22023';
  end if;
  if i.order_id is not null then
    update public.event_service_orders set status = 'paid', paid_at = now()
     where id = i.order_id and status = 'awaiting_payment';
  else
    update public.host_invoices set status = 'paid', paid_at = now(), paid_via = 'eft'
     where id = i.id;
    perform public.write_audit('events.invoice_paid', 'host_invoice:' || i.number, null,
      jsonb_build_object('kind', i.kind, 'total_cents', i.total_cents), null);
  end if;
end
$$;

-- --- What the host and the back office see ------------------------------------------------------

create function public.host_invoice_json(i public.host_invoices) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object('number', i.number, 'kind', i.kind, 'period', i.period,
    'event', (select c.name from public.competitions c where c.id = i.competition_id),
    'lines', i.lines, 'total_cents', i.total_cents, 'issued_on', i.issued_on, 'due_on', i.due_on,
    'status', i.status, 'overdue', i.status = 'open' and i.due_on < public.sa_today(),
    'paid_at', i.paid_at)
$$;

/** The host's own invoices, its terms and credit limit: for its admins. */
create function public.my_host_invoices(p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin sees this' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'invoices', coalesce((select jsonb_agg(public.host_invoice_json(i)
                  order by i.issued_on desc, i.number)
                  from public.host_invoices i
                 where i.organisation_id = p_org and i.status <> 'void'), '[]'),
    'terms_days', public.host_terms_days(p_org),
    'credit_limit_cents', (select l.limit_cents from public.host_credit_limits l
                            where l.organisation_id = p_org),
    'open_cents', public.host_open_cents(p_org),
    'blocked', public.host_invoice_overdue(p_org) or public.host_over_credit(p_org));
end
$$;

/** Competitions → Host invoices, with every kind, the credit limits and the events for deposits. */
create or replace function public.host_invoices_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('number', i.number,
                  'kind', i.kind, 'period', i.period, 'lines', i.lines,
                  'organisation', g.name, 'organisation_id', i.organisation_id,
                  'event', c.name, 'order', o.reference, 'total_cents', i.total_cents,
                  'issued_on', i.issued_on, 'due_on', i.due_on, 'status', i.status,
                  'overdue', i.status = 'open' and i.due_on < public.sa_today(),
                  'paid_via', i.paid_via, 'paid_at', i.paid_at, 'reminders', i.reminders,
                  'reminded_at', i.reminded_at)
                  order by i.issued_on desc, i.number desc)
                  from public.host_invoices i
                  left join public.event_service_orders o on o.id = i.order_id
                  left join public.competitions c on c.id = i.competition_id
                  left join public.organisations g on g.id = i.organisation_id), '[]'),
    'terms', coalesce((select jsonb_agg(jsonb_build_object('organisation_id', t.organisation_id,
               'organisation', g.name, 'days', t.days) order by g.name)
               from public.host_payment_terms t
               join public.organisations g on g.id = t.organisation_id), '[]'),
    'limits', coalesce((select jsonb_agg(jsonb_build_object('organisation_id', l.organisation_id,
               'organisation', g.name, 'limit_cents', l.limit_cents,
               'open_cents', public.host_open_cents(l.organisation_id)) order by g.name)
               from public.host_credit_limits l
               join public.organisations g on g.id = l.organisation_id), '[]'),
    -- Outside organisers' events not yet over, with their ticket places, for a deposit.
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
               'organisation', g.name, 'status', c.status,
               'places', (select coalesce(sum(tt.capacity), 0) from public.ticket_types tt
                           where tt.competition_id = c.id)) order by c.opens_at desc)
               from public.competitions c
               join public.organisations g on g.id = c.organisation_id
              where not c.official and g.kind::text = 'organiser'
                and c.status in ('draft', 'open')), '[]'),
    'default_days', 14);
end
$$;

revoke all on function public.issue_host_invoice_plain(text, uuid, uuid, date, jsonb, int),
  public.host_sales_fee(text, int, int), public.host_sales_fees(date),
  public.issue_host_sales_invoices_for(date), public.shop_issue_host_sales_invoices(),
  public.issue_host_sales_invoices(date), public.host_open_cents(uuid),
  public.host_over_credit(uuid), public.event_service_orders_credit_guard(),
  public.set_host_credit_limit(uuid, int), public.set_event_deposit(uuid, int),
  public.competitions_deposit_guard(), public.host_invoice_json(public.host_invoices),
  public.my_host_invoices(uuid)
  from public, anon, authenticated;
grant execute on function public.shop_issue_host_sales_invoices() to service_role;
grant execute on function public.issue_host_sales_invoices(date),
  public.set_host_credit_limit(uuid, int), public.set_event_deposit(uuid, int),
  public.my_host_invoices(uuid)
  to authenticated;
