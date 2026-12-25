-- Event builder EV-PAY-a (docs/specs/event-builder.md EV-46, EV-72, EV-77; owner 2026-12-21):
-- we provide the service and each host takes its own money, so we never split a payment.
--
-- 1. Payment providers, each switched on or off for the platform and per kind of organiser
--    (PayFast and Paystack at launch; the test adapter for the drafts preview). A host's linked
--    account names one of them; while it is off the host can sell free tickets only, and no
--    checkout starts with a provider that is off for the event's kind of organiser.
-- 2. No split payments: an account can no longer be marked "the provider takes our fee off".
--    On an outside organiser's event no booking fee of ours comes from the buyer: our fees go on
--    the host's invoice (EV-79, EV-PAY-d). A host may add its own booking fee per ticket, which
--    is the host's money (fee_by 'host') and always paid by the buyer.
-- 3. The payout statement counts the host's own fee as the host's.

-- --- Providers ----------------------------------------------------------------------------------

create table public.payment_providers (
  id text primary key check (id ~ '^[a-z0-9_]{2,30}$'),
  name text not null check (char_length(btrim(name)) between 2 and 60),
  is_on boolean not null default true,
  -- Kinds of organiser the provider is switched off for: official (our own events), organiser,
  -- foundation.
  kinds_off text[] not null default '{}'
    check (kinds_off <@ array['official', 'organiser', 'foundation']),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.payment_providers enable row level security;
revoke all on public.payment_providers from public, anon, authenticated;

insert into public.payment_providers (id, name) values
  ('payfast', 'PayFast'),
  ('paystack', 'Paystack'),
  ('test', 'Test payments (drafts preview only)');
-- Any provider an account was already linked with stays known (and on), so nothing breaks.
insert into public.payment_providers (id, name)
select distinct a.provider, a.provider from public.organiser_pay_accounts a
on conflict (id) do nothing;

alter table public.organiser_pay_accounts
  add constraint organiser_pay_accounts_provider_known
  foreign key (provider) references public.payment_providers (id);

/** Whether a provider may take payments for an event (on, and not off for its kind of organiser). */
create function public.payment_provider_on(p_provider text, p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select p.is_on and not (public.ticket_organiser(p_comp) = any (p.kinds_off))
                     from public.payment_providers p where p.id = p_provider), false)
$$;

-- --- No split payments --------------------------------------------------------------------------

update public.organiser_pay_accounts set can_split = false where can_split;
alter table public.organiser_pay_accounts
  add constraint organiser_pay_accounts_no_split check (not can_split);

alter table public.competitions
  -- EV-46: the host's own booking fee per paid ticket, on an outside organiser's event only.
  add column host_fee_cents integer not null default 0 check (host_fee_cents between 0 and 50000);

-- The buyer pays a host's own fee; "the organiser pays the fee" is for our own events only.
update public.competitions set fee_paid_by = 'buyer' where not official and fee_paid_by <> 'buyer';
alter table public.competitions
  add constraint competitions_outside_fee_by_buyer check (official or fee_paid_by = 'buyer');

do $$
declare v_name text;
begin
  for v_name in
    select con.conname from pg_constraint con
     where con.conrelid = 'public.ticket_orders'::regclass and con.contype = 'c'
       and pg_get_constraintdef(con.oid) like '%fee_by%'
  loop
    execute format('alter table public.ticket_orders drop constraint %I', v_name);
  end loop;
end
$$;
alter table public.ticket_orders
  add constraint ticket_orders_fee_by_check
  check (fee_by in ('none', 'split', 'invoice', 'ours', 'host'));

/**
 * The booking fee on one paid ticket of p_cents (EV-46). Our own events: ours, from the back
 * office's fees while event_booking_fee is on. Outside organisers' events: only the host's own fee;
 * ours is never taken from the buyer.
 */
create or replace function public.ticket_fee(p_comp uuid, p_cents integer) returns integer
language sql stable security definer
set search_path = ''
as $$
  select case
    when p_cents <= 0 then 0
    when (select not c.official from public.competitions c where c.id = p_comp)
      then coalesce((select c.host_fee_cents from public.competitions c where c.id = p_comp), 0)
    when not public.event_module_on(p_comp, 'event_booking_fee') then 0
    else coalesce((
      select f.fixed_cents + round(p_cents * f.percent_bp / 10000.0)::int
        from public.ticket_fees f where f.organiser = 'official'), 0) end
$$;

/**
 * Every order on an outside organiser's event that carries a fee carries the host's own fee: the
 * order functions still name the old ways (split or invoiced), which no longer exist (EV-46).
 */
create function public.ticket_orders_host_fee() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.fee_by in ('split', 'invoice') then
    new.fee_by := 'host';
  end if;
  return new;
end
$$;
create trigger ticket_orders_host_fee before insert on public.ticket_orders
  for each row execute function public.ticket_orders_host_fee();

