-- Partners and funders register FR-b3a (docs/specs/funders-register.md FR-16, FR-16a): a foundation
-- or outside organiser that signs up may tick, unticked by default, to be added to Robots For
-- All's partners register. Signing up works without it. Only the organisation's admin ticks or
-- unticks it, at sign-up or later in the organisation's settings. What is kept here is the choice
-- (when, by whom, which wording); the register copies organisation details only, never the person
-- who signed up (migration 0382, private). Unticking deletes the register entry.
-- Behind a new partner_register_signups legal switch, off: while it is off nothing can be ticked,
-- and unticking always works. Public class (the sign-up form is the site's).

insert into public.legal_switches (key, about, review_ref) values
  ('partner_register_signups',
   'The optional tick on the sign-up form for a foundation or outside organiser: its name, kind, sector, province and what it does with us are added to the partners register.',
   'Partners mailing list and register (§3.11, funders register FR-16a)');

/** One row per organisation that chose to be in the partners register. */
create table public.partner_register_consents (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  wording text not null check (wording ~ '^[0-9]+\.[0-9]+$'),
  consented_at timestamptz not null default now(),
  consented_by uuid references auth.users (id) on delete set null
);
alter table public.partner_register_consents enable row level security;
revoke all on public.partner_register_consents from public, anon, authenticated;

/** Whether the caller is an admin of an organisation that may join (a foundation or organiser). */
create function public.partner_register_admin(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organisation_staff s
    join public.organisations o on o.id = s.organisation_id
    where s.organisation_id = p_org and s.user_id = auth.uid() and s.role = 'admin'
      and o.kind in ('foundation', 'organiser'));
$$;
revoke all on function public.partner_register_admin(uuid) from public, anon, authenticated;

/**
 * FR-16a: tick (p_on) or untick. Ticking needs the legal switch on and the wording version shown;
 * unticking always works and deletes the register entry.
 */
create function public.set_partner_register(p_org uuid, p_on boolean, p_wording text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not public.partner_register_admin(p_org) then
    raise exception 'only the organisation''s admin chooses this' using errcode = '42501';
  end if;
  if coalesce(p_on, false) then
    if not public.legal_switch_on('partner_register_signups') then
      raise exception 'the partners register is not open yet' using errcode = '42501';
    end if;
    if coalesce(p_wording, '') !~ '^[0-9]+\.[0-9]+$' then
      raise exception 'say which wording was shown' using errcode = '22023';
    end if;
    insert into public.partner_register_consents (organisation_id, wording, consented_by)
      values (p_org, p_wording, auth.uid())
      on conflict (organisation_id) do nothing;
  else
    delete from public.partner_register_consents c where c.organisation_id = p_org;
  end if;
end
$$;
revoke all on function public.set_partner_register(uuid, boolean, text) from public, anon;
grant execute on function public.set_partner_register(uuid, boolean, text) to authenticated;

/** For the settings: whether the register is open, and whether this organisation is in it. */
create function public.partner_register_state(p_org uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.partner_register_admin(p_org) then
    raise exception 'only the organisation''s admin sees this' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'open', public.legal_switch_on('partner_register_signups'),
    'on', exists (select 1 from public.partner_register_consents c where c.organisation_id = p_org));
end
$$;
revoke all on function public.partner_register_state(uuid) from public, anon;
grant execute on function public.partner_register_state(uuid) to authenticated;
