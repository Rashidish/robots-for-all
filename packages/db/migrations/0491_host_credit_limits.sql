-- Event builder EV-PAY-d2a (docs/specs/event-builder.md EV-79; owner 2026-12-21): a credit limit
-- per organiser. The owner sets how much a host may owe us on open invoices (none set: no limit).
-- A services order by invoice that would take the host's open invoices over its limit is refused:
-- the host pays by card instead, or pays what it owes first. The cart shows how much invoice
-- credit is left. Lead hosts and co-hosts alike (EV-74); foundations' monthly invoices (EV-65)
-- and card orders are not counted. Every change of limit is audited.

create table public.host_credit_limits (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  limit_cents integer not null check (limit_cents between 0 and 100000000),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.host_credit_limits enable row level security;
revoke all on public.host_credit_limits from public, anon, authenticated;

/** What the host owes on open invoices, leaving out its invoice on p_except (an event). Internal. */
create function public.host_owed_cents(p_org uuid, p_except uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum(i.total_cents), 0)::int
    from public.host_invoices i
   where i.organisation_id = p_org and i.status = 'open'
     and i.competition_id is distinct from p_except
$$;

/** What the host may still put on invoice, its invoice on p_except given back (null: no limit). */
create function public.host_invoice_credit_left(p_org uuid, p_except uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select greatest(l.limit_cents - public.host_owed_cents(p_org, p_except), 0)::int
    from public.host_credit_limits l where l.organisation_id = p_org
$$;

/** An order by invoice must fit in the host's credit left (the order it replaces is freed first). */
create function public.event_service_orders_credit_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare v_left int;
begin
  if new.method = 'invoice' and new.status = 'awaiting_payment' then
    v_left := public.host_invoice_credit_left(new.organisation_id, null);
    if v_left is not null and new.total_cents > v_left then
      raise exception 'this order is over your invoice credit limit: pay by card, or pay what you owe first'
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;
create trigger event_service_orders_credit before insert on public.event_service_orders
  for each row execute function public.event_service_orders_credit_guard();

-- The cart sees the credit left (the host's waiting order, which a new one replaces, given back).
create or replace function public.services_menu_for(p_comp uuid, p_org uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'priced', public.event_services_priced_for(p_comp, p_org),
    'organiser', public.services_kind_for(p_comp, p_org),
    'discount_bp', case when public.event_services_priced_for(p_comp, p_org)
                        then public.event_services_discount_for(p_comp, p_org) else 0 end,
    'sponsor', (select c.services_sponsor from public.competitions c where c.id = p_comp),
    'monthly', public.services_monthly_allowed_for(p_comp, p_org),
    'invoice_left_cents', public.host_invoice_credit_left(p_org, p_comp),
    'items', public.event_service_items_for(p_comp, p_org),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
                  'price_cents', k.price_cents,
                  'items', coalesce((select jsonb_agg(i.service_id order by i.service_id)
                                       from public.event_service_package_items i
                                      where i.package_id = k.id), '[]')) order by k.name)
                  from public.event_service_packages k where k.is_on), '[]'),
    'order', (select public.event_service_order_json(o) from public.event_service_orders o
               where o.competition_id = p_comp and o.status <> 'cancelled'
                 and o.organisation_id is not distinct from p_org))
$$;

/** The owner sets an organisation's invoice credit limit (null: no limit). */
create function public.set_host_credit_limit(p_org uuid, p_cents int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner sets credit limits' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organisations o where o.id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_cents is null then
    delete from public.host_credit_limits where organisation_id = p_org;
  elsif p_cents not between 0 and 100000000 then
    raise exception 'a credit limit is R0 to R1 000 000' using errcode = '22023';
  else
    insert into public.host_credit_limits (organisation_id, limit_cents, updated_by)
    values (p_org, p_cents, public.current_adult())
    on conflict (organisation_id) do update set limit_cents = excluded.limit_cents,
      updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform public.write_audit('events.credit_limit', 'organisation:' || p_org, null,
    jsonb_build_object('limit_cents', p_cents), null);
end
$$;

/** The back office's credit limits, with what each host owes on open invoices. */
create function public.host_credit_limits_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('organisation_id', l.organisation_id,
           'organisation', g.name, 'limit_cents', l.limit_cents,
           'owed_cents', public.host_owed_cents(l.organisation_id, null))
           order by g.name)
    from public.host_credit_limits l
    join public.organisations g on g.id = l.organisation_id), '[]');
end
$$;

revoke all on function public.host_owed_cents(uuid, uuid), public.host_invoice_credit_left(uuid, uuid),
  public.event_service_orders_credit_guard(), public.set_host_credit_limit(uuid, int),
  public.host_credit_limits_back_office()
  from public, anon, authenticated;
grant execute on function public.set_host_credit_limit(uuid, int),
  public.host_credit_limits_back_office()
  to authenticated;