/** The host sets its own booking fee per paid ticket (0 removes it), outside events only. */
create function public.set_host_booking_fee(p_comp uuid, p_cents int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets this' using errcode = '42501';
  end if;
  if (select official from public.competitions where id = p_comp) then
    raise exception 'our own events use the back office''s booking fee' using errcode = '22023';
  end if;
  if p_cents is null or p_cents < 0 or p_cents > 50000 then
    raise exception 'a booking fee of R0 to R500 a ticket' using errcode = '22023';
  end if;
  update public.competitions set host_fee_cents = p_cents where id = p_comp;
  perform public.write_audit('tickets.host_fee', 'competition:' || p_comp, null,
    jsonb_build_object('cents', p_cents), null);
end
$$;

/** The organiser sets who pays the booking fee (EV-46): on our own events only. */
create or replace function public.set_ticket_fee_payer(p_comp uuid, p_by text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sets this' using errcode = '42501';
  end if;
  if p_by <> 'buyer' and not (select official from public.competitions where id = p_comp) then
    raise exception 'the buyer pays a host''s own booking fee' using errcode = '22023';
  end if;
  update public.competitions set fee_paid_by = p_by where id = p_comp;
  perform public.write_audit('tickets.fee_payer', 'competition:' || p_comp, null,
    jsonb_build_object('by', p_by), null);
end
$$;

-- --- Where the provider is checked --------------------------------------------------------------

/** Why an event can't sell paid tickets, or null (0293), now also the host's provider switched off. */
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
  if not public.payment_provider_on(v_acc.provider, p_comp) then
    return 'your payment provider is switched off for now';
  end if;
  return null;
end
$$;

/** No checkout starts with a provider switched off for the event's kind of organiser. */
create function public.ticket_payments_provider_on() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.payment_provider_on(new.provider,
       (select o.competition_id from public.ticket_orders o where o.id = new.order_id)) then
    raise exception 'this payment provider is switched off' using errcode = '42501';
  end if;
  return new;
end
$$;
-- Named to run after ticket_payments_sample (triggers run in name order), whose refusal is clearer.
create trigger ticket_payments_switched_on before insert on public.ticket_payments
  for each row execute function public.ticket_payments_provider_on();

create function public.sale_orders_provider_on() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.provider is not null and new.provider is distinct from old.provider
     and not public.payment_provider_on(new.provider, new.competition_id) then
    raise exception 'this payment provider is switched off' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger sale_orders_provider_on before update of provider on public.event_sale_orders
  for each row execute function public.sale_orders_provider_on();

/** What the shop service needs to take a payment: amount, fee and the host's account (no split). */
create or replace function public.ticket_order_pay_json(o public.ticket_orders) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('reference', o.reference, 'token', o.token, 'status', o.status,
    'pay_method', o.pay_method, 'total_cents', o.total_cents, 'fee_cents', o.fee_cents,
    'fee_by', o.fee_by,
    'payee', (select jsonb_build_object('provider', a.provider, 'account', a.account_ref)
                from public.organiser_pay_accounts a where a.organisation_id = o.payee_org))
$$;

-- --- The organiser's set-up and payout statement ------------------------------------------------

/** The organiser's ticket set-up (0388), with the host's own booking fee. */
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
    'fee_paid_by', (select fee_paid_by from public.competitions where id = p_comp),
    'host_fee_cents', (select host_fee_cents from public.competitions where id = p_comp),
    'waiting', (select count(*) from public.ticket_waitlist w
                  join public.ticket_types t on t.id = w.ticket_type_id
                 where t.competition_id = p_comp and w.done_at is null),
    'follow_on', public.event_module_on(p_comp, 'event_follow'),
    'follow_ticket', (select follow_ticket from public.competitions where id = p_comp));
end
$$;

/** The payout statement's lines (0287): the host's own booking fee is the host's. Audited. */
create or replace function public.event_payout_lines(p_comp uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sees the payout statement' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x order by x ->> 'at', x ->> 'reference'), '[]') into v_out from (
    select jsonb_build_object('at', o.paid_at, 'reference', o.reference, 'line', 'sale',
             'ticket', t.name, 'method', case when o.door_by is not null and o.pay_method = 'card'
                                              then 'link' else o.pay_method end,
             'seats', o.seats, 'gross_cents', o.total_cents, 'fee_cents', o.fee_cents,
             'fee_by', o.fee_by,
             'net_cents', o.total_cents - case when o.fee_by = 'host' then 0
                                               when c.fee_paid_by = 'buyer' or o.fee_by <> 'none'
                                                then o.fee_cents else 0 end) as x
      from public.ticket_orders o
      join public.ticket_types t on t.id = o.ticket_type_id
      join public.competitions c on c.id = o.competition_id
     where o.competition_id = p_comp and o.status = 'paid' and o.total_cents > 0
    union all
    select jsonb_build_object('at', coalesce(r.done_at, r.created_at), 'reference', o.reference,
             'line', 'refund', 'ticket', t.name, 'method', r.method, 'seats', r.seats,
             'gross_cents', -r.amount_cents, 'fee_cents', 0, 'fee_by', o.fee_by,
             'net_cents', -r.amount_cents, 'status', r.status)
      from public.ticket_refunds r
      join public.ticket_orders o on o.id = r.order_id
      join public.ticket_types t on t.id = o.ticket_type_id
     where r.competition_id = p_comp and r.status <> 'failed' and r.amount_cents > 0) q;
  perform public.write_audit('tickets.payout', 'competition:' || p_comp, null, null, null);
  return v_out;
end
$$;

-- --- Back office --------------------------------------------------------------------------------

/** Shop → Event tickets (0285), with the providers and no split. */
create or replace function public.ticket_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'fees', coalesce((select jsonb_agg(jsonb_build_object('organiser', f.organiser,
              'fixed_cents', f.fixed_cents, 'percent_bp', f.percent_bp, 'updated_at', f.updated_at)
              order by f.organiser) from public.ticket_fees f), '[]'),
    'providers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name,
              'is_on', p.is_on, 'kinds_off', to_jsonb(p.kinds_off), 'updated_at', p.updated_at)
              order by p.id = 'test', p.name) from public.payment_providers p), '[]'),
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('organisation', a.organisation_id,
              'name', o.name, 'provider', a.provider, 'linked_at', a.linked_at) order by o.name)
              from public.organiser_pay_accounts a
              join public.organisations o on o.id = a.organisation_id), '[]'),
    'organisers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
              'kind', o.kind, 'verified', o.verified_at is not null) order by o.name)
              from public.organisations o
             where o.kind::text in ('organiser', 'foundation')), '[]'),
    'official', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
              'status', c.status, 'charges_allowed', c.charges_allowed,
              'types', (select count(*) from public.ticket_types t where t.competition_id = c.id))
              order by c.opens_at desc)
              from public.competitions c where c.official and c.status <> 'cancelled'), '[]'),
    'switches', jsonb_build_object('event_payments', public.legal_switch_on('event_payments'),
              'event_payments_external', public.legal_switch_on('event_payments_external')));
