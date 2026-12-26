-- Event builder EV-PAY-d1 (docs/specs/event-builder.md EV-79, EV-46; owner 2026-12-21): our
-- service fees on the host's invoice, with payment terms and the overdue rule.
--
-- * Every services order a host places by invoice (EV-47, the lead host's or a co-host's, EV-74)
--   gets an invoice: a number (INV-YYYY-XXXXXX), the issue date, and a due date the host's payment
--   terms after it (14 days unless the owner sets other terms for that organisation). Fixed
--   services are prepaid: the event still opens only once its services are paid (0288, 0482).
-- * The invoice follows its order: paid when the order is paid (by EFT, marked in the back office;
--   or through our own card checkout, 0290), void when the order is cancelled.
-- * An invoice still open after its due date is overdue. While a host has one, it can't start a
--   new paid event: no first paid ticket type on an event of its own. Its existing events keep
--   running (more paid ticket types where it already sells them, sales, door desks, refunds).
-- * Reminders are recorded on the invoice (count and last date). Every invoice, payment and
--   reminder is in the audit log.
-- * Foundations stay on their licence's monthly invoice (EV-65, 0308): those orders get no invoice
--   here. Sales-based fees invoiced monthly, the credit limit and deposits come with EV-PAY-d2.

-- --- Payment terms per organisation -----------------------------------------------------------

create table public.host_payment_terms (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  days integer not null check (days between 0 and 90),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.host_payment_terms enable row level security;
revoke all on public.host_payment_terms from public, anon, authenticated;

/** The host's payment terms in days (14 unless the owner set others). Internal. */
create function public.host_terms_days(p_org uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select t.days from public.host_payment_terms t
                    where t.organisation_id = p_org), 14)
$$;

-- --- Invoices ------------------------------------------------------------------------------------

