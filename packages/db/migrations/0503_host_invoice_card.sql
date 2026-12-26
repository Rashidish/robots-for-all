-- Event builder EV-PAY-d3 (docs/specs/event-builder.md EV-79; owner 2026-12-21): the host pays
-- an open invoice by card through our own payment link (the shop service, 0290), as well as by
-- EFT.
--
-- * An order placed by invoice whose invoice is still open may be paid by card: the shop service
--   starts the hosted checkout for the order's total, exactly as for an order placed by card.
-- * The provider's verified result pays the order, and the invoice with it (0489), marked paid by
--   card. Marking money received in the back office still marks it paid by EFT.
-- * Only the adult who ordered or an admin of the host organisation may pay (0290). A void or
--   paid invoice can't be paid again; foundations' monthly invoices are not paid here.

/** For the shop service: the order an adult is about to pay by card, or null. */
create or replace function public.event_services_pay_view(p_reference text, p_adult uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  o public.event_service_orders;
  i public.host_invoices;
begin
  select * into o from public.event_service_orders x
   where x.reference = upper(btrim(p_reference));
  if o.id is null or not public.may_pay_services(o, p_adult) then return null; end if;
  select * into i from public.host_invoices h where h.order_id = o.id;
  return jsonb_build_object('reference', o.reference, 'competition', o.competition_id,
    'status', o.status, 'method', o.method, 'total_cents', o.total_cents,
    'invoice', i.number,
    'card_ok', o.status = 'awaiting_payment'
               and (o.method = 'card' or (o.method = 'invoice' and i.status = 'open')));
end
$$;

/** For the shop service: the checkout has started; returns the amount owed. */
create or replace function public.event_services_payment_start(p_reference text, p_adult uuid,
  p_provider text, p_provider_ref text) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.event_service_orders;
begin
  select * into o from public.event_service_orders x
   where x.reference = upper(btrim(p_reference)) for update;
  if o.id is null or not public.may_pay_services(o, p_adult) then
    raise exception 'no such order' using errcode = '42501';
  end if;
  if o.status <> 'awaiting_payment'
     or not (o.method = 'card'
             or (o.method = 'invoice'
                 and exists (select 1 from public.host_invoices h
                              where h.order_id = o.id and h.status = 'open'))) then
    raise exception 'this order is not waiting for a card payment' using errcode = '22023';
  end if;
  update public.event_service_orders
     set provider = p_provider, provider_ref = p_provider_ref, pay_started_at = now()
   where id = o.id;
  if o.method = 'invoice' then
    perform public.write_audit('events.invoice_card_started',
      'host_invoice:' || (select h.number from public.host_invoices h where h.order_id = o.id),
      null, jsonb_build_object('order', o.reference, 'provider', p_provider, 'adult', p_adult),
      null);
  end if;
  return o.total_cents;
end
$$;

/**
 * For the shop service: the provider's verified result. Null when the payment is not for event
 * services; otherwise the order's status. A card payment marks its invoice paid by card.
 */
create or replace function public.event_services_payment_result(p_provider text,
  p_provider_ref text, p_succeeded boolean, p_amount_cents integer) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.event_service_orders;
begin
  select * into o from public.event_service_orders x
   where x.provider = p_provider and x.provider_ref = p_provider_ref for update;
  if o.id is null then return null; end if;
  if o.status <> 'awaiting_payment' then return o.status; end if;
  if not p_succeeded then return o.status; end if;
  if p_amount_cents is distinct from o.total_cents then
    raise exception 'the amount paid does not match the order' using errcode = '22023';
  end if;
  -- Read by host_invoice_follow_order for this transaction only: paid by card, not EFT.
  perform set_config('rfa.services_paid_by_card', 'on', true);
  update public.event_service_orders set status = 'paid', paid_at = now() where id = o.id;
  perform set_config('rfa.services_paid_by_card', '', true);
  perform public.write_audit('events.services_paid', 'event_service_order:' || o.reference, null,
    jsonb_build_object('provider', p_provider, 'total_cents', p_amount_cents), null);
  return 'paid';
end
$$;

/** The invoice follows its order (0489); paid by card when the provider's result paid it. */
create or replace function public.host_invoice_follow_order() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_no text;
  v_via text;
begin
  if tg_op = 'INSERT' then
    if new.method = 'invoice' and new.status = 'awaiting_payment' then
      perform public.issue_host_invoice(new);
    end if;
  elsif new.status is distinct from old.status then
    if new.status = 'paid' then
      v_via := case when new.method = 'card'
                         or coalesce(current_setting('rfa.services_paid_by_card', true), '') = 'on'
                    then 'card' else 'eft' end;
      update public.host_invoices
         set status = 'paid', paid_at = coalesce(new.paid_at, now()), paid_via = v_via
       where order_id = new.id and status = 'open'
      returning number into v_no;
      if v_no is not null then
        perform public.write_audit('events.invoice_paid', 'host_invoice:' || v_no, null,
          jsonb_build_object('order', new.reference, 'total_cents', new.total_cents,
            'via', v_via), null);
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

revoke all on function public.event_services_pay_view(text, uuid),
  public.event_services_payment_start(text, uuid, text, text),
  public.event_services_payment_result(text, text, boolean, integer),
  public.host_invoice_follow_order()
  from public, anon, authenticated;
grant execute on function public.event_services_pay_view(text, uuid),
  public.event_services_payment_start(text, uuid, text, text),
  public.event_services_payment_result(text, text, boolean, integer)
  to service_role;
