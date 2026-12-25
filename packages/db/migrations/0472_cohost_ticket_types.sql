-- Event builder EV-PAY-c1 (docs/specs/event-builder.md EV-73; owner 2026-12-21): on a co-hosted
-- event every ticket type belongs to one host, chosen when it is made (the lead host, or a joined
-- co-host), and its money lands only in that host's own account. We never split ticket money.
--
-- * ticket_types.host_org: null is the lead host; otherwise a joined co-host. Kept once made.
-- * A co-host's paid type needs the co-host's own account and a provider open to its kind
--   (ticket_host_block); the lead host's account doesn't matter for it, nor the other way round.
-- * Its orders name the co-host as payee; the lead host's own booking fee is not added to them.
-- * Door desks, sales links and services orders per host, and per-host dashboards and payout
--   statements, come next (EV-PAY-c2 to c4): until then a co-host's paid tickets are not sold at
--   the door.

alter table public.ticket_types
  add column host_org uuid references public.organisations (id) on delete restrict;

/** A ticket type's host is a joined co-host (or the lead, as null) and never changes. */
create function public.ticket_types_host_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.host_org is distinct from old.host_org then
      raise exception 'a ticket type keeps its host' using errcode = '22023';
    end if;
  elsif new.host_org is not null and not public.is_cohost(new.competition_id, new.host_org) then
    raise exception 'choose the lead host or a co-host of this event' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger ticket_types_host_guard before insert or update of host_org on public.ticket_types
  for each row execute function public.ticket_types_host_guard();

/**
 * Why p_host can't take money for tickets on p_comp now; null if it can. The lead host (or null)
 * is ticket_charge_block; a co-host needs to be joined, an event organiser or foundation, its own
 * linked account and a provider open to its kind.
 */
