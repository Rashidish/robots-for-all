-- EMAIL-ROUTE (owner, 2026-12-27; docs/deploy.md §11): replies and alerts come in on
-- robotsforall.co.za, a redirect-only domain with no mailboxes that the owner onboarded to
-- Cloudflare Email Routing, instead of a subdomain of robotsforall.org.za (Email Routing on the
-- main domain would risk moving its mail away from Domains.co.za). The Outbox's reply domain
-- (OB-5, migration 0490) may now be robotsforall.co.za or a subdomain of it; a subdomain of
-- robotsforall.org.za stays allowed, and the main domain itself, whose mail lives at the mailbox
-- host, still can't be chosen.
-- Private class (the Outbox, docs/split-classes.json).

alter table public.ob_settings drop constraint if exists ob_settings_reply_domain_check;
alter table public.ob_settings add constraint ob_settings_reply_domain_check check (
  reply_domain is null
  or reply_domain ~ '^([a-z0-9-]+\.)*robotsforall\.co\.za$'
  or reply_domain ~ '^[a-z0-9-]+(\.[a-z0-9-]+)*\.robotsforall\.org\.za$'
);
