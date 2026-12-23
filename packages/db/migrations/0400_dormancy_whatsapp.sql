-- Access and profile AP-b4b1 (docs/specs/access-and-profile.md AP-6): an adult who registered with
-- only a phone number (AP-b4a) gets the dormancy warnings at 10 and 11 months by WhatsApp, as
-- others get them by email (M5 spec §7.5, migration 0016). Without this, such an account would be
-- deleted at 12 months with no warning at all.
--   * The parent messaging service (apps/notify), the only holder of the WhatsApp keys, asks
--     dormancy_whatsapp_due once a day and sends Meta's approved utility template; nothing is
--     sent until the owner sets that template. Each sent warning is counted with
--     dormancy_notice_sent, as the email ones are.
--   * Not tied to the whatsapp_code switch: an adult who registered while it was on must still
--     be warned after it is switched off.
--   * Supabase Auth keeps a missing email as null or an empty string, and the phone without "+":
--     both are read that way here, and dormancy_warnings_due (0016) now skips an empty email.
-- Public class.

/** Dormancy warnings due today for adults with no email but a phone number (service role only). */
create function public.dormancy_whatsapp_due(p_limit int default 50)
returns table (user_id uuid, months int, phone text)
language sql stable security definer
set search_path = ''
as $$
  select d.user_id, d.months, '+' || regexp_replace(u.phone, '[^0-9]', '', 'g')
    from public.dormancy_notices_due() d
    join public.adults a on a.user_id = d.user_id
    join auth.users u on u.id = d.user_id
   where a.deletion_due_at is null
     and coalesce(u.email::text, '') = ''
     and length(regexp_replace(coalesce(u.phone::text, ''), '[^0-9]', '', 'g')) between 8 and 15
   order by d.user_id
   limit greatest(1, least(coalesce(p_limit, 50), 200))
$$;
revoke all on function public.dormancy_whatsapp_due(int) from public, anon, authenticated;
grant execute on function public.dormancy_whatsapp_due(int) to service_role;

/** Dormancy warnings by email (0016), now skipping an empty email (a phone-only adult). */
create or replace function public.dormancy_warnings_due()
returns table (user_id uuid, months int, email text)
language sql stable security definer
set search_path = ''
as $$
  select d.user_id, d.months, u.email::text
    from public.dormancy_notices_due() d
    join public.adults a on a.user_id = d.user_id
    join auth.users u on u.id = d.user_id
   where a.deletion_due_at is null and coalesce(u.email::text, '') <> ''
$$;
