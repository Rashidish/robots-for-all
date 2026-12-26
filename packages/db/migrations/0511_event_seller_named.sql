-- Event builder EV-PAY-e2 (docs/specs/event-builder.md EV-78; ECTA §43): the host is the seller.
--
-- * A host that takes money for its events (a verified event organiser or foundation) records its
--   seller details beside its payment account: the name it sells under, an email address, and a
--   phone number and address if it gives them. Only its admins set them (audited); nothing that
--   looks like a card number (migration 0508).
-- * A host sells paid tickets only once its seller details are in (ticket_charge_block,
--   ticket_host_block), as it does once its payment account is linked.
-- * Every paid ticket on the public event card, and every paid order (the ticket page, which is
--   the buyer's receipt), names its seller: the ticket type's host (the lead or a co-host), or
--   Robots For All on our own events (EV-48), with Robots For All as the platform. The price,
--   the fees and the event's refund rule are shown as before; the refund rule's wording and any
--   cooling-off rule wait for the lawyer (lawyer review §3.13), so paid tickets stay behind the
--   event_payments legal switch.
-- * We keep only the payment's status and reference, never card data (EV-75).

create table public.host_seller_details (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  trading_name text not null check (char_length(btrim(trading_name)) between 2 and 120),
  email text not null check (email ~ '^[^@\s]{1,64}@[^@\s]{1,190}\.[^@\s]{2,}$'),
  phone text check (phone is null or phone ~ '^\+?[0-9][0-9 ()-]{6,19}$'),
  address text check (address is null or char_length(btrim(address)) between 5 and 200),
  saved_at timestamptz not null default now(),
  saved_by uuid references auth.users (id) on delete set null,
  check (not public.has_card_number(trading_name)),
  check (not public.has_card_number(address))
);
alter table public.host_seller_details enable row level security;
revoke all on public.host_seller_details from public, anon, authenticated;

/** The organisation's admin saves its seller details (EV-78); audited. */
create function public.save_seller_details(p_org uuid, p_name text, p_email text, p_phone text,
  p_address text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin sets its seller details' using errcode = '42501';
  end if;
  if not public.host_may_link(p_org) then
    raise exception 'only verified event organisers and foundations take money for events'
      using errcode = '22023';
  end if;
  select to_jsonb(d) - 'saved_at' - 'saved_by' - 'organisation_id' into v_before
    from public.host_seller_details d where d.organisation_id = p_org;
  insert into public.host_seller_details as d
    (organisation_id, trading_name, email, phone, address, saved_by)
  values (p_org, btrim(p_name), lower(btrim(p_email)), nullif(btrim(coalesce(p_phone, '')), ''),
          nullif(btrim(coalesce(p_address, '')), ''), auth.uid())
  on conflict (organisation_id) do update
    set trading_name = excluded.trading_name, email = excluded.email, phone = excluded.phone,
        address = excluded.address, saved_at = now(), saved_by = excluded.saved_by;
  select to_jsonb(d) - 'saved_at' - 'saved_by' - 'organisation_id' into v_after
    from public.host_seller_details d where d.organisation_id = p_org;
  perform public.write_audit('payments.seller_details', 'organisation:' || p_org, v_before,
    v_after, null);
end
$$;

/**
 * Who sells a paid ticket of p_comp hosted by p_host (null: the lead host): the host's seller
 * details, or Robots For All on our own events. Robots For All is always the platform.
 */
create function public.ticket_seller(p_comp uuid, p_host uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case
    when c.official then jsonb_build_object('robots_for_all', true)
    else (select jsonb_build_object('robots_for_all', false,
                   'name', coalesce(d.trading_name, o.name), 'email', d.email,
                   'phone', d.phone, 'address', d.address)
            from public.organisations o
            left join public.host_seller_details d on d.organisation_id = o.id
           where o.id = coalesce(p_host, c.organisation_id))
  end
    from public.competitions c where c.id = p_comp
$$;

create or replace function public.ticket_charge_block(p_comp uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_kind text := public.ticket_organiser(p_comp);
  v_acc public.organiser_pay_accounts;
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null then return 'no such event'; end if;
  -- A sample event charges in the provider's test mode on the drafts preview only.
  if c.sample then
    if public.is_drafts_site() then return null; end if;
    return 'sample events take test payments on the drafts preview only';
  end if;
  if c.class_id is not null then return 'class events stay free'; end if;
  if not public.legal_switch_on('event_payments') then return 'paid tickets are not open yet'; end if;
  if c.official then
    if not c.charges_allowed then return 'our own events are free unless the back office lets this one charge'; end if;
    return null;
  end if;
  if v_kind not in ('organiser', 'foundation') then
    return 'events of schools, clubs and families stay free';
  end if;
  if not public.legal_switch_on('event_payments_external') then
    return 'outside organisers can''t sell paid tickets yet';
  end if;
  select * into v_acc from public.organiser_pay_accounts a where a.organisation_id = c.organisation_id;
  if v_acc.organisation_id is null then
    return 'link your payment account first';
  end if;
  if not exists (select 1 from public.host_seller_details d
                  where d.organisation_id = c.organisation_id) then
    return 'add your seller details first';
  end if;
  if not public.payment_provider_on(v_acc.provider, p_comp) then
    return 'your payment provider is switched off for now';
  end if;
  return null;
end
$$;

create or replace function public.ticket_host_block(p_comp uuid, p_host uuid) returns text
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
  if not exists (select 1 from public.host_seller_details d where d.organisation_id = p_host) then
    return 'this host has not added its seller details';
  end if;
  if not public.payment_provider_on_for_org(v_acc.provider, p_host) then
    return 'this host''s payment provider is switched off for now';
  end if;
  return null;
end
$$;

/** EV-78: each paid ticket on the public card names its seller (the host, not shown as an id). */
create or replace function public.event_tickets(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.ticket_type_json(t) - 'offer_hours' - 'open' - 'host'
                            || case when t.kind = 'paid'
                                    then jsonb_build_object('seller',
                                           public.ticket_seller(t.competition_id, t.host_org))
                                    else '{}'::jsonb end
                            order by t.price_cents, t.created_at), '[]')
    from public.ticket_types t
    join public.competitions c on c.id = t.competition_id
   where t.competition_id = p_comp and t.open and t.kind <> 'complimentary'
     and c.status = 'open' and c.hidden_at is null and c.visibility = 'public'
     and (not c.sample or public.is_drafts_site())
     and (t.kind <> 'paid' or public.ticket_type_block(t.id) is null)
$$;

/** EV-78: a paid order names its seller and Robots For All as the platform. */
create or replace function public.ticket_order_json(o public.ticket_orders) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reference', o.reference, 'competition', o.competition_id, 'event', c.name,
    'ticket', t.name, 'kind', t.kind, 'seats', o.seats, 'unit_cents', o.unit_cents,
    'fee_cents', o.fee_cents, 'total_cents', o.total_cents, 'pay_method', o.pay_method,
    'sponsor', o.sponsor, 'status', o.status, 'created_at', o.created_at,
    'expires_at', o.expires_at, 'paid_at', o.paid_at, 'buyer_name', o.buyer_name,
    'seats_held', public.ticket_seats_held(o.id),
    'refund_block', public.ticket_refund_block(o.id),
    'refund_rule', c.refund_rule, 'refund_days', c.refund_days,
    -- EV-78: the seller of a paid order (the ticket page is the buyer's receipt).
    'seller', case when t.kind = 'paid' then public.ticket_seller(o.competition_id, t.host_org) end,
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('seats', r.seats,
                           'amount_cents', r.amount_cents, 'reason', r.reason,
                           'method', r.method, 'status', r.status, 'created_at', r.created_at)
                           order by r.created_at)
                           from public.ticket_refunds r where r.order_id = o.id), '[]'),
    'passes', coalesce((select jsonb_agg(public.pass_json(p) || jsonb_build_object(
                          'title', c.name, 'ticket', t.name, 'seat', k.seat,
                          'holder', k.holder_name,
                          'used', exists (select 1 from public.event_pass_scans s
                                           where s.pass_id = p.id)) order by k.seat)
                          from public.tickets k
                          join public.event_passes p on p.id = k.pass_id
                         where k.order_id = o.id and k.cancelled_at is null
                           and p.cancelled_at is null), '[]'))
    from public.competitions c, public.ticket_types t
   where c.id = o.competition_id and t.id = o.ticket_type_id
