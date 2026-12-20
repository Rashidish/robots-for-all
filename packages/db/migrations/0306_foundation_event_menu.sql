-- Event builder EV-l3a (docs/specs/event-builder.md EV-63; foundations FO-46): the licence sets a
-- foundation's event menu. An owner records, from the signed licence, which event services and
-- blocks the foundation may use and whether each is included in the licence or paid per event.
-- The foundation's event services cart shows only those; an included one costs nothing. Until an
-- owner records the menu, a foundation's cart is empty. Granting items on to centres waits for
-- centre events (l3b).

create table public.foundation_licence_items (
  organisation_id uuid not null
    references public.foundation_licences (organisation_id) on delete cascade,
  service_id text not null references public.event_services (id) on delete cascade,
  basis text not null check (basis in ('included', 'per_event')),
  primary key (organisation_id, service_id)
);
alter table public.foundation_licence_items enable row level security;
revoke all on public.foundation_licence_items from public, anon, authenticated;

/**
 * How the licence covers one item for an event: null when the event is not a foundation's (no
 * licence menu applies), 'none' when the licence leaves it out, else 'included' or 'per_event'.
 */
create function public.licence_item(p_comp uuid, p_service text) returns text
language sql stable security definer
set search_path = ''
as $$
  select case when o.kind::text <> 'foundation' or c.official then null
              else coalesce((select i.basis from public.foundation_licence_items i
                              where i.organisation_id = o.id and i.service_id = p_service), 'none')
         end
    from public.competitions c
    join public.organisations o on o.id = c.organisation_id
   where c.id = p_comp
$$;

/** Items an organiser may choose; a foundation's event shows only what its licence lists. */
create or replace function public.event_service_items(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'kind', s.kind, 'module', s.module,
           'basis', case when l.v = 'included' then 'free' else s.basis end,
           'price_cents', case when l.v = 'included' then null else s.price_cents end,
           'licence', l.v,
           'allowed', s.is_on and (s.module is null or public.event_module_on(p_comp, s.module))
                      and coalesce(l.v, '') <> 'none')
           order by s.kind desc, s.id), '[]')
    from public.event_services s
    cross join lateral (select public.licence_item(p_comp, s.id) as v) l
$$;

-- The quote follows the licence: an item it leaves out can't be chosen; an included one is free.
create or replace function public.event_services_quote(p_comp uuid, p jsonb) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_items text[];
  v_pkg public.event_service_packages;
  v_participants int := coalesce((p ->> 'participants')::int, 0);
  v_tickets int := coalesce((p ->> 'tickets')::int, 0);
  v_priced boolean := public.event_services_priced(p_comp);
  v_lines jsonb := '[]';
  v_sub int := 0;
  v_bp int;
  v_disc int;
  s public.event_services;
  v_in boolean;
  v_cents int;
  v_id text;
  v_licence text;
  v_sponsor text := (select c.services_sponsor from public.competitions c where c.id = p_comp);
