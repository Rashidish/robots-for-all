-- AP-a3b2 (ADR-0032): the site's new page /keep-going/ (Register free to keep going, answered by
-- the library check past the tries) is a site address, so a staff page can never take it (staff
-- kit SK-1). Keeps public.staff_reserved_slugs the same as RESERVED_SLUGS in packages/settings.
insert into public.staff_reserved_slugs (slug) values ('keep-going') on conflict do nothing;