$$;

create or replace function public.my_pay_account(p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin sees this' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'may_link', public.host_may_link(p_org),
    -- EV-78: the seller details shown on its paid tickets and receipts.
    'seller', (select jsonb_build_object('name', d.trading_name, 'email', d.email,
                  'phone', d.phone, 'address', d.address, 'saved_at', d.saved_at)
                 from public.host_seller_details d where d.organisation_id = p_org),
    'account', (select jsonb_build_object('provider', a.provider, 'name', p.name,
                  'hint', right(a.account_ref, 4), 'linked_at', a.linked_at,
                  'keys', exists (select 1 from public.host_pay_keys k
                                   where k.organisation_id = a.organisation_id),
                  'on', public.payment_provider_on_for_org(a.provider, p_org))
                  from public.organiser_pay_accounts a
                  join public.payment_providers p on p.id = a.provider
                 where a.organisation_id = p_org),
    'providers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)
                  order by p.id)
                  from public.payment_providers p
                 where p.id <> 'test' and public.payment_provider_on_for_org(p.id, p_org)), '[]'));
end
$$;

revoke all on function public.save_seller_details(uuid, text, text, text, text),
  public.ticket_seller(uuid, uuid) from public, anon, authenticated;
grant execute on function public.save_seller_details(uuid, text, text, text, text) to authenticated;
