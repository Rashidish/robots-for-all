-- Kit store KS-b1 (docs/specs/kit-store.md KS-2, KS-3, KS-4; ADR-0027): orders and payments.
-- A signed-in adult (never a learner's session) orders the kits in their cart, from a quote or
-- not; the database prices the order again (never the page), gives it a reference and keeps the
-- delivery address only on the order, never on an account, and only until delete_address_after
-- (a store setting, five years by default: tax and returns; the lawyer confirms, lawyer review
-- "Kit store checkout"). Payments hold the provider's reference and status only: no card data
-- ever reaches us (hosted checkout). Only the shop service (apps/shop, service role) records a
-- payment result, after checking the provider's signature; shop managers mark EFT and purchase
-- order payments in the back office (KS-b3).

alter table public.shop_settings
  add column address_keep_months smallint not null default 60
    check (address_keep_months between 1 and 120);

create type public.order_status as enum ('awaiting_payment', 'paid', 'cancelled');
create type public.pay_method as enum ('card', 'eft', 'po');
create type public.payment_status as enum ('pending', 'succeeded', 'failed');

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^O-[0-9]{4}-[A-HJ-NP-Z2-9]{6}$'),
  adult uuid references auth.users (id) on delete set null,
  quote_reference text references public.quotes (reference) on delete set null,
  created_at timestamptz not null default now(),
  status public.order_status not null default 'awaiting_payment',
  pay_method public.pay_method not null,
  po_number text check (po_number is null or po_number ~ '^[A-Za-z0-9 ./_-]{1,40}$'),
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 30),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  vat_cents integer not null check (vat_cents >= 0),
  delivery_cents integer not null check (delivery_cents >= 0),
  total_cents integer not null check (total_cents = subtotal_cents + vat_cents + delivery_cents),
  vat_percent numeric(5, 2) not null,
  seller jsonb not null,
  -- The delivery address, for this order only; cleared after delete_address_after.
  ship_to jsonb,
  delete_address_after date not null,
  paid_at timestamptz,
  check ((pay_method = 'po') = (po_number is not null))
);
create index orders_adult on public.orders (adult, created_at desc);
alter table public.orders enable row level security;

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  provider text not null check (provider ~ '^[a-z0-9_]{2,30}$'),
  provider_ref text not null check (char_length(provider_ref) between 4 and 200),
  amount_cents integer not null check (amount_cents > 0),
  status public.payment_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider, provider_ref)
);
create index payments_order on public.payments (order_id);
alter table public.payments enable row level security;
-- No policies on either table: functions only.

/** A new order reference, e.g. O-2026-7KQ4MZ. */
create function public.new_order_reference() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_ref text;
begin
  loop
    v_ref := 'O-' || to_char(now() at time zone 'Africa/Johannesburg', 'YYYY') || '-';
    for i in 1..6 loop
      v_ref := v_ref || substr(v_letters, 1 + floor(random() * length(v_letters))::int, 1);
    end loop;
    exit when not exists (select 1 from public.orders o where o.reference = v_ref);
  end loop;
  return v_ref;
end
$$;
revoke all on function public.new_order_reference() from public, anon, authenticated;

/** Checks a delivery address and returns it trimmed, or raises. Keys: name, line1, line2, town, province, postal_code, phone. */
create function public.clean_ship_to(p jsonb) returns jsonb
language plpgsql immutable
set search_path = ''
as $$
declare
  v_key text;
  v_out jsonb := '{}'::jsonb;
  v_val text;
begin
  if jsonb_typeof(p) <> 'object' then
    raise exception 'a delivery address is needed' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p) loop
    if v_key <> all (array['name', 'line1', 'line2', 'town', 'province', 'postal_code', 'phone']) then
      raise exception 'unknown address field %', v_key using errcode = '22023';
    end if;
  end loop;
  foreach v_key in array array['name', 'line1', 'line2', 'town', 'province', 'postal_code', 'phone'] loop
    v_val := nullif(btrim(coalesce(p ->> v_key, '')), '');
    if v_val is not null and char_length(v_val) > 120 then
      raise exception 'the address field % is too long', v_key using errcode = '22023';
    end if;
    if v_val is not null then v_out := v_out || jsonb_build_object(v_key, v_val); end if;
  end loop;
  if v_out ->> 'name' is null or v_out ->> 'line1' is null or v_out ->> 'town' is null then
    raise exception 'the address needs a name, a street and a town' using errcode = '22023';
  end if;
  if v_out ->> 'province' is null
     or v_out ->> 'province' not in ('EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC') then
    raise exception 'choose a province' using errcode = '22023';
  end if;
  if v_out ->> 'postal_code' is null or v_out ->> 'postal_code' !~ '^[0-9]{4}$' then
    raise exception 'the postal code has four digits' using errcode = '22023';
  end if;
  if v_out ->> 'phone' is null or regexp_replace(v_out ->> 'phone', '[ ()-]', '', 'g') !~ '^(\+27|0)[0-9]{9}$' then
    raise exception 'a South African phone number for the courier' using errcode = '22023';
  end if;
  return v_out;
