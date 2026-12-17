-- Modules MOD-g4f (docs/specs/modules.md §5.8): the public certificate check page (/verify/) is a
-- sub-switch of the certificates module in the module register's mirror (migration 0187), with its
-- site switch cert_check (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the
-- same). Off, the page says checking is not available; certificates and badges are unchanged.

insert into public.module_subs (id, module, feature) values
  ('certificates.check_page', 'certificates', 'cert_check');
