-- Inventory IN-b3 (docs/specs/inventory.md IN-6, IN-13): reorder. The page builds a kit store
-- basket from the items running low (while the kit store is open), or a shopping list with the
-- catalogue's rand ranges; both are worked out on the phone from the list it already has, so
-- nothing new is stored. This adds the sub-switch inventory.reorder (on), checked by the page
-- through inventory_reorder_on: while it is off, neither is offered.

insert into public.module_subs (id, module, feature) values
  ('inventory.reorder', 'inventory', 'inventory_reorder');

/** Reorder is on for this organisation (the inventory module on, the asker its staff). */
create function public.inventory_reorder_on(p_org uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.inventory_guard(p_org);
  return public.module_sub_on('inventory.reorder', p_org);
end
$$;

revoke all on function public.inventory_reorder_on(uuid) from public;
grant execute on function public.inventory_reorder_on(uuid) to authenticated;