create table public.host_invoices (
  id uuid primary key default gen_random_uuid(),
  number text not null unique check (number ~ '^INV-[0-9]{4}-[A-HJ-NP-Z2-9]{6}$'),
  organisation_id uuid references public.organisations (id) on delete set null,
  -- prepay: an event's fixed services, paid before the event opens.
  kind text not null default 'prepay' check (kind in ('prepay')),
  order_id uuid not null unique references public.event_service_orders (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  total_cents integer not null check (total_cents >= 0),
  issued_on date not null,
  due_on date not null,
  status text not null default 'open' check (status in ('open', 'paid', 'void')),
  paid_via text check (paid_via in ('eft', 'card')),
  paid_at timestamptz,
  reminders integer not null default 0 check (reminders between 0 and 100),
  reminded_at timestamptz,
  check (due_on >= issued_on),
  check ((status = 'paid') = (paid_at is not null and paid_via is not null))
);
create index host_invoices_open on public.host_invoices (organisation_id, due_on)
  where status = 'open';
alter table public.host_invoices enable row level security;
revoke all on public.host_invoices from public, anon, authenticated;

create function public.new_invoice_number() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_no text;
begin
  loop
    v_no := 'INV-' || to_char(now() at time zone 'Africa/Johannesburg', 'YYYY') || '-';
    for i in 1..6 loop
      v_no := v_no || substr(v_letters, 1 + floor(random() * length(v_letters))::int, 1);
    end loop;
    exit when not exists (select 1 from public.host_invoices i where i.number = v_no);
  end loop;
  return v_no;
end
$$;

/** Issue the invoice for an order placed by invoice. Internal. */
create function public.issue_host_invoice(o public.event_service_orders) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_no text;
  v_today date := public.sa_today();
begin
  v_no := public.new_invoice_number();
  insert into public.host_invoices (number, organisation_id, order_id, competition_id,
    total_cents, issued_on, due_on)
  values (v_no, o.organisation_id, o.id, o.competition_id, o.total_cents, v_today,
    v_today + public.host_terms_days(o.organisation_id));
  perform public.write_audit('events.invoice_issued', 'host_invoice:' || v_no, null,
    jsonb_build_object('order', o.reference, 'organisation', o.organisation_id,
      'total_cents', o.total_cents, 'terms_days', public.host_terms_days(o.organisation_id)),
    null);
end
$$;

/** The invoice follows its order: issued, paid or void with it. */
create function public.host_invoice_follow_order() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_no text;
begin
  if tg_op = 'INSERT' then
    if new.method = 'invoice' and new.status = 'awaiting_payment' then
      perform public.issue_host_invoice(new);
    end if;
  elsif new.status is distinct from old.status then
    if new.status = 'paid' then
      update public.host_invoices
         set status = 'paid', paid_at = coalesce(new.paid_at, now()),
             paid_via = case when new.method = 'card' then 'card' else 'eft' end
       where order_id = new.id and status = 'open'
      returning number into v_no;
      if v_no is not null then
        perform public.write_audit('events.invoice_paid', 'host_invoice:' || v_no, null,
          jsonb_build_object('order', new.reference, 'total_cents', new.total_cents), null);
      end if;
    elsif new.status = 'cancelled' then
      update public.host_invoices set status = 'void'
       where order_id = new.id and status = 'open'
      returning number into v_no;
      if v_no is not null then
        perform public.write_audit('events.invoice_void', 'host_invoice:' || v_no, null,
          jsonb_build_object('order', new.reference), null);
      end if;
    end if;
  end if;
  return new;
end
$$;
create trigger event_service_orders_invoice
  after insert or update of status on public.event_service_orders
  for each row execute function public.host_invoice_follow_order();

-- Orders already waiting on an invoice get theirs now.
do $$
declare o public.event_service_orders;
begin
  for o in select * from public.event_service_orders
            where method = 'invoice' and status = 'awaiting_payment' order by created_at loop
    perform public.issue_host_invoice(o);
  end loop;
end
$$;

/** Has the host an invoice still open after its due date? Internal. */
create function public.host_invoice_overdue(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_org is not null
     and exists (select 1 from public.host_invoices i
                  where i.organisation_id = p_org and i.status = 'open'
                    and i.due_on < public.sa_today())
$$;

-- --- The overdue rule: no new paid events -----------------------------------------------------

/**
 * While a host has an overdue invoice it can't start a new paid event: a ticket type becomes paid
 * only where the host already sells paid tickets on that event. Existing events keep running.
 */
create function public.ticket_types_overdue_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_host uuid;
begin
  if new.kind = 'paid' and (tg_op = 'INSERT' or old.kind <> 'paid') then
    select coalesce(new.host_org, c.organisation_id) into v_host
      from public.competitions c where c.id = new.competition_id;
    if public.host_invoice_overdue(v_host)
       and not exists (select 1 from public.ticket_types x
                        where x.competition_id = new.competition_id and x.id <> new.id
                          and x.kind = 'paid'
                          and coalesce(x.host_org, (select c.organisation_id
                                                      from public.competitions c
                                                     where c.id = x.competition_id))
                              = v_host) then
      raise exception 'an invoice is overdue: pay it before you sell paid tickets on a new event'
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;
create trigger ticket_types_overdue before insert or update of kind on public.ticket_types
  for each row execute function public.ticket_types_overdue_guard();

-- --- The organiser sees its invoice with its order -----------------------------------------------

create or replace function public.event_service_order_json(o public.event_service_orders)
returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object('reference', o.reference, 'package', o.package_id, 'lines', o.lines,
    'participants', o.participants, 'tickets', o.tickets, 'package_cents', o.package_cents,
    'subtotal_cents', o.subtotal_cents, 'discount_cents', o.discount_cents,
    'total_cents', o.total_cents, 'method', o.method, 'status', o.status, 'sponsor', o.sponsor,
    'created_at', o.created_at, 'paid_at', o.paid_at,
    'invoice', (select jsonb_build_object('number', i.number, 'issued_on', i.issued_on,
                  'due_on', i.due_on, 'status', i.status,
                  'overdue', i.status = 'open' and i.due_on < public.sa_today())
                  from public.host_invoices i where i.order_id = o.id))
$$;

-- --- The back office ------------------------------------------------------------------------------

/** Every invoice (newest first), the terms set per organisation and the organisations to choose. */
create function public.host_invoices_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'invoices', coalesce((select jsonb_agg(jsonb_build_object('number', i.number,
                  'organisation', g.name, 'organisation_id', i.organisation_id,
                  'event', c.name, 'order', o.reference, 'total_cents', i.total_cents,
                  'issued_on', i.issued_on, 'due_on', i.due_on, 'status', i.status,
                  'overdue', i.status = 'open' and i.due_on < public.sa_today(),
                  'paid_via', i.paid_via, 'paid_at', i.paid_at, 'reminders', i.reminders,
                  'reminded_at', i.reminded_at) order by i.issued_on desc, o.created_at desc)
                  from public.host_invoices i
                  join public.event_service_orders o on o.id = i.order_id
                  join public.competitions c on c.id = i.competition_id
                  left join public.organisations g on g.id = i.organisation_id), '[]'),
    'terms', coalesce((select jsonb_agg(jsonb_build_object('organisation_id', t.organisation_id,
               'organisation', g.name, 'days', t.days) order by g.name)
               from public.host_payment_terms t
               join public.organisations g on g.id = t.organisation_id), '[]'),
    'default_days', 14);
end
$$;

/** The owner sets an organisation's payment terms (null: back to 14 days). New invoices only. */
create function public.set_host_payment_terms(p_org uuid, p_days int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets payment terms' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organisations o where o.id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_days is null then
    delete from public.host_payment_terms where organisation_id = p_org;
  elsif p_days not between 0 and 90 then
    raise exception 'payment terms are 0 to 90 days' using errcode = '22023';
  else
    insert into public.host_payment_terms (organisation_id, days, updated_by)
    values (p_org, p_days, public.current_adult())
    on conflict (organisation_id) do update set days = excluded.days,
      updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform public.write_audit('events.payment_terms', 'organisation:' || p_org, null,
    jsonb_build_object('days', p_days), null);
end
$$;

/** The money for an invoice is in (EFT): its order is paid, and the invoice with it (audited). */
create function public.mark_host_invoice_paid(p_number text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_order uuid;
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  select i.order_id into v_order from public.host_invoices i
   where i.number = upper(btrim(p_number)) and i.status = 'open';
  if v_order is null then
    raise exception 'no open invoice with that number' using errcode = '22023';
  end if;
  update public.event_service_orders set status = 'paid', paid_at = now()
   where id = v_order and status = 'awaiting_payment';
end
$$;

/** A reminder was sent for an open invoice: counted on it and in the audit log. */
create function public.record_host_invoice_reminder(p_number text) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_no text;
  v_count int;
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  update public.host_invoices set reminders = reminders + 1, reminded_at = now()
   where number = upper(btrim(p_number)) and status = 'open'
  returning number, reminders into v_no, v_count;
  if v_no is null then
    raise exception 'no open invoice with that number' using errcode = '22023';
  end if;
  perform public.write_audit('events.invoice_reminder', 'host_invoice:' || v_no, null,
    jsonb_build_object('reminders', v_count), null);
  return v_count;
end
$$;

revoke all on function public.host_terms_days(uuid),
  public.new_invoice_number(), public.issue_host_invoice(public.event_service_orders),
  public.host_invoice_follow_order(), public.host_invoice_overdue(uuid),
  public.ticket_types_overdue_guard(), public.host_invoices_back_office(),
  public.set_host_payment_terms(uuid, int), public.mark_host_invoice_paid(text),
  public.record_host_invoice_reminder(text)
  from public, anon, authenticated;
grant execute on function public.host_invoices_back_office(),
  public.set_host_payment_terms(uuid, int), public.mark_host_invoice_paid(text),
  public.record_host_invoice_reminder(text)
  to authenticated;