end
$$;
revoke all on function public.clean_ship_to(jsonb) from public, anon, authenticated;

/**
 * Places an order (KS-2) for the kits given ([{ kit, qty }]) or for a quote (p_quote, the
 * adult's own and still valid: its prices stand), delivered to p_ship_to, paid by card, EFT or
 * purchase order (p_po_number). Returns the order reference. Only while the kit_store switch is
 * on, only a signed-in adult, at most 10 orders a day.
 */
create function public.create_order(p_items jsonb, p_quote text, p_ship_to jsonb,
                                    p_method public.pay_method, p_po_number text default null)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.shop_settings;
  q public.quotes;
  v_item jsonb;
  v_kit public.kits;
  v_qty integer;
  v_seen text[] := '{}';
  v_lines jsonb := '[]'::jsonb;
  v_sub integer := 0;
  v_vat integer := 0;
  v_unit_vat integer;
  v_delivery integer := 0;
  v_ship jsonb;
  v_ref text;
  v_seller jsonb;
  v_vat_percent numeric(5, 2);
begin
  if not public.legal_switch_on('kit_store') then
    raise exception 'the kit store is not open' using errcode = '42501';
  end if;
  if auth.uid() is null or coalesce(auth.jwt() ->> 'kind', '') = 'learner'
     or not exists (select 1 from public.adults a where a.user_id = auth.uid()) then
    raise exception 'only a signed-in adult places an order' using errcode = '42501';
  end if;
  if (select count(*) from public.orders o
       where o.adult = auth.uid() and o.created_at > now() - interval '1 day') >= 10 then
    raise exception 'too many orders today; try again tomorrow' using errcode = '54000';
  end if;
  if (p_method = 'po') <> (nullif(btrim(coalesce(p_po_number, '')), '') is not null) then
    raise exception 'a purchase order needs its number (and only a purchase order has one)'
      using errcode = '22023';
  end if;
  v_ship := public.clean_ship_to(p_ship_to);
  select * into s from public.shop_settings;

  if p_quote is not null then
    select * into q from public.quotes x
     where x.reference = upper(btrim(p_quote)) and x.adult = auth.uid();
    if not found then
      raise exception 'quote not found' using errcode = '22023';
    end if;
    if q.valid_until < (now() at time zone 'Africa/Johannesburg')::date then
      raise exception 'this quote has expired; ask for a new one' using errcode = '22023';
    end if;
    -- Every kit on the quote must still be on sale.
    if exists (select 1 from jsonb_array_elements(q.lines) l
                where not exists (select 1 from public.kits k
                                   where k.id = l ->> 'kit' and k.status = 'available')) then
      raise exception 'a kit on this quote is no longer on sale' using errcode = '22023';
    end if;
    v_lines := q.lines;
    v_sub := q.subtotal_cents;
    v_vat := q.vat_cents;
    v_delivery := q.delivery_cents;
    v_seller := q.seller;
    v_vat_percent := q.vat_percent;
  else
    if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
      raise exception 'an order has 1 to 30 kits' using errcode = '22023';
    end if;
    for v_item in select * from jsonb_array_elements(p_items) loop
      select * into v_kit from public.kits k where k.id = v_item ->> 'kit';
      if not found or v_kit.status <> 'available' then
        raise exception 'kit % is not on sale', v_item ->> 'kit' using errcode = '22023';
      end if;
      if v_kit.id = any (v_seen) then
        raise exception 'kit % is listed twice', v_kit.id using errcode = '22023';
      end if;
      v_seen := v_seen || v_kit.id;
      v_qty := case when jsonb_typeof(v_item -> 'qty') = 'number' then (v_item ->> 'qty')::numeric::integer end;
      if v_qty is null or v_qty not between 1 and 99 or (v_item ->> 'qty')::numeric <> v_qty then
        raise exception 'each kit needs a number from 1 to 99' using errcode = '22023';
      end if;
      v_unit_vat := round(v_kit.price_cents * s.vat_percent / 100)::integer;
      v_sub := v_sub + v_kit.price_cents * v_qty;
      v_vat := v_vat + v_unit_vat * v_qty;
      v_delivery := greatest(v_delivery, case v_kit.weight when 'small' then s.delivery_small_cents
                                                           when 'medium' then s.delivery_medium_cents
                                                           else s.delivery_large_cents end);
      v_lines := v_lines || jsonb_build_object('kit', v_kit.id, 'name', v_kit.name, 'qty', v_qty,
                                               'price_cents', v_kit.price_cents, 'vat_cents', v_unit_vat);
    end loop;
    v_seller := jsonb_build_object('company_name', s.company_name, 'company_address', s.company_address,
                                   'company_email', s.company_email, 'vat_number', s.vat_number,
                                   'bank_details', s.bank_details, 'delivery_days', s.delivery_days);
    v_vat_percent := s.vat_percent;
  end if;

  v_ref := public.new_order_reference();
  insert into public.orders (reference, adult, quote_reference, pay_method, po_number, lines,
                             subtotal_cents, vat_cents, delivery_cents, total_cents, vat_percent,
                             seller, ship_to, delete_address_after)
  values (v_ref, auth.uid(), q.reference, p_method, nullif(btrim(coalesce(p_po_number, '')), ''),
          v_lines, v_sub, v_vat, v_delivery, v_sub + v_vat + v_delivery, v_vat_percent, v_seller,
          v_ship,
          ((now() at time zone 'Africa/Johannesburg')::date
             + make_interval(months => s.address_keep_months))::date);
  return v_ref;
