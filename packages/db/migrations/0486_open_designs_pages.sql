-- Open designs OD-a2 (docs/specs/open-designs.md OD-4): the open_designs module's platform switch
-- on the site is the site feature switch open_designs (off), mirroring
-- packages/modules/src/modules.ts. On the server its platform switch stays module_switches
-- (off, migration 0485). Private class, like 0485. Nothing here stores anything about a person.

update public.modules set feature = 'open_designs' where id = 'open_designs';
