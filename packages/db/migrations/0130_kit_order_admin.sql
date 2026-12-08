-- Kit store KS-b3 (docs/specs/kit-store.md KS-3, KS-4): orders in the back office. Shop managers
-- and owners see the orders, mark an EFT or purchase-order payment received once the money is in
-- the bank, and cancel an order that won't be paid. Every change is in the audit log with who
-- made it. The full delivery address is shown only when one order is looked up by its reference
-- (the list shows the town and province), to keep personal data out of long lists.

/** The latest orders (200), or one by its reference; filtered by status if given. */
create function public.shop_orders_admin(p_reference text default null,
                                         p_status public.order_status default null)
returns table (reference text, created_at timestamptz, status public.order_status,
               pay_method public.pay_method, po_number text, quote_reference text,
               total_cents integer, lines jsonb, place text, ship_to jsonb, paid_at timestamptz,
               payment public.payment_status, payment_by text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner sees the orders' using errcode = '42501';
  end if;
  return query
    select o.reference, o.created_at, o.status, o.pay_method, o.po_number, o.quote_reference,
           o.total_cents, o.lines,
           nullif(concat_ws(', ', o.ship_to ->> 'town', o.ship_to ->> 'province'), ''),
           case when p_reference is not null then o.ship_to end,
           o.paid_at, p.status, p.provider
      from public.orders o
      left join lateral (select x.status, x.provider from public.payments x
                          where x.order_id = o.id order by x.updated_at desc limit 1) p on true
     where (p_reference is null or o.reference = upper(btrim(p_reference)))
       and (p_status is null or o.status = p_status)
     order by o.created_at desc
     limit 200;
end
$$;
revoke all on function public.shop_orders_admin(text, public.order_status) from public, anon;
grant execute on function public.shop_orders_admin(text, public.order_status) to authenticated;

/**
 * A shop manager marks an EFT or purchase-order payment received (the money is in the bank). The
 * amount must be the order's total; the bank's reference is kept with the payment.
 */
create function public.shop_mark_paid(p_reference text, p_amount_cents integer, p_bank_ref text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  o public.orders;
  v_ref text := btrim(coalesce(p_bank_ref, ''));
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner marks payments' using errcode = '42501';
  end if;
  select * into o from public.orders x where x.reference = upper(btrim(p_reference)) for update;
  if not found then
    raise exception 'order not found' using errcode = '22023';
  end if;
  if o.status <> 'awaiting_payment' or o.pay_method = 'card' then
    raise exception 'only an EFT or purchase-order order that waits for payment is marked paid here'
      using errcode = '22023';
  end if;
  if p_amount_cents is distinct from o.total_cents then
    raise exception 'the amount received must be the order''s total' using errcode = '22023';
  end if;
  if char_length(v_ref) not between 4 and 60 then
    raise exception 'add the bank''s reference for this payment (4 to 60 characters)'
      using errcode = '22023';
  end if;
  insert into public.payments (order_id, provider, provider_ref, amount_cents, status)
  values (o.id, o.pay_method::text, o.reference || ' ' || v_ref, o.total_cents, 'succeeded');
  update public.orders x set status = 'paid', paid_at = now() where x.id = o.id;
  perform public.write_audit('shop.order_marked_paid', 'orders:' || o.reference, null,
    jsonb_build_object('method', o.pay_method, 'amount_cents', o.total_cents, 'bank_ref', v_ref),
    null);
end
$$;
revoke all on function public.shop_mark_paid(text, integer, text) from public, anon;
grant execute on function public.shop_mark_paid(text, integer, text) to authenticated;

/** A shop manager cancels an order that waits for payment, with the reason (audit log). */
create function public.shop_cancel_order(p_reference text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  o public.orders;
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner cancels orders' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 3 and 300 then
    raise exception 'give a short reason' using errcode = '22023';
  end if;
  select * into o from public.orders x where x.reference = upper(btrim(p_reference)) for update;
  if not found or o.status <> 'awaiting_payment' then
    raise exception 'only an order that waits for payment can be cancelled' using errcode = '22023';
  end if;
  update public.orders x set status = 'cancelled' where x.id = o.id;
  perform public.write_audit('shop.order_cancelled', 'orders:' || o.reference,
    jsonb_build_object('status', o.status),
    jsonb_build_object('status', 'cancelled', 'reason', btrim(p_reason)), null);
end
$$;
revoke all on function public.shop_cancel_order(text, text) from public, anon;
grant execute on function public.shop_cancel_order(text, text) to authenticated;