end
$$;

/** The owner switches a provider on or off, for the platform and per kind of organiser. Audited. */
create function public.set_payment_provider(p_id text, p_on boolean, p_kinds_off text[])
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner switches payment providers' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'say on or off' using errcode = '22023';
  end if;
  if not coalesce(p_kinds_off, '{}') <@ array['official', 'organiser', 'foundation'] then
    raise exception 'kinds of organiser are official, organiser and foundation'
      using errcode = '22023';
  end if;
  update public.payment_providers
     set is_on = p_on, kinds_off = coalesce(p_kinds_off, '{}'), updated_at = now(),
         updated_by = public.current_adult()
   where id = p_id;
  if not found then raise exception 'no such provider' using errcode = '22023'; end if;
  perform public.write_audit('tickets.provider', 'payment_provider:' || p_id, null,
    jsonb_build_object('on', p_on, 'kinds_off', coalesce(p_kinds_off, '{}')), null);
end
$$;

/** The owner links (or with a null account removes) a host's account (0284): a known provider, never split. */
create or replace function public.set_organiser_pay_account(p_org uuid, p_provider text,
  p_account text, p_can_split boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner links payment accounts' using errcode = '42501';
  end if;
  if coalesce(p_can_split, false) then
    raise exception 'we never split a payment: our fees go on the host''s invoice'
      using errcode = '22023';
  end if;
  if p_account is null then
    delete from public.organiser_pay_accounts where organisation_id = p_org;
  else
    if not exists (select 1 from public.organisations o where o.id = p_org
                    and o.kind::text in ('organiser', 'foundation')) then
      raise exception 'only event organisers and foundations take money for events'
        using errcode = '22023';
    end if;
    if not exists (select 1 from public.payment_providers p where p.id = p_provider) then
      raise exception 'choose PayFast or Paystack' using errcode = '22023';
    end if;
    insert into public.organiser_pay_accounts (organisation_id, provider, account_ref, linked_by)
    values (p_org, p_provider, btrim(p_account), public.current_adult())
    on conflict (organisation_id) do update set provider = excluded.provider,
      account_ref = excluded.account_ref, can_split = false, linked_at = now(),
      linked_by = excluded.linked_by;
  end if;
  perform public.write_audit('tickets.pay_account', 'organisation:' || p_org, null,
    jsonb_build_object('provider', p_provider, 'removed', p_account is null), null);
end
$$;

revoke all on function public.payment_provider_on(text, uuid),
  public.ticket_orders_host_fee(), public.set_host_booking_fee(uuid, int),
  public.ticket_payments_provider_on(), public.sale_orders_provider_on(),
  public.set_payment_provider(text, boolean, text[])
  from public, anon, authenticated;
grant execute on function public.set_host_booking_fee(uuid, int),
  public.set_payment_provider(text, boolean, text[])
  to authenticated;
