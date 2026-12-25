-- Ticket emails (event builder EV-41): once a ticket order is paid (free, card, invoice marked
-- paid, complimentary, sponsored or sold at the door with an email), the notify service emails
-- the buyer the order's own link, /competitions/ticket/#<reference>.<token>, once. The link is
-- the ticket: its page shows each seat's QR pass and *Add to the app*. Nothing new is kept about
-- the buyer: the email goes to the address they gave for the order. No amounts, no receipt
-- wording (that waits for the lawyer, EV-78). A sponsor's order makes no tickets, so it gets none.

create table public.ticket_mailed (
  order_id uuid primary key references public.ticket_orders (id) on delete cascade,
  sent_at timestamptz not null default now()
);
alter table public.ticket_mailed enable row level security;
revoke all on public.ticket_mailed from public, anon, authenticated;

/**
 * Paid orders whose ticket link has not been emailed yet, paid in the last two days (an older
 * one, from before this job, is never emailed late), oldest first.
 */
create function public.ticket_mail_due(p_limit int default 25)
returns table (id uuid, reference text, token text, email text, name text, event text,
  seats int)
language sql stable security definer
set search_path = ''
as $$
  select o.id, o.reference, o.token, o.buyer_email, o.buyer_name, c.name, o.seats
    from public.ticket_orders o
    join public.competitions c on c.id = o.competition_id
   where o.status = 'paid'
     and not o.sponsor
     and o.buyer_email is not null
     and o.paid_at > now() - interval '2 days'
     and c.status <> 'cancelled'
     and exists (select 1 from public.tickets t where t.order_id = o.id and t.cancelled_at is null)
     and not exists (select 1 from public.ticket_mailed m where m.order_id = o.id)
   order by o.paid_at, o.id
   limit greatest(1, least(coalesce(p_limit, 25), 100))
$$;

/** Marks one order's ticket link emailed. */
create function public.ticket_mail_sent(p_id uuid) returns void
language sql volatile security definer
set search_path = ''
as $$
  insert into public.ticket_mailed (order_id) values (p_id) on conflict do nothing
$$;

revoke all on function public.ticket_mail_due(int), public.ticket_mail_sent(uuid)
  from public, anon, authenticated;
grant execute on function public.ticket_mail_due(int), public.ticket_mail_sent(uuid)
  to service_role;
