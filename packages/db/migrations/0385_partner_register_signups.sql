-- Funders register FR-b3 (docs/specs/funders-register.md FR-16, FR-16a): platform sign-ups. A
-- foundation or an outside organiser that signs up may tick, optionally and unticked by default,
-- "Add [organisation] to Robots For All's partners register"; a second optional tick, shown only
-- while the partners mailing list switch is on, also sends it the STEM Brief. Signing up works
-- without either. Only the organisation's own admin ticks or unticks them, at sign-up or later in
-- its settings; unticking removes the entry. Behind the `partner_register_signups` legal switch
-- (off until the lawyer checks the wording, lawyer review §3.11), checked here. Only organisation
-- details are used: the person who signed up is never copied as a named contact. The register's
-- own migration turns each tick into its entry.

insert into public.legal_switches (key, about, review_ref) values
  ('partner_register_signups',
   'Partners register from sign-ups: a foundation or outside organiser that signs up may tick to be added to the partners and funders register (organisation details only, no named contact), and, while the mailing list switch is on, to get the STEM Brief (funders register FR-16a).',
   'Partners and funders register, platform sign-ups (lawyer review §3.11)');

create table public.organisation_partner_register (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  mailing boolean not null default false,
  wording_version text not null check (wording_version ~ '^[0-9]{1,3}\.[0-9]{1,3}$'),
  agreed_at timestamptz not null default now()
);
alter table public.organisation_partner_register enable row level security;
revoke all on public.organisation_partner_register from public, anon, authenticated;

/**
 * Tick or untick the partners register for an organisation (its admin only; foundations and
 * outside organisers). Ticking needs the switch; unticking always works and removes the entry.
 * The mailing tick counts only while the partners mailing list switch is on.
 */
create function public.set_partner_register(p_org uuid, p_on boolean, p_mailing boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_kind text;
begin
  if coalesce(public.my_org_role(p_org), '') <> 'admin' then
    raise exception 'only the organisation''s admin can change this' using errcode = '42501';
  end if;
  select kind::text into v_kind from public.organisations where id = p_org;
  if v_kind not in ('foundation', 'organiser') then
    raise exception 'the partners register is for foundations and event organisers'
      using errcode = '22023';
  end if;
  if not coalesce(p_on, false) then
    delete from public.organisation_partner_register where organisation_id = p_org;
    if found then
      perform public.write_audit('organisation.partner_register_off', 'organisation:' || p_org,
        null, null, null);
    end if;
    return;
  end if;
  if not public.legal_switch_on('partner_register_signups') then
    raise exception 'the partners register is not open yet' using errcode = '42501';
  end if;
  insert into public.organisation_partner_register (organisation_id, mailing, wording_version)
  values (p_org, coalesce(p_mailing, false)
          and public.legal_switch_on('partners_mailing_register'), '0.1')
  on conflict (organisation_id) do update set mailing = excluded.mailing, agreed_at = now();
  perform public.write_audit('organisation.partner_register_on', 'organisation:' || p_org, null,
    jsonb_build_object('mailing', coalesce(p_mailing, false)
      and public.legal_switch_on('partners_mailing_register')), null);
end
$$;

/** The ticks for an organisation and whether each can be shown: { open, mailing_open, on, mailing }. */
create function public.partner_register_mine(p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare r public.organisation_partner_register;
begin
  if public.my_org_role(p_org) is null then return null; end if;
  select * into r from public.organisation_partner_register where organisation_id = p_org;
  return jsonb_build_object(
    'open', public.legal_switch_on('partner_register_signups'),
    'mailing_open', public.legal_switch_on('partners_mailing_register'),
    'on', r.organisation_id is not null,
    'mailing', coalesce(r.mailing, false));
end
$$;

revoke all on function public.set_partner_register(uuid, boolean, boolean),
  public.partner_register_mine(uuid) from public, anon;
grant execute on function public.set_partner_register(uuid, boolean, boolean),
  public.partner_register_mine(uuid) to authenticated;
