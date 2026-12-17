-- The CAPS reference page (caps-reference CR-4) behind its own site switch, caps_page, a sub-switch
-- of the lessons module mirroring packages/modules/src/limits.ts (owner, 2026-12-17: /caps/ blocked
-- until further notice). Off, the page is not built and its links are hidden. Nothing here stores
-- anything about a person.

insert into public.module_subs (id, module, feature) values
  ('lessons.caps_page', 'lessons', 'caps_page');
