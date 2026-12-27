-- Landing page LP-10 (docs/specs/landing-redesign.md): the home page's featured makers strip, "shown
-- by school and team", is a sub-switch of the community projects module in the module register's
-- mirror (migration 0187), with its site switch home_featured_makers, off (packages/modules/src/
-- limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * It starts off and stays off until the owner records the lawyer's answer on lawyer review
--     §3.22 (naming a school and a team behind a featured project).
--   * Read for the platform only: the home page is static, so off means the strip isn't built.
--   * The monthly featured shelf and the Featured Maker badge (PL-c4) are not this switch's and
--     carry on; nothing names a child.

insert into public.module_subs (id, module, feature) values
  ('community_projects.home_featured', 'community_projects', 'home_featured_makers');