create function public.ticket_host_block(p_comp uuid, p_host uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_acc public.organiser_pay_accounts;
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null then return 'no such event'; end if;
  if p_host is null or p_host = c.organisation_id then
    return public.ticket_charge_block(p_comp);
  end if;
  if not public.is_cohost(p_comp, p_host) then return 'this host is no longer on the event'; end if;
  if c.sample then
    if public.is_drafts_site() then return null; end if;
    return 'sample events take test payments on the drafts preview only';
  end if;
  if c.class_id is not null then return 'class events stay free'; end if;
  if not public.legal_switch_on('event_payments') then return 'paid tickets are not open yet'; end if;
  if not exists (select 1 from public.organisations o
                  where o.id = p_host and o.kind::text in ('organiser', 'foundation')) then
    return 'events of schools, clubs and families stay free';
  end if;
  if not public.legal_switch_on('event_payments_external') then
    return 'outside organisers can''t sell paid tickets yet';
  end if;
  select * into v_acc from public.organiser_pay_accounts a where a.organisation_id = p_host;
  if v_acc.organisation_id is null then
    return 'this host has not linked its payment account';
  end if;
  if not public.payment_provider_on_for_org(v_acc.provider, p_host) then
    return 'this host''s payment provider is switched off for now';
  end if;
  return null;
end
$$;

/** Why a ticket type's tickets can't be sold for money now (its own host decides); null if they can. */
create function public.ticket_type_block(p_type uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select case when t.id is null then 'no such ticket type'
              else public.ticket_host_block(t.competition_id, t.host_org) end
    from (select 1) one
    left join public.ticket_types t on t.id = p_type
$$;

/** Until co-hosts have their own desks (EV-PAY-c2), a co-host's paid tickets are not sold at the door. */
create function public.ticket_orders_cohost_door() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.door_desk is not null and new.total_cents > 0
     and (select t.host_org from public.ticket_types t where t.id = new.ticket_type_id) is not null then
    raise exception 'a co-host''s paid tickets are not sold at the door yet' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger ticket_orders_cohost_door before insert on public.ticket_orders
  for each row execute function public.ticket_orders_cohost_door();

/** A payment's provider is open to the host it pays (the order's payee), or to the event. */
create or replace function public.ticket_payments_provider_on() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare o public.ticket_orders;
begin
  select * into o from public.ticket_orders x where x.id = new.order_id;
  -- A co-host's order: the provider must be open to the co-host's kind; otherwise to the event's.
  if not (case when o.payee_org is not null
                and o.payee_org is distinct from (select c.organisation_id from public.competitions c
                                                   where c.id = o.competition_id)
               then public.payment_provider_on_for_org(new.provider, o.payee_org)
               else public.payment_provider_on(new.provider, o.competition_id) end) then
    raise exception 'this payment provider is switched off' using errcode = '42501';
  end if;
  return new;
end
$$;

-- --- The functions that sell a type: its own host decides (copied from their latest version) ---

create or replace function public.save_ticket_type(p_comp uuid, p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_kind text := p ->> 'kind';
  v_block text;
  v_host uuid;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets up tickets' using errcode = '42501';
  end if;
  -- EV-73: the host is chosen when the type is made (null: the lead host) and kept.
  if v_id is null then
    v_host := nullif(p ->> 'host', '')::uuid;
    if v_host = (select organisation_id from public.competitions where id = p_comp) then
      v_host := null;
    end if;
    if v_host is not null and not public.is_cohost(p_comp, v_host) then
      raise exception 'choose the lead host or a co-host of this event' using errcode = '22023';
    end if;
  else
    select host_org into v_host from public.ticket_types where id = v_id and competition_id = p_comp;
  end if;
  if v_kind = 'paid' then
    v_block := public.ticket_host_block(p_comp, v_host);
    if v_block is not null then raise exception '%', v_block using errcode = '42501'; end if;
  end if;
  if v_id is null then
    if (select count(*) from public.ticket_types where competition_id = p_comp) >= 20 then
      raise exception 'at most 20 ticket types per event' using errcode = '22023';
    end if;
    insert into public.ticket_types (competition_id, name, kind, price_cents, early_price_cents,
      early_until, sales_end, capacity, max_per_order, allow_invoice, sponsorable, offer_hours, open,
      host_org)
    values (p_comp, btrim(p ->> 'name'), v_kind, coalesce((p ->> 'price_cents')::int, 0),
      (p ->> 'early_price_cents')::int, (p ->> 'early_until')::timestamptz,
      (p ->> 'sales_end')::timestamptz, (p ->> 'capacity')::int,
      coalesce((p ->> 'max_per_order')::int, 10), coalesce((p ->> 'allow_invoice')::boolean, false),
      coalesce((p ->> 'sponsorable')::boolean, false), coalesce((p ->> 'offer_hours')::int, 24),
      coalesce((p ->> 'open')::boolean, true), v_host)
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

create or replace function public.ticket_order_create(p jsonb) returns jsonb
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
    v_block := public.ticket_type_block(t.id);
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
    -- The lead host's own fee is the lead's money: not on a co-host's tickets (EV-73).
    v_fee := case when t.host_org is null then public.ticket_fee(c.id, v_unit) * v_seats else 0 end;
  end if;
  if not v_sponsor and w.id is null
     and public.ticket_seats_taken(t.id) + v_seats > t.capacity then
    raise exception 'sold out' using errcode = '22023';
  end if;
  if not c.official then
    select * into v_acc from public.organiser_pay_accounts
     where organisation_id = coalesce(t.host_org, c.organisation_id);
  end if;
  insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_user,
    buyer_name, buyer_email, seats, unit_cents, fee_cents, total_cents, pay_method, sponsor,
    status, payee_org, fee_by, waitlist_id, expires_at, paid_at)
  values (public.new_ticket_reference(), c.id, t.id, v_user, btrim(coalesce(p ->> 'name', '')),
    v_email, v_seats, v_unit, v_fee,
    v_unit * v_seats + case when c.fee_paid_by = 'buyer' then v_fee else 0 end,
    v_method, v_sponsor,
    case when v_unit = 0 then 'paid' else 'awaiting_payment' end,
    case when v_unit > 0 and not c.official then coalesce(t.host_org, c.organisation_id) end,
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

create or replace function public.ticket_payment_start(p_reference text, p_token text, p_provider text,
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
  if public.ticket_type_block(o.ticket_type_id) is not null then
    raise exception 'paid tickets are not open' using errcode = '42501';
  end if;
  insert into public.ticket_payments (order_id, provider, provider_ref, amount_cents)
  values (o.id, p_provider, p_provider_ref, o.total_cents);
  return o.total_cents;
end
$$;

create or replace function public.event_tickets(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.ticket_type_json(t) - 'offer_hours' - 'open' - 'host'
                            order by t.price_cents, t.created_at), '[]')
    from public.ticket_types t
    join public.competitions c on c.id = t.competition_id
   where t.competition_id = p_comp and t.open and t.kind <> 'complimentary'
     and c.status = 'open' and c.hidden_at is null and c.visibility = 'public'
     and (not c.sample or public.is_drafts_site())
     and (t.kind <> 'paid' or public.ticket_type_block(t.id) is null)
$$;

create or replace function public.ticket_type_json(t public.ticket_types) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'kind', t.kind, 'price_cents', t.price_cents,
    'early_price_cents', t.early_price_cents, 'early_until', t.early_until,
    'sales_end', t.sales_end, 'capacity', t.capacity, 'max_per_order', t.max_per_order,
    'allow_invoice', t.allow_invoice, 'sponsorable', t.sponsorable, 'offer_hours', t.offer_hours,
    'open', t.open, 'follow', t.follow, 'host', t.host_org,
    'price_now', public.ticket_unit_price(t, now()),
    'fee_now', case when c.fee_paid_by = 'buyer' and t.host_org is null
                    then public.ticket_fee(t.competition_id, public.ticket_unit_price(t, now()))
                    else 0 end,
    'left', greatest(t.capacity - public.ticket_seats_taken(t.id), 0),
    'sponsored_left', public.ticket_sponsored_left(t.id),
    'on_sale', t.open and t.kind <> 'complimentary'
               and (t.sales_end is null or t.sales_end > now()))
    from public.competitions c where c.id = t.competition_id
$$;

create or replace function public.event_ticket_setup(p_comp uuid) returns jsonb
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
    -- EV-73: the hosts a ticket type can belong to, each with why it can't charge (null: it can).
    'hosts', (select jsonb_build_array(jsonb_build_object('id', c.organisation_id, 'name', o.name,
                'lead', true, 'charge_block', public.ticket_charge_block(p_comp)))
              from public.competitions c left join public.organisations o on o.id = c.organisation_id
             where c.id = p_comp)
             || coalesce((select jsonb_agg(jsonb_build_object('id', h.organisation_id,
                  'name', o.name, 'lead', false,
                  'charge_block', public.ticket_host_block(p_comp, h.organisation_id))
                  order by o.name)
                  from public.event_cohosts h join public.organisations o on o.id = h.organisation_id
                 where h.competition_id = p_comp and h.status = 'joined'), '[]'),
    'fee_paid_by', (select fee_paid_by from public.competitions where id = p_comp),
    'host_fee_cents', (select host_fee_cents from public.competitions where id = p_comp),
    'waiting', (select count(*) from public.ticket_waitlist w
                  join public.ticket_types t on t.id = w.ticket_type_id
                 where t.competition_id = p_comp and w.done_at is null),
    'follow_on', public.event_module_on(p_comp, 'event_follow'),
    'follow_ticket', (select follow_ticket from public.competitions where id = p_comp));
end
$$;

revoke all on function public.ticket_types_host_guard(), public.ticket_host_block(uuid, uuid),
  public.ticket_type_block(uuid), public.ticket_orders_cohost_door()
  from public, anon, authenticated;