begin
  if jsonb_typeof(coalesce(p -> 'items', '[]')) <> 'array' then
    raise exception 'items must be a list' using errcode = '22023';
  end if;
  -- Each item once, in the order chosen (as packages/events does).
  select array_agg(x order by n) into v_items
    from (select a.x, min(a.n) as n
            from jsonb_array_elements_text(coalesce(p -> 'items', '[]')) with ordinality a (x, n)
           group by a.x) s;
  if coalesce(cardinality(v_items), 0) > 100 then
    raise exception 'too many items' using errcode = '22023';
  end if;
  if v_participants not between 0 and 100000 or v_tickets not between 0 and 100000 then
    raise exception 'give 0 to 100000 participants and tickets' using errcode = '22023';
  end if;
  if p ->> 'package' is not null then
    select * into v_pkg from public.event_service_packages
     where id = p ->> 'package' and is_on;
    if v_pkg.id is null then raise exception 'no such package' using errcode = '22023'; end if;
  end if;
  foreach v_id in array coalesce(v_items, '{}') loop
    select * into s from public.event_services where id = v_id;
    if s.id is null then raise exception 'no such item: %', v_id using errcode = '22023'; end if;
    v_licence := public.licence_item(p_comp, v_id);
    if not s.is_on or (s.module is not null and not public.event_module_on(p_comp, s.module))
       or v_licence = 'none' then
      raise exception '% is not included for this event', v_id using errcode = '22023';
    end if;
    v_in := v_pkg.id is not null and exists (select 1 from public.event_service_package_items i
                                              where i.package_id = v_pkg.id and i.service_id = v_id);
    v_cents := case when not v_priced or v_in or s.basis = 'free'
                         or v_licence = 'included' then 0
                    when s.basis = 'per_event' then s.price_cents
                    when s.basis = 'per_participant' then s.price_cents * v_participants
                    else s.price_cents * v_tickets end;
    v_sub := v_sub + v_cents;
    v_lines := v_lines || jsonb_build_object('id', v_id, 'basis', s.basis,
      'unit_cents', s.price_cents, 'cents', v_cents, 'included', v_in);
  end loop;
  v_sub := v_sub + case when v_priced then coalesce(v_pkg.price_cents, 0) else 0 end;
  v_bp := case when v_priced then public.event_services_discount(p_comp) else 0 end;
  v_disc := floor(v_sub::numeric * v_bp / 10000)::int;
  return jsonb_build_object('priced', v_priced, 'lines', v_lines, 'package', v_pkg.id,
    'package_cents', case when v_priced then coalesce(v_pkg.price_cents, 0) else 0 end,
    'participants', v_participants, 'tickets', v_tickets,
    'subtotal_cents', v_sub, 'discount_bp', v_bp, 'discount_cents', v_disc,
    'total_cents', v_sub - v_disc, 'sponsor', v_sponsor,
    'to_pay_cents', case when v_sponsor is not null then 0 else v_sub - v_disc end);
end
$$;

/** Each foundation's licence menu, for the back office (owners). */
create function public.foundation_event_menus_for_back_office()
returns table (organisation_id uuid, service_id text, basis text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees foundations'' licences' using errcode = '42501';
  end if;
  return query select i.organisation_id, i.service_id, i.basis
                 from public.foundation_licence_items i order by i.organisation_id, i.service_id;
end
$$;

/**
 * An owner records the menu the licence allows: p_items maps an item's id to 'included' or
 * 'per_event'; items left out can't be used. Replaces the whole menu; audited with the reason.
 */
create function public.set_foundation_event_menu(p_org uuid, p_items jsonb, p_reason text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets a foundation''s event menu' using errcode = '42501';
  end if;
  if not exists (select 1 from public.foundation_licences l where l.organisation_id = p_org) then
    raise exception 'record the signed licence first' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'say what in the licence allows this' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_items, '{}')) <> 'object' then
    raise exception 'items must map each item to included or per_event' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_each_text(coalesce(p_items, '{}')) e
              where e.value not in ('included', 'per_event')
                 or not exists (select 1 from public.event_services s where s.id = e.key)) then
    raise exception 'each item is a known item, included or per_event' using errcode = '22023';
  end if;
  select coalesce(jsonb_object_agg(i.service_id, i.basis), '{}') into v_before
    from public.foundation_licence_items i where i.organisation_id = p_org;
  delete from public.foundation_licence_items where organisation_id = p_org;
  insert into public.foundation_licence_items (organisation_id, service_id, basis)
    select p_org, e.key, e.value from jsonb_each_text(coalesce(p_items, '{}')) e;
  select coalesce(jsonb_object_agg(i.service_id, i.basis), '{}') into v_after
    from public.foundation_licence_items i where i.organisation_id = p_org;
  perform public.write_audit('foundation.event_menu', 'foundation:' || p_org, v_before, v_after,
    btrim(p_reason));
end
$$;

revoke all on function public.licence_item(uuid, text),
  public.foundation_event_menus_for_back_office(),
  public.set_foundation_event_menu(uuid, jsonb, text) from public;
grant execute on function public.foundation_event_menus_for_back_office(),
  public.set_foundation_event_menu(uuid, jsonb, text) to authenticated;
