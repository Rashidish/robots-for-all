-- Badge wall BW-c2 (spec docs/specs/badge-wall.md BW-7, BW-11): the badge wall's sub-switches in
-- the module register's mirror (migration 0187), and badge posters counted in paper use.
--   * Badge wall, Class wall and Posters are sub-switches of the certificates module, each with
--     its site switch (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * A printed poster (a child's or a class's) is an anonymous print of kind badge_poster, counted
--     like every print (migration 0098): its sheets go into paper_sheets.

alter type public.print_kind add value 'badge_poster';

insert into public.module_subs (id, module, feature) values
  ('certificates.badge_wall', 'certificates', 'badge_wall'),
  ('certificates.class_wall', 'certificates', 'class_wall'),
  ('certificates.posters', 'certificates', 'posters');
