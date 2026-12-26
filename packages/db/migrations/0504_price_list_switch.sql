-- Modules MOD-g4aq (docs/specs/modules.md §5.8): the price list (robot-parts-next §2.2: the parts
-- catalogue's dated rand ranges and totals) was a module with no site switch (migration 0178), so
-- switching it off reached no page. It now has its site switch price_list as its platform switch,
-- as Where to buy and class kits do (migration 0425); it starts on, so nothing changes today.
--   * Off, lesson, recipe and class kit pages, the Try it print and the lab's wiring sheet list
--     the parts and their stand-ins with no price or total. The lesson's own cost estimate and the
--     For You cost filter stay, and the kit store's own prices are the kit store's.
-- The pages are static, built from content, so nothing is stored or refused on the server.

update public.modules set feature = 'price_list' where id = 'price_list';
