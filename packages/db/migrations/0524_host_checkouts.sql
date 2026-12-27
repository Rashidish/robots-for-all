-- Event builder EV-PAY-f2 (docs/specs/event-builder.md EV-76, EV-77; owner 2026-12-21): hosts'
-- checkouts, webhooks and refunds go through their own PayFast or Paystack account.
--
-- * shop_order_host(reference): for the shop service only, the host a ticket or sale order pays
--   (its payee) with that host's sealed keys, the buyer's email (Paystack needs one; PayFast sends
--   its receipt to it) and the event's name for the provider's page. Nothing for an order that
--   pays Robots For All or whose host has no keys.
-- * shop_host_payment_result(org, …): a webhook that came to /shop/webhook/<provider>/<org> is
--   recorded only for a payment whose order pays that same host, so one host's keys can never
--   mark another host's order paid. PayFast's own payment id is kept for its refunds.
-- * shop_host_keys(org) now names the organisation (the keys are bound to it).
-- * ticket_refunds_due gives the provider's payment id when one was kept (PayFast), else ours.

alter table public.ticket_payments
  add column payment_ref text check (payment_ref ~ '^[A-Za-z0-9_-]{1,64}$');

create or replace function public.shop_host_keys(p_org uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('organisation', a.organisation_id, 'provider', a.provider,
           'account', a.account_ref, 'ciphertext', k.ciphertext, 'iv', k.iv,
           'key_version', k.key_version)
    from public.organiser_pay_accounts a
    join public.host_pay_keys k on k.organisation_id = a.organisation_id
   where a.organisation_id = p_org
$$;

/** The host an order pays, with its sealed keys, for the shop service's checkout (EV-PAY-f2). */
create function public.shop_order_host(p_reference text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_ref text := upper(btrim(p_reference));
  v_org uuid;
  v_email text;
  v_item text;
  v_keys jsonb;
begin
  if v_ref like 'T-%' then
    select o.payee_org, o.buyer_email, c.name into v_org, v_email, v_item
      from public.ticket_orders o join public.competitions c on c.id = o.competition_id
     where o.reference = v_ref;
  elsif v_ref like 'M-%' then
    select o.payee_org, u.email, c.name into v_org, v_email, v_item
      from public.event_sale_orders o
      join public.competitions c on c.id = o.competition_id
      left join auth.users u on u.id = o.buyer_user
     where o.reference = v_ref;
  end if;
  if v_org is null then return null; end if;
  v_keys := public.shop_host_keys(v_org);
  if v_keys is null then return null; end if;
  return v_keys || jsonb_build_object('email', v_email, 'item', left(v_item, 100));
end
$$;

/**
 * A host's webhook (EV-PAY-f2): records the payment only when its order pays p_org, the host whose
 * keys checked the webhook. Returns the order's status, or null when no such payment is known.
 */
create function public.shop_host_payment_result(p_org uuid, p_provider text, p_provider_ref text,
  p_succeeded boolean, p_amount_cents integer, p_payment_ref text) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_payment uuid;
  v_payee uuid;
begin
  select p.id, o.payee_org into v_payment, v_payee
    from public.ticket_payments p join public.ticket_orders o on o.id = p.order_id
   where p.provider = p_provider and p.provider_ref = p_provider_ref;
  if v_payment is not null then
    if v_payee is distinct from p_org then
      raise exception 'this payment is not for this account' using errcode = '42501';
    end if;
    if p_succeeded and p_payment_ref ~ '^[A-Za-z0-9_-]{1,64}$' then
      update public.ticket_payments x set payment_ref = p_payment_ref
       where x.id = v_payment and x.status = 'pending';
    end if;
    return public.ticket_payment_result(p_provider, p_provider_ref, p_succeeded, p_amount_cents);
  end if;
  select o.payee_org into v_payee from public.event_sale_orders o
   where o.provider = p_provider and o.provider_ref = p_provider_ref;
  if not found then return null; end if;
  if v_payee is distinct from p_org then
    raise exception 'this payment is not for this account' using errcode = '42501';
  end if;
  return public.sale_payment_result(p_provider, p_provider_ref, p_succeeded, p_amount_cents);
end
$$;

create or replace function public.ticket_refunds_due() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reference', o.reference,
           'amount_cents', r.amount_cents, 'provider', p.provider,
           'payment_ref', coalesce(p.payment_ref, p.provider_ref), 'payee', o.payee_org)
           order by r.created_at), '[]')
    from public.ticket_refunds r
    join public.ticket_orders o on o.id = r.order_id
    join public.competitions c on c.id = o.competition_id
    join lateral (select x.* from public.ticket_payments x
                   where x.order_id = o.id and x.status = 'succeeded'
                   order by x.updated_at desc limit 1) p on true
   where r.status = 'pending' and r.method = 'provider'
     and c.sample = public.is_drafts_site()
$$;

revoke all on function public.shop_order_host(text),
  public.shop_host_payment_result(uuid, text, text, boolean, integer, text)
  from public, anon, authenticated;
grant execute on function public.shop_order_host(text),
  public.shop_host_payment_result(uuid, text, text, boolean, integer, text)
  to service_role;
