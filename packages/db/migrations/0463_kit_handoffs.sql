-- Kit store KS-c1 (docs/specs/kit-store.md KS-5): paid orders handed off to the fulfilment partner,
-- and tracking shown in My orders. A shop manager or owner makes a hand-off: every paid order not
-- yet sent (up to 200) joins one batch, and the batch's rows (one per kit line, with the partner's
-- SKU and the delivery address) download as a CSV for the partner. Emailing the CSV to the
-- partner comes in KS-c1b. Once the partner sends a kit off, the shop manager adds the carrier and
-- tracking number, and marks it delivered when the partner confirms. The adult sees each step
-- (waiting to be sent, with our partner, on the way with its tracking number, delivered) on the
-- order and in My orders.
-- Threat notes:
--   * Only shop managers and owners (runs_shop) make, list and download hand-offs or add tracking;
--     every one is in the audit log, downloads too, because the CSV holds delivery addresses.
--   * The CSV holds only what the partner needs to deliver: the order reference, the kits and the
--     address (name, street, town, province, postal code, phone for the courier). No email, no
--     account, no learner. An order whose address was cleared (keep time over) is never sent.
--   * A sponsored kit's address (the school's) still never reaches the sponsor (order_view).

create table public.kit_handoffs (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  partner_name text,
  orders integer not null check (orders between 1 and 200)
);
create index kit_handoffs_created on public.kit_handoffs (created_at desc);
alter table public.kit_handoffs enable row level security;
revoke all on public.kit_handoffs from public, anon, authenticated;

alter table public.orders
  add column handoff_id uuid references public.kit_handoffs (id) on delete set null,
  add column carrier text
    check (carrier is null or char_length(btrim(carrier)) between 2 and 40),
  add column tracking_number text
    check (tracking_number is null or tracking_number ~ '^[A-Za-z0-9][A-Za-z0-9 -]{2,38}[A-Za-z0-9]$'),
  add column shipped_at timestamptz,
  add column delivered_at timestamptz,
  add constraint orders_shipped_after_handoff check (shipped_at is null or handoff_id is not null),
  add constraint orders_delivered_after_shipped check (delivered_at is null or shipped_at is not null);
create index orders_waiting_handoff on public.orders (paid_at) where status = 'paid' and handoff_id is null;

/** Where a kit order is on its way: what the adult and the back office see. */
create function public.order_stage(o public.orders) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when o.status = 'cancelled' then 'cancelled'
    when o.status = 'awaiting_payment' then 'awaiting_payment'
    when o.delivered_at is not null then 'delivered'
    when o.shipped_at is not null then 'on_the_way'
    when o.handoff_id is not null then 'with_partner'
    else 'to_send' end
$$;
revoke all on function public.order_stage(public.orders) from public, anon, authenticated;

