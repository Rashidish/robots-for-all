-- Event builder EV-i part 2 (docs/specs/event-builder.md EV-42, EV-46, EV-48): the back office's
-- Shop → Event tickets screen also lists our own events (to let one charge) and the event
-- organisers and foundations (to link a payment account).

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
    'accounts', coalesce((select jsonb_agg(jsonb_build_object('organisation', a.organisation_id,
              'name', o.name, 'provider', a.provider, 'can_split', a.can_split,
              'linked_at', a.linked_at) order by o.name)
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
