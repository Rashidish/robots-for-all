-- Event builder EV-l5 (docs/specs/event-builder.md EV-65): event services for a foundation are
-- included in its licence (EV-63, migration 0306) or invoiced monthly. A foundation's organiser can
-- put an event's services order on the foundation's monthly invoice: the event may open at once,
-- while its licence is in force, and the order waits on the month's statement. A competition
-- manager or owner marks a month's statement paid when the money is in (audited). Tickets, door
-- sales, merchandise and donations already go straight to the foundation's own payment account
-- (EV-42: ticket_charge_block treats foundations as outside organisers) and booking fees have a
-- rate per kind of organiser, foundations included (ticket_fees, may be zero).

alter table public.event_service_orders drop constraint event_service_orders_method_check;
alter table public.event_service_orders add constraint event_service_orders_method_check
  check (method in ('none', 'invoice', 'card', 'monthly'));

/** May this event's services go on the organisation's monthly invoice: a foundation's event with its licence in force. */
create function public.services_monthly_allowed(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select not c.official and o.kind::text = 'foundation'
                          and exists (select 1 from public.foundation_licences l
                                       where l.organisation_id = o.id
                                         and l.starts_on <= current_date
                                         and (l.ends_on is null or l.ends_on >= current_date))
                     from public.competitions c
                     join public.organisations o on o.id = c.organisation_id
                    where c.id = p_comp), false)
$$;

create or replace function public.place_event_services_order(p_comp uuid, p jsonb, p_method text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  q jsonb;
  o public.event_service_orders;
  v_method text;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  if exists (select 1 from public.event_service_orders x
              where x.competition_id = p_comp and x.status = 'paid') then
    raise exception 'this event''s services are paid already' using errcode = '22023';
  end if;
  q := public.event_services_quote(p_comp, p);
  v_method := case when (q ->> 'to_pay_cents')::int = 0 then 'none' else p_method end;
  if v_method not in ('none', 'invoice', 'card', 'monthly') then
    raise exception 'choose invoice or card' using errcode = '22023';
  end if;
  if v_method = 'monthly' and not public.services_monthly_allowed(p_comp) then
    raise exception 'only a foundation''s events go on its monthly invoice' using errcode = '22023';
  end if;
  update public.event_service_orders set status = 'cancelled'
   where competition_id = p_comp and status = 'awaiting_payment';
  insert into public.event_service_orders (reference, competition_id, organisation_id, package_id,
    lines, participants, tickets, package_cents, subtotal_cents, discount_cents, total_cents,
    method, status, sponsor, ordered_by, paid_at)
  select public.new_services_reference(), p_comp, c.organisation_id, q ->> 'package', q -> 'lines',
    (q ->> 'participants')::int, (q ->> 'tickets')::int, (q ->> 'package_cents')::int,
    (q ->> 'subtotal_cents')::int, (q ->> 'discount_cents')::int, (q ->> 'total_cents')::int,
    v_method, case when v_method = 'none' then 'paid' else 'awaiting_payment' end,
    q ->> 'sponsor', public.current_adult(), case when v_method = 'none' then now() end
    from public.competitions c where c.id = p_comp
  returning * into o;
  perform public.write_audit('events.services_order', 'competition:' || p_comp, null,
    jsonb_build_object('reference', o.reference, 'total_cents', o.total_cents,
      'method', o.method, 'items', jsonb_array_length(o.lines)), null);
  return public.event_service_order_json(o);
end
$$;

/** An event opens once its services are paid, or on a foundation's monthly invoice. */
create or replace function public.event_services_open_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'open' and (tg_op = 'INSERT' or old.status <> 'open')
     and public.event_services_priced(new.id)
     and not exists (select 1 from public.event_service_orders o
                      where o.competition_id = new.id
                        and (o.status = 'paid'
                             or (o.status = 'awaiting_payment' and o.method = 'monthly'
                                 and public.services_monthly_allowed(new.id)))) then
    raise exception 'order and pay for the event''s services before it opens'
      using errcode = '22023';
  end if;
  return new;
end
$$;

/**
 * Each foundation's monthly statement (owners and competition managers): per foundation and month
 * (Johannesburg time) the orders on its monthly invoice, their total and whether it is paid.
 */
create function public.foundation_services_statements() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('organisation', s.organisation_id,
           'foundation', g.name, 'month', s.month, 'orders', s.orders,
           'total_cents', s.total_cents, 'waiting_cents', s.waiting_cents)
           order by s.month desc, g.name)
    from (select o.organisation_id,
                 to_char(o.created_at at time zone 'Africa/Johannesburg', 'YYYY-MM') as month,
                 jsonb_agg(jsonb_build_object('reference', o.reference, 'event', c.name,
                   'total_cents', o.total_cents, 'status', o.status) order by o.created_at)
                   as orders,
                 sum(o.total_cents)::int as total_cents,
                 sum(o.total_cents) filter (where o.status = 'awaiting_payment')::int
                   as waiting_cents
            from public.event_service_orders o
            join public.competitions c on c.id = o.competition_id
           where o.method = 'monthly' and o.status <> 'cancelled'
           group by o.organisation_id, 2) s
    join public.organisations g on g.id = s.organisation_id), '[]');
end
$$;

/** The month's statement is paid: every order on it waiting is marked paid (audited). */
create function public.mark_foundation_month_paid(p_org uuid, p_month text) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_count int;
  v_cents int;
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  if p_month is null or p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'give the month as YYYY-MM' using errcode = '22023';
  end if;
  with paid as (
    update public.event_service_orders o set status = 'paid', paid_at = now()
     where o.organisation_id = p_org and o.method = 'monthly' and o.status = 'awaiting_payment'
       and to_char(o.created_at at time zone 'Africa/Johannesburg', 'YYYY-MM') = p_month
    returning o.total_cents)
  select count(*), coalesce(sum(total_cents), 0) into v_count, v_cents from paid;
  if v_count = 0 then
    raise exception 'nothing waiting on that month''s statement' using errcode = '22023';
  end if;
  perform public.write_audit('events.services_month_paid', 'foundation:' || p_org, null,
    jsonb_build_object('month', p_month, 'orders', v_count, 'total_cents', v_cents), null);
  return v_count;
end
$$;

-- The menu tells the cart whether the monthly invoice may be chosen.
create or replace function public.event_services_menu(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser orders event services' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'priced', public.event_services_priced(p_comp),
    'organiser', public.ticket_organiser(p_comp),
    'discount_bp', case when public.event_services_priced(p_comp)
                        then public.event_services_discount(p_comp) else 0 end,
    'sponsor', (select c.services_sponsor from public.competitions c where c.id = p_comp),
    'monthly', public.services_monthly_allowed(p_comp),
    'items', public.event_service_items(p_comp),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
                  'price_cents', k.price_cents,
                  'items', coalesce((select jsonb_agg(i.service_id order by i.service_id)
                                       from public.event_service_package_items i
                                      where i.package_id = k.id), '[]')) order by k.name)
                  from public.event_service_packages k where k.is_on), '[]'),
    'order', (select public.event_service_order_json(o) from public.event_service_orders o
               where o.competition_id = p_comp and o.status <> 'cancelled'));
end
$$;

revoke all on function public.services_monthly_allowed(uuid),
  public.foundation_services_statements(), public.mark_foundation_month_paid(uuid, text)
  from public;
grant execute on function public.foundation_services_statements(),
  public.mark_foundation_month_paid(uuid, text) to authenticated;