/** One order, for the adult who placed it (or a shop manager or owner); null otherwise. */
create or replace function public.order_view(p_reference text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select to_jsonb(o) - 'id' - 'adult' - 'kit_request_id' - 'ship_to' - 'handoff_id'
         || jsonb_build_object(
              'ship_to', case when o.kit_request_id is null or public.runs_shop() then o.ship_to end,
              'sponsored_school', (select g.name from public.kit_requests r
                                     join public.organisations g on g.id = r.organisation_id
                                    where r.id = o.kit_request_id),
              'payment', (select p.status from public.payments p
                           where p.order_id = o.id
                           order by p.updated_at desc limit 1),
              'stage', public.order_stage(o))
    from public.orders o
   where o.reference = upper(btrim(p_reference))
     and auth.uid() is not null
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
     and (o.adult = auth.uid() or public.runs_shop())
$$;

/** The adult's own orders, newest first (My orders), with where each is on its way. */
drop function public.my_orders();
create function public.my_orders()
returns table (reference text, created_at timestamptz, status public.order_status,
               pay_method public.pay_method, total_cents integer, kits integer, stage text,
               carrier text, tracking_number text)
language sql stable security definer
set search_path = ''
as $$
  select o.reference, o.created_at, o.status, o.pay_method, o.total_cents,
         jsonb_array_length(o.lines), public.order_stage(o), o.carrier, o.tracking_number
    from public.orders o
   where o.adult = auth.uid() and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
   order by o.created_at desc
   limit 50
$$;
revoke all on function public.my_orders() from public, anon;
grant execute on function public.my_orders() to authenticated;

/** Shop managers and owners only. */
create function public.shop_guard(p_what text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner %', p_what using errcode = '42501';
  end if;
end
$$;
revoke all on function public.shop_guard(text) from public, anon, authenticated;

/**
 * Hands every paid order not yet sent (oldest first, up to 200) to the partner as one batch.
 * Orders whose address was cleared are left out. Returns the batch's id.
 */
create function public.shop_handoff_make() returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_n integer;
begin
  perform public.shop_guard('hands orders to the partner');
  perform 1 from public.orders o
   where o.status = 'paid' and o.handoff_id is null and o.ship_to is not null
   for update;
  select count(*) into v_n from (
    select 1 from public.orders o
     where o.status = 'paid' and o.handoff_id is null and o.ship_to is not null
     limit 200) x;
  if v_n = 0 then
    raise exception 'no paid orders are waiting to be sent' using errcode = '22023';
  end if;
  insert into public.kit_handoffs (created_by, partner_name, orders)
  values (auth.uid(), (select s.partner_name from public.shop_settings s limit 1), v_n)
  returning id into v_id;
  update public.orders o set handoff_id = v_id
   where o.id in (select x.id from public.orders x
                   where x.status = 'paid' and x.handoff_id is null and x.ship_to is not null
                   order by x.paid_at, x.created_at
                   limit 200);
  perform public.write_audit('shop.handoff_made', 'kit_handoffs:' || v_id, null,
    jsonb_build_object('orders', v_n), null);
  return v_id;
end
$$;

/** The hand-off screen: how many paid orders wait, and the latest 20 batches. */
create function public.shop_handoffs() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.shop_guard('sees the hand-offs');
  return jsonb_build_object(
    'waiting', (select count(*) from public.orders o
                 where o.status = 'paid' and o.handoff_id is null and o.ship_to is not null),
    'no_address', (select count(*) from public.orders o
                    where o.status = 'paid' and o.handoff_id is null and o.ship_to is null),
    'partner', (select s.partner_name from public.shop_settings s limit 1),
    'batches', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', h.id, 'created_at', h.created_at, 'partner', h.partner_name,
               'orders', h.orders,
               'shipped', (select count(*) from public.orders o
                            where o.handoff_id = h.id and o.shipped_at is not null),
               'delivered', (select count(*) from public.orders o
                              where o.handoff_id = h.id and o.delivered_at is not null))
             order by h.created_at desc)
        from (select * from public.kit_handoffs x order by x.created_at desc limit 20) h),
      '[]'::jsonb));
end
$$;

/**
 * A batch's rows for the partner's CSV: one per kit line, with the partner's SKU and the delivery
 * address. Each download is in the audit log (the rows hold addresses).
 */
create function public.shop_handoff_rows(p_id uuid)
returns table (reference text, partner_sku text, kit text, kit_name text, qty integer,
               po_number text, name text, line1 text, line2 text, town text, province text,
               postal_code text, phone text)
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.shop_guard('downloads a hand-off');
  if not exists (select 1 from public.kit_handoffs h where h.id = p_id) then
    raise exception 'hand-off not found' using errcode = '22023';
  end if;
  perform public.write_audit('shop.handoff_downloaded', 'kit_handoffs:' || p_id, null, null, null);
  return query
    select o.reference, k.partner_sku, l ->> 'kit', l ->> 'name', (l ->> 'qty')::integer,
           o.po_number, o.ship_to ->> 'name', o.ship_to ->> 'line1', o.ship_to ->> 'line2',
           o.ship_to ->> 'town', o.ship_to ->> 'province', o.ship_to ->> 'postal_code',
           o.ship_to ->> 'phone'
      from public.orders o
      cross join lateral jsonb_array_elements(o.lines) with ordinality as e(l, n)
      left join public.kits k on k.id = l ->> 'kit'
     where o.handoff_id = p_id and o.ship_to is not null
     order by o.paid_at, o.reference, e.n;