end
$$;
revoke all on function public.create_order(jsonb, text, jsonb, public.pay_method, text) from public, anon;
grant execute on function public.create_order(jsonb, text, jsonb, public.pay_method, text) to authenticated;

/** One order, for the adult who placed it (or a shop manager or owner); null otherwise. */
create function public.order_view(p_reference text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select to_jsonb(o) - 'id' - 'adult'
         || jsonb_build_object('payment', (select p.status from public.payments p
                                             where p.order_id = o.id
                                             order by p.updated_at desc limit 1))
    from public.orders o
   where o.reference = upper(btrim(p_reference))
     and auth.uid() is not null
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
     and (o.adult = auth.uid() or public.runs_shop())
$$;
revoke all on function public.order_view(text) from public, anon;
grant execute on function public.order_view(text) to authenticated;

/** The adult's own orders, newest first (My orders). */
create function public.my_orders()
returns table (reference text, created_at timestamptz, status public.order_status,
               pay_method public.pay_method, total_cents integer, kits integer)
language sql stable security definer
set search_path = ''
as $$
  select o.reference, o.created_at, o.status, o.pay_method, o.total_cents, jsonb_array_length(o.lines)
    from public.orders o
   where o.adult = auth.uid() and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
   order by o.created_at desc
   limit 50
$$;
revoke all on function public.my_orders() from public, anon;
grant execute on function public.my_orders() to authenticated;

/** The adult cancels their own order while it waits for payment. */
create function public.cancel_my_order(p_reference text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.orders o set status = 'cancelled'
   where o.reference = upper(btrim(p_reference)) and o.adult = auth.uid()
     and o.status = 'awaiting_payment' and coalesce(auth.jwt() ->> 'kind', '') <> 'learner';
  if not found then
    raise exception 'only your own order that waits for payment can be cancelled' using errcode = '22023';
  end if;
end
$$;
revoke all on function public.cancel_my_order(text) from public, anon;
grant execute on function public.cancel_my_order(text) to authenticated;

/**
 * The shop service starts a card payment (apps/shop, service role): what to charge for the order,
 * if it is a card order the adult may pay and still waits for payment. Returns the amount.
 */
create function public.shop_payment_start(p_reference text, p_adult uuid, p_provider text,
                                          p_provider_ref text)
returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
  select * into o from public.orders x where x.reference = upper(btrim(p_reference)) for update;
  if not found or o.adult is distinct from p_adult then
    raise exception 'order not found' using errcode = '22023';
  end if;
  if o.status <> 'awaiting_payment' or o.pay_method <> 'card' then
    raise exception 'this order is not waiting for a card payment' using errcode = '22023';
  end if;
  if not public.legal_switch_on('kit_store') then
    raise exception 'the kit store is not open' using errcode = '42501';
  end if;
  insert into public.payments (order_id, provider, provider_ref, amount_cents)
  values (o.id, p_provider, p_provider_ref, o.total_cents);
  return o.total_cents;
end
$$;
revoke all on function public.shop_payment_start(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.shop_payment_start(text, uuid, text, text) to service_role;

/**
 * The shop service records a payment result from a webhook it has verified (apps/shop, service
 * role). Paid only if the amount matches the order; an order already paid or cancelled doesn't
 * change. Returns the order's status afterwards.
 */
create function public.shop_payment_result(p_provider text, p_provider_ref text,
                                           p_succeeded boolean, p_amount_cents integer)
returns public.order_status
language plpgsql security definer
set search_path = ''
as $$
declare
  p public.payments;
  o public.orders;
begin
  select * into p from public.payments x
   where x.provider = p_provider and x.provider_ref = p_provider_ref for update;
  if not found then
    raise exception 'payment not found' using errcode = '22023';
  end if;
  select * into o from public.orders x where x.id = p.order_id for update;
  if p.status <> 'pending' then
    return o.status;
  end if;
  if p_succeeded and p_amount_cents is distinct from p.amount_cents then
    raise exception 'the amount paid does not match the order' using errcode = '22023';
  end if;
  update public.payments x
     set status = case when p_succeeded then 'succeeded'::public.payment_status
                       else 'failed'::public.payment_status end,
         updated_at = now()
   where x.id = p.id;
  if p_succeeded and o.status = 'awaiting_payment' then
    update public.orders x set status = 'paid', paid_at = now() where x.id = o.id;
    perform public.write_audit('shop.order_paid', 'orders:' || o.reference, null,
      jsonb_build_object('provider', p_provider, 'amount_cents', p_amount_cents), null);
    return 'paid';
  end if;
  return o.status;
end
$$;
revoke all on function public.shop_payment_result(text, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.shop_payment_result(text, text, boolean, integer) to service_role;

/** Clears delivery addresses whose time is up (run daily by the shop service). */
create function public.shop_clear_old_addresses() returns integer
language sql security definer
set search_path = ''
as $$
  with cleared as (
    update public.orders o set ship_to = null
     where o.ship_to is not null
       and o.delete_address_after < (now() at time zone 'Africa/Johannesburg')::date
    returning 1
  )
  select count(*)::integer from cleared
$$;
revoke all on function public.shop_clear_old_addresses() from public, anon, authenticated;
grant execute on function public.shop_clear_old_addresses() to service_role;

-- The address keep time is a store setting (KS-9), saved like the others.
create or replace function public.save_shop_settings(p jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before public.shop_settings;
  v_after public.shop_settings;
  v_keys text[] := array['vat_percent', 'delivery_small_cents', 'delivery_medium_cents',
    'delivery_large_cents', 'margin_percent', 'delivery_days', 'quote_valid_days', 'partner_name',
    'company_name', 'company_address', 'company_email', 'vat_number', 'bank_details',
    'address_keep_months'];
  v_key text;
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner changes the store settings' using errcode = '42501';
  end if;
  if jsonb_typeof(p) <> 'object' then
    raise exception 'settings must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p) loop
    if not v_key = any (v_keys) then
      raise exception 'unknown setting %', v_key using errcode = '22023';
    end if;
  end loop;
  select * into v_before from public.shop_settings for update;
  v_after := jsonb_populate_record(v_before, p);
  update public.shop_settings s
     set vat_percent = v_after.vat_percent,
         delivery_small_cents = v_after.delivery_small_cents,
         delivery_medium_cents = v_after.delivery_medium_cents,
         delivery_large_cents = v_after.delivery_large_cents,
         margin_percent = v_after.margin_percent,
         delivery_days = nullif(btrim(v_after.delivery_days), ''),
         quote_valid_days = v_after.quote_valid_days,
         partner_name = nullif(btrim(v_after.partner_name), ''),
         company_name = nullif(btrim(v_after.company_name), ''),
         company_address = nullif(btrim(v_after.company_address), ''),
         company_email = nullif(btrim(v_after.company_email), ''),
         vat_number = nullif(btrim(v_after.vat_number), ''),
         bank_details = nullif(btrim(v_after.bank_details), ''),
         address_keep_months = v_after.address_keep_months,
         updated_at = now(), updated_by = auth.uid()
   where s.id;
  perform public.write_audit('shop.settings', 'shop_settings',
    to_jsonb(v_before) - 'id' - 'updated_by' - 'updated_at',
    to_jsonb(v_after) - 'id' - 'updated_by' - 'updated_at', null);
end
$$;
