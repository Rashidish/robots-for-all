-- Kit store KS-d2 (docs/specs/kit-store.md KS-6): sponsors pay for a school's kit request. A
-- signed-in adult (never a learner's session) chooses an open request and pays for it like any
-- order (card, EFT or purchase order); the database prices it from the kit and sends it to the
-- school's address, which the sponsor never sees. While a sponsor's order waits for payment the
-- request is held for them for 3 days (nobody else can pay for it); when the order is paid the
-- request is sponsored, and if it is cancelled the request opens again. A sponsor can stay
-- anonymous on the site (KS-d3 shows thanks).

alter table public.orders
  add column kit_request_id uuid references public.kit_requests (id) on delete set null,
  add column sponsor_anonymous boolean not null default false;
create unique index orders_one_paid_per_request on public.orders (kit_request_id)
  where kit_request_id is not null and status = 'paid';

/** A request is held while a sponsor's order for it waits for payment (at most 3 days). */
create function public.kit_request_held(p_request uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.orders o
                  where o.kit_request_id = p_request and o.status = 'awaiting_payment'
                    and o.created_at > now() - interval '3 days')
$$;
revoke all on function public.kit_request_held(uuid) from public, anon;

/**
 * A sponsor pays for an open request: an order for the request's kits, delivered to the school.
 * Returns the order reference.
 */
create function public.create_sponsor_order(p_request uuid, p_method public.pay_method,
                                            p_po_number text default null,
                                            p_anonymous boolean default false)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.kit_requests;
  v_ref text;
begin
  select * into r from public.kit_requests x where x.id = p_request for update;
  if not found or r.status <> 'open' or r.ship_to is null then
    raise exception 'this request is not waiting for a sponsor' using errcode = '22023';
  end if;
  if public.kit_request_held(r.id) then
    raise exception 'another sponsor is paying for this request; choose another'
      using errcode = '22023';
  end if;
  -- create_order checks the switch, the adult, the daily limit, the kit and the payment method.
  v_ref := public.create_order(jsonb_build_array(jsonb_build_object('kit', r.kit_id, 'qty', r.qty)),
                               null, r.ship_to, p_method, p_po_number);
  update public.orders o
     set kit_request_id = r.id, sponsor_anonymous = coalesce(p_anonymous, false)
   where o.reference = v_ref;
  return v_ref;
end
$$;
revoke all on function public.create_sponsor_order(uuid, public.pay_method, text, boolean) from public, anon;
grant execute on function public.create_sponsor_order(uuid, public.pay_method, text, boolean) to authenticated;

/** When a sponsor's order is paid, the request is sponsored. */
create function public.sponsor_order_paid() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.kit_request_id is not null and new.status = 'paid' and old.status <> 'paid' then
    update public.kit_requests r set status = 'sponsored'
     where r.id = new.kit_request_id and r.status = 'open';
    perform public.write_audit('shop.kit_request_sponsored', 'kit_requests:' || new.kit_request_id,
      null, jsonb_build_object('order', new.reference, 'anonymous', new.sponsor_anonymous), null);
  end if;
  return new;
end
$$;
create trigger orders_sponsor_paid after update of status on public.orders
  for each row execute function public.sponsor_order_paid();

/** The open requests, without those a sponsor is paying for now. */
create or replace function public.open_kit_requests()
returns table (id uuid, school text, province text, quintile integer, kit text, kit_name text,
               qty smallint, each_cents integer, reason text, created_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select r.id, o.name, o.province, o.quintile, k.id, k.name, r.qty,
         k.price_cents + round(k.price_cents * s.vat_percent / 100)::integer,
         r.reason, r.created_at
    from public.kit_requests r
    join public.organisations o on o.id = r.organisation_id
    join public.kits k on k.id = r.kit_id and k.status = 'available'
    cross join public.shop_settings s
   where r.status = 'open'
     and not public.kit_request_held(r.id)
     and public.legal_switch_on('kit_store')
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
   order by r.created_at
   limit 200
$$;

/**
 * One order for the adult who placed it: a sponsor sees the school's name instead of its address
 * (the address is for the courier only).
 */
create or replace function public.order_view(p_reference text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select to_jsonb(o) - 'id' - 'adult' - 'kit_request_id' - 'ship_to'
         || jsonb_build_object(
              'ship_to', case when o.kit_request_id is null or public.runs_shop() then o.ship_to end,
              'sponsored_school', (select g.name from public.kit_requests r
                                     join public.organisations g on g.id = r.organisation_id
                                    where r.id = o.kit_request_id),
              'payment', (select p.status from public.payments p
                           where p.order_id = o.id
                           order by p.updated_at desc limit 1))
    from public.orders o
   where o.reference = upper(btrim(p_reference))
     and auth.uid() is not null
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
     and (o.adult = auth.uid() or public.runs_shop())
$$;
