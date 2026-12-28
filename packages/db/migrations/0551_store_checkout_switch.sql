-- Modules MOD-g4br (docs/specs/modules.md §5.8, Kit store): checkout (kit store KS-2, KS-b1,
-- migration 0129) is a sub-switch of the kit store module in the module register's mirror
-- (migration 0187), site switch store_checkout, on (packages/modules/src/limits.ts SUB_SWITCHES;
-- a test keeps the two the same). Read for the platform: an order belongs to an adult, not to an
-- organisation. It sits on top of the kit_store legal switch, which stays as it is.
--
-- Off, no new order is made: not from the cart, not from a quote and not a sponsor's order
-- (sponsoring pays through checkout too). The site hides Check out and Order this quote, and
-- /store/checkout/ and /sponsor/kits/ say paying is paused. The store still shows kits and
-- prices, and adults can still ask for a quote. Nothing is deleted: orders already placed can
-- still be paid (by card, EFT or purchase order), handed off and delivered, and an order waiting
-- for payment can still be cancelled.

insert into public.module_subs (id, module, feature) values
  ('kit_store.checkout', 'kit_store', 'store_checkout');

/** Whether checkout is on for the platform (MOD-g4br). Internal. */
create function public.store_checkout_on() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_sub_on('kit_store.checkout')
$$;
revoke all on function public.store_checkout_on() from public, anon, authenticated;

/** Refuses every new order while checkout is off; orders already placed carry on. */
create function public.store_checkout_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.store_checkout_on() then
    raise exception 'ordering kits is paused for now; you can still ask for a quote'
      using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger orders_checkout_guard before insert on public.orders
  for each row execute function public.store_checkout_guard();
revoke all on function public.store_checkout_guard() from public, anon, authenticated;
