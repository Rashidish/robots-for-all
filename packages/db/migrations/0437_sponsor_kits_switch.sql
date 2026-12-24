-- Modules MOD-g4z (docs/specs/modules.md §5.8): sponsor a kit (kit store KS-6; migrations 0131 to
-- 0133) is a sub-switch of the kit store module in the module register's mirror (migration 0187),
-- site switch sponsor_kits, on (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two
-- the same). Read for the platform, a kind and the school the request is for.
--
-- Off, a school asks for no new sponsored kits, the public list of requests is empty and no
-- sponsor's order is made; the site hides the store's sponsor link and the school's request form,
-- and /sponsor/kits/ says so. Nothing is deleted: requests already made stay the school's (it can
-- still withdraw one), orders already placed are paid and delivered as before, and the school
-- still confirms a sponsored delivery (KS-d3).

insert into public.module_subs (id, module, feature) values
  ('kit_store.sponsor', 'kit_store', 'sponsor_kits');

/** Whether sponsoring a kit is on for a school (MOD-g4z). Internal. */
create function public.sponsor_kits_on(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_sub_on('kit_store.sponsor', p_org)
$$;
revoke all on function public.sponsor_kits_on(uuid) from public, anon, authenticated;

/** Refuses a new kit request while sponsoring a kit is off for the school. */
create function public.sponsor_kits_request_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.sponsor_kits_on(new.organisation_id) then
    raise exception 'asking sponsors for kits is switched off for now' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger kit_requests_sponsor_guard before insert on public.kit_requests
  for each row execute function public.sponsor_kits_request_guard();
revoke all on function public.sponsor_kits_request_guard() from public, anon, authenticated;

/**
 * Refuses a sponsor's order (create_sponsor_order links the order to the request) while sponsoring
 * a kit is off for the school. Orders already linked keep going.
 */
create function public.sponsor_kits_order_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.kit_request_id is not null and old.kit_request_id is null
     and not public.sponsor_kits_on((select r.organisation_id from public.kit_requests r
                                      where r.id = new.kit_request_id)) then
    raise exception 'sponsoring kits is switched off for now' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger orders_sponsor_guard before update of kit_request_id on public.orders
  for each row execute function public.sponsor_kits_order_guard();
revoke all on function public.sponsor_kits_order_guard() from public, anon, authenticated;

/** The open requests (migration 0132), without those of schools where sponsoring is off. */
create or replace function public.open_kit_requests()
returns table (id uuid, school text, province text, quintile integer, kit text, kit_name text,
               qty smallint, each_cents integer, reason text, created_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select r.id, o.name, o.province, o.quintile, k.id, k.name, r.qty,
         k.price_cents + round(k.price_cents * s.vat_percent / 100)::integer,
         r.reason, r.created_at
    from public.kit_requests r
    join public.organisations o on o.id = r.organisation_id
    join public.kits k on k.id = r.kit_id and k.status = 'available'
    cross join public.shop_settings s
   where r.status = 'open'
     and not public.kit_request_held(r.id)
     and public.legal_switch_on('kit_store')
     and public.sponsor_kits_on(r.organisation_id)
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
   order by r.created_at
   limit 200
$$;
