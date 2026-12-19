-- Event builder EV-j part 2 (docs/specs/event-builder.md EV-47): the back office's Event services
-- page also lists the organisers' events, so a competition manager can mark one as paid for by
-- a sponsor and see which have paid. Redefines event_services_back_office from migration 0288
-- with an "events" list; nothing else changes.

create or replace function public.event_services_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('competition_manager')) then
    raise exception 'only the owner or a competition manager' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind,
               'module', s.module, 'is_on', s.is_on, 'basis', s.basis,
               'price_cents', s.price_cents, 'updated_at', s.updated_at)
               order by s.kind desc, s.id) from public.event_services s), '[]'),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name,
               'price_cents', k.price_cents, 'is_on', k.is_on,
               'items', coalesce((select jsonb_agg(i.service_id order by i.service_id)
                                    from public.event_service_package_items i
                                   where i.package_id = k.id), '[]')) order by k.name)
               from public.event_service_packages k), '[]'),
    'discounts', coalesce((select jsonb_agg(jsonb_build_object('organiser', d.organiser,
               'percent_bp', d.percent_bp) order by d.organiser)
               from public.event_service_discounts d), '[]'),
    'orders', coalesce((select jsonb_agg(public.event_service_order_json(o)
               || jsonb_build_object('event', c.name, 'organisation', g.name)
               order by o.created_at desc)
               from public.event_service_orders o
               join public.competitions c on c.id = o.competition_id
               left join public.organisations g on g.id = o.organisation_id
              where o.status <> 'cancelled'), '[]'),
    -- The latest 200 events of organisations (not ours, not classes): sponsor and paid state.
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name,
               'status', e.status, 'organisation', e.organisation, 'kind', e.kind,
               'sponsor', e.services_sponsor, 'priced', public.event_services_priced(e.id),
               'paid', exists (select 1 from public.event_service_orders o
                                where o.competition_id = e.id and o.status = 'paid'))
               order by e.created_at desc)
               from (select c.id, c.name, c.status, c.services_sponsor, c.created_at,
                            g.name as organisation, g.kind::text as kind
                       from public.competitions c
                       join public.organisations g on g.id = c.organisation_id
                      where not c.official and c.class_id is null
                      order by c.created_at desc limit 200) e), '[]'));
end
$$;
