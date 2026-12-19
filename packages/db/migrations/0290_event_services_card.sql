-- Event builder EV-j part 3 (docs/specs/event-builder.md EV-47): an organiser pays for an event's
-- services by card through the shop service (apps/shop, the only holder of the payment
-- provider's keys), as kit store and ticket orders do. The database decides what is owed and who
-- may pay it; the shop service only starts the hosted checkout and records the provider's
-- verified result. An order is paid only when the amount matches.

alter table public.event_service_orders
  add column provider text check (provider ~ '^[a-z0-9_]{2,30}$'),
  add column provider_ref text check (char_length(provider_ref) between 4 and 200),
  add column pay_started_at timestamptz;
create unique index event_service_orders_provider_ref on public.event_service_orders
  (provider, provider_ref) where provider_ref is not null;

/** May this adult pay this order: the one who ordered it, or an admin of its organisation? */
create function public.may_pay_services(o public.event_service_orders, p_adult uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_adult is not null and (o.ordered_by = p_adult or exists (
    select 1 from public.organisation_staff s
     where s.organisation_id = o.organisation_id and s.user_id = p_adult and s.role = 'admin'))
$$;

/** For the shop service: the order an adult is about to pay by card, or null. */
create function public.event_services_pay_view(p_reference text, p_adult uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare o public.event_service_orders;
begin
  select * into o from public.event_service_orders x
   where x.reference = upper(btrim(p_reference));
  if o.id is null or not public.may_pay_services(o, p_adult) then return null; end if;
  return jsonb_build_object('reference', o.reference, 'competition', o.competition_id,
    'status', o.status, 'method', o.method, 'total_cents', o.total_cents);
end
$$;

/** For the shop service: the checkout has started; returns the amount owed. */
create function public.event_services_payment_start(p_reference text, p_adult uuid,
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
  if o.status <> 'awaiting_payment' or o.method <> 'card' then
    raise exception 'this order is not waiting for a card payment' using errcode = '22023';
  end if;
  update public.event_service_orders
     set provider = p_provider, provider_ref = p_provider_ref, pay_started_at = now()
   where id = o.id;
  return o.total_cents;
end
$$;

/**
 * For the shop service: the provider's verified result. Null when the payment is not for event
 * services (the shop service then tries its other orders); otherwise the order's status.
 */
create function public.event_services_payment_result(p_provider text, p_provider_ref text,
  p_succeeded boolean, p_amount_cents integer) returns text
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
  update public.event_service_orders set status = 'paid', paid_at = now() where id = o.id;
  perform public.write_audit('events.services_paid', 'event_service_order:' || o.reference, null,
    jsonb_build_object('provider', p_provider, 'total_cents', p_amount_cents), null);
  return 'paid';
end
$$;

/** The organiser back from the checkout (/competitions/services/#S-…): the order's event, or null. */
create function public.event_services_order_event(p_reference text) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select o.competition_id from public.event_service_orders o
   where o.reference = upper(btrim(p_reference)) and public.confirms_results(o.competition_id)
$$;

revoke all on function public.event_services_order_event(text) from public, anon, authenticated;
grant execute on function public.event_services_order_event(text) to authenticated;

revoke all on function public.may_pay_services(public.event_service_orders, uuid),
  public.event_services_pay_view(text, uuid),
  public.event_services_payment_start(text, uuid, text, text),
  public.event_services_payment_result(text, text, boolean, integer)
  from public, anon, authenticated;
grant execute on function public.event_services_pay_view(text, uuid),
  public.event_services_payment_start(text, uuid, text, text),
  public.event_services_payment_result(text, text, boolean, integer)
  to service_role;
