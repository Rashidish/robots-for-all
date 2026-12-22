-- Access tiers AP-a1 (docs/specs/access-and-profile.md AP-1 to AP-5): the accounts module's
-- sub-switch access_tiers in the module register's mirror (migration 0187), with its site switch
-- (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same). On, a signed-out
-- phone may try the first 5 lessons, Machines and Electronics topics, then sees Register free to
-- keep going. It starts off: accounts are not open yet. Nothing is stored about anyone; the
-- server's part (AP-5) comes with AP-a3.

insert into public.module_subs (id, module, feature) values
  ('accounts.access_tiers', 'accounts', 'access_tiers');
insert into public.module_sub_values (sub, level, is_on, reason)
values ('accounts.access_tiers', 'platform', false,
        'Starts off until the owner opens accounts (access and profile AP-a1).');