end
$$;

/** One order's hand-off and tracking, for the order screen in the back office. */
create function public.shop_order_fulfilment(p_reference text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.shop_guard('sees an order''s delivery');
  return (select jsonb_build_object(
      'stage', public.order_stage(o),
      'handoff', o.handoff_id,
      'handed_off_at', (select h.created_at from public.kit_handoffs h where h.id = o.handoff_id),
      'carrier', o.carrier, 'tracking_number', o.tracking_number,
      'shipped_at', o.shipped_at, 'delivered_at', o.delivered_at)
    from public.orders o where o.reference = upper(btrim(p_reference)));
end
$$;

/** The partner sent the kits off: the carrier and its tracking number (changeable until delivered). */
create function public.shop_set_tracking(p_reference text, p_carrier text, p_tracking text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.orders;
  v_carrier text := nullif(btrim(coalesce(p_carrier, '')), '');
  v_tracking text := upper(nullif(btrim(coalesce(p_tracking, '')), ''));
begin
  perform public.shop_guard('adds tracking');
  select * into o from public.orders x where x.reference = upper(btrim(p_reference)) for update;
  if not found then
    raise exception 'order not found' using errcode = '22023';
  end if;
  if o.handoff_id is null then
    raise exception 'hand the order to the partner first' using errcode = '22023';
  end if;
  if o.delivered_at is not null then
    raise exception 'the order is already delivered' using errcode = '22023';
  end if;
  if v_carrier is null or char_length(v_carrier) not between 2 and 40 then
    raise exception 'name the carrier (2 to 40 characters)' using errcode = '22023';
  end if;
  if v_tracking is null or v_tracking !~ '^[A-Z0-9][A-Z0-9 -]{2,38}[A-Z0-9]$' then
    raise exception 'the tracking number has 4 to 40 letters, digits, spaces or dashes'
      using errcode = '22023';
  end if;
  update public.orders x
     set carrier = v_carrier, tracking_number = v_tracking, shipped_at = coalesce(x.shipped_at, now())
   where x.id = o.id;
  perform public.write_audit('shop.order_tracking', 'orders:' || o.reference,
    jsonb_build_object('carrier', o.carrier, 'tracking_number', o.tracking_number),
    jsonb_build_object('carrier', v_carrier, 'tracking_number', v_tracking), null);
end
$$;

/** The partner confirmed the delivery. */
create function public.shop_mark_delivered(p_reference text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
  perform public.shop_guard('marks a delivery');
  select * into o from public.orders x where x.reference = upper(btrim(p_reference)) for update;
  if not found then
    raise exception 'order not found' using errcode = '22023';
  end if;
  if o.shipped_at is null then
    raise exception 'add the tracking number first' using errcode = '22023';
  end if;
  if o.delivered_at is not null then
    return;
  end if;
  update public.orders x set delivered_at = now() where x.id = o.id;
  perform public.write_audit('shop.order_delivered', 'orders:' || o.reference, null, null, null);
end
$$;

revoke all on function public.shop_handoff_make(), public.shop_handoffs(),
  public.shop_handoff_rows(uuid), public.shop_order_fulfilment(text),
  public.shop_set_tracking(text, text, text), public.shop_mark_delivered(text)
  from public, anon;
grant execute on function public.shop_handoff_make(), public.shop_handoffs(),
  public.shop_handoff_rows(uuid), public.shop_order_fulfilment(text),
  public.shop_set_tracking(text, text, text), public.shop_mark_delivered(text)
  to authenticated;
