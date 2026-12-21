-- FP-2 (foundation page §2): each new enquiry is emailed to the address in Where enquiries go,
-- through the parent messaging service, while Email each new enquiry is on. Only enquiries that
-- arrive after emailing was switched on are sent (switching on doesn't send the old ones), each
-- once; one not sent stays queued for the next run. The email holds the organisation, contact,
-- province, centres and message (never anything about a child: the form asks people not to write
-- about one) and a link to the back office.

alter table public.partner_enquiries add column mailed_at timestamptz;
alter table public.partner_enquiry_settings add column mail_from timestamptz;
-- If the owner already switched emailing on, new enquiries are sent from now.
update public.partner_enquiry_settings set mail_from = now() where email_on;

/** An owner sets where enquiries go; switching emails on starts from now. */
create or replace function public.set_partner_enquiry_settings(p_email text, p_email_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_on boolean := coalesce(p_email_on, false);
  v_before jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets enquiry settings' using errcode = '42501';
  end if;
  if v_on and v_email is null then
    raise exception 'add the address before switching emails on' using errcode = '22023';
  end if;
  select jsonb_build_object('email', s.email, 'email_on', s.email_on) into v_before
    from public.partner_enquiry_settings s where s.id = 1;
  update public.partner_enquiry_settings s
    set email = v_email, email_on = v_on,
        mail_from = case when v_on and not s.email_on then now()
                         when v_on then s.mail_from end,
        updated_at = now(), updated_by = auth.uid()
    where s.id = 1;
  perform public.write_audit('enquiries.settings', 'partner_enquiry_settings', v_before,
    jsonb_build_object('email', v_email, 'email_on', v_on), null);
end
$$;
revoke all on function public.set_partner_enquiry_settings(text, boolean) from public, anon;
grant execute on function public.set_partner_enquiry_settings(text, boolean) to authenticated;

/** The enquiries to email now (the notify service). Service role only. */
create function public.partner_enquiry_mail_due()
returns table (id uuid, email text, organisation text, contact_name text, contact text,
  province text, centres integer, message text, created_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select e.id, s.email, e.organisation, e.contact_name, e.contact, e.province, e.centres,
         e.message, e.created_at
    from public.partner_enquiries e
    cross join public.partner_enquiry_settings s
   where s.id = 1 and s.email_on and s.email is not null and s.mail_from is not null
     and e.created_at >= s.mail_from and e.mailed_at is null and e.handled_at is null
   order by e.created_at
   limit 30
$$;
revoke all on function public.partner_enquiry_mail_due() from public, anon, authenticated;
grant execute on function public.partner_enquiry_mail_due() to service_role;

/** The notify service reports an enquiry emailed. Service role only. */
create function public.partner_enquiry_mailed(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.partner_enquiries set mailed_at = coalesce(mailed_at, now()) where id = p_id
$$;
revoke all on function public.partner_enquiry_mailed(uuid) from public, anon, authenticated;
grant execute on function public.partner_enquiry_mailed(uuid) to service_role;
