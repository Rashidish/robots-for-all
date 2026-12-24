-- Modules MOD-g4o (docs/specs/modules.md §5.8): Where to buy and class kits (robot-parts-next §2.3,
-- §2.6) were modules with no site switch (migration 0178), so switching them off reached no page.
-- Each now has its site switch as its platform switch, as Junior and live sessions do (migrations
-- 0277, 0237); both start on, so nothing changes today.
--   * where_to_buy off: lesson, recipe and class kit pages show no shop links; prices, totals and
--     stand-ins stay.
--   * class_kits off: /kit/ says so and the Make a class kit links go.
-- Both are static pages built from content, so nothing is stored or refused on the server.

update public.modules set feature = 'where_to_buy' where id = 'where_to_buy';
update public.modules set feature = 'class_kits' where id = 'class_kits';
