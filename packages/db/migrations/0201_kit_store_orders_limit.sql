-- Modules MOD-g4b (spec docs/specs/modules.md §5.8): the kit store's orders a day. An adult could
-- place at most 10 orders in a day, fixed in create_order (0129). It is now a limit in the register,
-- set for the platform from Modules → Limits between 1 and 10 (a guard against misuse, so it can be
-- tightened, never loosened). The default is 10, so nothing changes until someone sets a value.
-- Buyers are adults, not classes, so it is set for the platform only.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('kit_store.orders_per_person_day', 'kit_store', null, 'quota', 'count', 'person', 'day',
    'max', 10, 1, 10, false, array['platform'], 'create_order (0129)');

-- create_order again (from 0129), reading the limit.
create or replace function public.create_order(p_items jsonb, p_quote text, p_ship_to jsonb,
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
  -- Orders a day (MOD-g4b): the platform's value from the back office, never above 10.
  if (select count(*) from public.orders o
       where o.adult = auth.uid() and o.created_at > now() - interval '1 day')
     >= public.module_limit_value('kit_store.orders_per_person_day') then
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
