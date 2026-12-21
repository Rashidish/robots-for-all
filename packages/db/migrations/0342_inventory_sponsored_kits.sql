-- Inventory IN-b4 (docs/specs/inventory.md IN-7, IN-14): sponsored kits arrive loaded. When a
-- school confirms a sponsored delivery (confirm_kit_delivery, kit store KS-d3), the kits go into
-- its inventory: one shared kit item (named after the kit, source "sponsored", as many as were
-- delivered) with the kit's parts as its parts list, logged as an add by the admin who confirmed.
--   * Only while the school's inventory module is on; otherwise nothing is added (the school can
--     add the kits itself later).
--   * Once per request: the item keeps the request it came from, so a request is never added
--     twice. Removing the item later leaves the request alone.
--   * Board codes are not known on delivery: each board joins the inventory's Boards list the
--     first time it connects (IN-b1).
--   * Adult kit store orders have no organisation or delivery confirmation (KS-a), so they are
--     not added; the buyer adds them by hand.

alter table public.inventory_items
  add column kit_request uuid unique references public.kit_requests (id) on delete set null;

create function public.inventory_add_sponsored() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_kit public.kits;
  v_id uuid;
begin
  if new.status <> 'delivered' or old.status = 'delivered'
     or not public.module_on('inventory', new.organisation_id)
     or exists (select 1 from public.inventory_items where kit_request = new.id) then
    return new;
  end if;
  select * into v_kit from public.kits where id = new.kit_id;
  if v_kit.id is null then
    return new;
  end if;
  insert into public.inventory_items (organisation_id, class_id, kind, name, quantity, condition,
    source, kit_request, updated_by)
  values (new.organisation_id, null, 'kit', left(btrim(v_kit.name), 60), new.qty, 'good',
    'sponsored', new.id, auth.uid())
  returning id into v_id;
  insert into public.inventory_kit_parts (kit_id, part, expected, missing)
  select v_id, p.part, p.qty, 0
    from public.kit_parts p
   where p.kit_id = v_kit.id and p.part ~ '^[a-z0-9][a-z0-9-]{1,59}$'
   order by p.part
   limit 60;
  insert into public.inventory_log (organisation_id, item_id, action, who, before, after)
  values (new.organisation_id, v_id, 'add', auth.uid(), null,
          public.inventory_item_json(v_id) || jsonb_build_object('kit_request', new.id));
  return new;
end
$$;
revoke all on function public.inventory_add_sponsored() from public;

create trigger kit_requests_inventory
  after update of status on public.kit_requests
  for each row execute function public.inventory_add_sponsored();
