-- Foundation page "Talk to us" (foundation page v1.0 §3, owner-approved 2026-12-19): a foundation
-- or NGO leaves its details so the owner can reply. Anyone may send one, signed in or not, but
-- only while the partner_enquiries legal switch is on (the notice and consent wording wait for
-- the lawyer). An enquiry holds an organisation's contact person, never a learner. Owners read
-- and close enquiries in the back office; nothing is sent anywhere else until the owner chooses
-- where enquiries go. Limits keep a flood out: 3 a day for the same contact, 30 an hour in all.

insert into public.legal_switches (key, about, review_ref) values
  ('partner_enquiries',
   'The Talk to us form on the foundation page: an organisation''s contact person, email or phone, province, number of centres and a message, kept for the owner to reply.',
   'Foundation page enquiries (foundation page §3)');

create table public.partner_enquiries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  organisation text not null check (char_length(organisation) between 2 and 120),
  contact_name text not null check (char_length(contact_name) between 2 and 80),
  contact text not null check (char_length(contact) between 5 and 120),
  province text not null check (province in ('EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC')),
  centres integer not null check (centres between 1 and 10000),
  message text not null default '' check (char_length(message) <= 2000),
  consent_version text not null check (consent_version ~ '^[0-9]+\.[0-9]+$'),
  handled_at timestamptz,
  handled_by uuid references auth.users (id) on delete set null
);
create index partner_enquiries_open on public.partner_enquiries (created_at desc);
alter table public.partner_enquiries enable row level security;
revoke all on public.partner_enquiries from public, anon, authenticated;
-- No policies: read and written through the functions below only.

/** Sends an enquiry from the foundation page. Raises when the switch is off or a limit is hit. */
create function public.submit_partner_enquiry(
  p_organisation text, p_contact_name text, p_contact text, p_province text, p_centres integer,
  p_message text, p_consent_version text
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_contact text := lower(btrim(coalesce(p_contact, '')));
begin
  if not public.legal_switch_on('partner_enquiries') then
    raise exception 'enquiries are not open' using errcode = '42501';
  end if;
  if (select count(*) from public.partner_enquiries e
      where e.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many enquiries just now: try again later' using errcode = '54000';
  end if;
  if (select count(*) from public.partner_enquiries e
      where lower(e.contact) = v_contact and e.created_at > now() - interval '1 day') >= 3 then
    raise exception 'too many enquiries from this contact today' using errcode = '54000';
  end if;
  insert into public.partner_enquiries
    (organisation, contact_name, contact, province, centres, message, consent_version)
  values (btrim(p_organisation), btrim(p_contact_name), btrim(p_contact), p_province, p_centres,
    btrim(coalesce(p_message, '')), p_consent_version);
end
$$;
revoke all on function public.submit_partner_enquiry(text, text, text, text, integer, text, text)
  from public;
grant execute on function public.submit_partner_enquiry(text, text, text, text, integer, text, text)
  to anon, authenticated;

/** The enquiries for owners, newest first (open ones, then the last 90 days of closed ones). */
create function public.partner_enquiries_view()
returns setof public.partner_enquiries
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner reads enquiries' using errcode = '42501';
  end if;
  return query select * from public.partner_enquiries e
    where e.handled_at is null or e.handled_at > now() - interval '90 days'
    order by (e.handled_at is null) desc, e.created_at desc;
end
$$;
revoke all on function public.partner_enquiries_view() from public, anon;
grant execute on function public.partner_enquiries_view() to authenticated;

/** An owner marks an enquiry answered (or open again). */
create function public.set_partner_enquiry_handled(p_id uuid, p_handled boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner closes enquiries' using errcode = '42501';
  end if;
  update public.partner_enquiries e
    set handled_at = case when p_handled then now() end,
        handled_by = case when p_handled then auth.uid() end
    where e.id = p_id;
  if not found then
    raise exception 'no such enquiry' using errcode = 'P0002';
  end if;
  perform public.write_audit(
    case when p_handled then 'enquiries.handled' else 'enquiries.reopened' end,
    'partner_enquiry:' || p_id, null, null, null);
end
$$;
revoke all on function public.set_partner_enquiry_handled(uuid, boolean) from public, anon;
grant execute on function public.set_partner_enquiry_handled(uuid, boolean) to authenticated;

-- Where enquiries go (owner, 2026-12-20: "Put a configuration place holders"): the address new
-- enquiries will be emailed to and whether to email them. Both start empty and off; until the
-- owner fills them in, enquiries stay in the back office only. Sending through the parent
-- messaging service is a later item (FP-2) that reads these settings.
create table public.partner_enquiry_settings (
  id int primary key default 1 check (id = 1),
  email text check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 120),
  email_on boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  check (not email_on or email is not null)
);
insert into public.partner_enquiry_settings (id) values (1);
alter table public.partner_enquiry_settings enable row level security;
revoke all on public.partner_enquiry_settings from public, anon, authenticated;

/** The enquiry settings for owners. */
create function public.partner_enquiry_settings_view()
returns table (email text, email_on boolean, updated_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner reads enquiry settings' using errcode = '42501';
  end if;
  return query select s.email, s.email_on, s.updated_at
    from public.partner_enquiry_settings s where s.id = 1;
end
$$;
revoke all on function public.partner_enquiry_settings_view() from public, anon;
grant execute on function public.partner_enquiry_settings_view() to authenticated;

/** An owner sets where enquiries go. Emailing needs an address; a blank address clears it. */
create function public.set_partner_enquiry_settings(p_email text, p_email_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_before jsonb;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets enquiry settings' using errcode = '42501';
  end if;
  if p_email_on and v_email is null then
    raise exception 'add the address before switching emails on' using errcode = '22023';
  end if;
  select jsonb_build_object('email', s.email, 'email_on', s.email_on) into v_before
    from public.partner_enquiry_settings s where s.id = 1;
  update public.partner_enquiry_settings
    set email = v_email, email_on = coalesce(p_email_on, false),
        updated_at = now(), updated_by = auth.uid()
    where id = 1;
  perform public.write_audit('enquiries.settings', 'partner_enquiry_settings', v_before,
    jsonb_build_object('email', v_email, 'email_on', coalesce(p_email_on, false)), null);
end
$$;
revoke all on function public.set_partner_enquiry_settings(text, boolean) from public, anon;
grant execute on function public.set_partner_enquiry_settings(text, boolean) to authenticated;
