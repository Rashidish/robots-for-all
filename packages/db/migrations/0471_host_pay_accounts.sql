-- Event builder EV-PAY-b (docs/specs/event-builder.md EV-72, EV-77; owner 2026-12-21): a host
-- links its own payment account itself, from its organisation's page.
--
-- * An admin of a verified event organiser or foundation links its own PayFast or Paystack account
--   (one per organisation) through the shop service, the only holder of providers' keys. The shop
--   service checks the keys' shape, encrypts them (AES-GCM, bound to the organisation and the
--   provider) and stores only the encrypted copy here; nobody else can read it, not even through
--   the back office. The account's public reference (a merchant id or public key) is kept in
--   organiser_pay_accounts as before.
-- * The host's admins see which provider is linked, the reference's last characters and when, and
--   remove the account at any time (its keys go with it). A host without one sells free tickets
--   only (ticket_charge_block, migration 0284).
-- * The provider must be on, and not off for the organisation's kind (migration 0470).

create table public.host_pay_keys (
  organisation_id uuid primary key
    references public.organiser_pay_accounts (organisation_id) on delete cascade,
  ciphertext text not null check (char_length(ciphertext) between 16 and 4000),
  iv text not null check (iv ~ '^[A-Za-z0-9+/]{16}$'),
  key_version smallint not null default 1 check (key_version between 1 and 100),
  saved_at timestamptz not null default now()
);
alter table public.host_pay_keys enable row level security;
revoke all on public.host_pay_keys from public, anon, authenticated;

/** Keys never outlive the account they were given for: a changed provider or reference drops them. */
create function public.organiser_pay_accounts_drop_keys() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.provider is distinct from old.provider or new.account_ref is distinct from old.account_ref then
    delete from public.host_pay_keys where organisation_id = new.organisation_id;
  end if;
  return new;
end
$$;
create trigger organiser_pay_accounts_drop_keys after update on public.organiser_pay_accounts
  for each row execute function public.organiser_pay_accounts_drop_keys();

/** Whether a provider may be linked by an organisation (on, and not off for its kind). */
create function public.payment_provider_on_for_org(p_provider text, p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select p.is_on and not (o.kind::text = any (p.kinds_off))
                     from public.payment_providers p, public.organisations o
                    where p.id = p_provider and o.id = p_org), false)
$$;

/** The organisation may hold its own payment account: a verified event organiser or foundation. */
create function public.host_may_link(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.organisations o
                  where o.id = p_org and o.kind::text in ('organiser', 'foundation')
                    and o.verified_at is not null)
$$;

/**
 * The shop service links an organisation's own account (EV-72, EV-77) for p_user, an admin of it.
 * Only the shop service calls this: it has checked the keys and encrypted them.
 */
create function public.shop_link_host_account(p_user uuid, p_org uuid, p_provider text,
  p_account text, p_ciphertext text, p_iv text, p_key_version int) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.organisation_staff s
                  where s.organisation_id = p_org and s.user_id = p_user and s.role = 'admin') then
    raise exception 'only the organisation''s admin links its payment account'
      using errcode = '42501';
  end if;
  if not public.host_may_link(p_org) then
    raise exception 'only verified event organisers and foundations take money for events'
      using errcode = '22023';
  end if;
  if not public.payment_provider_on_for_org(p_provider, p_org) then
    raise exception 'that provider is not open to you' using errcode = '22023';
  end if;
  if p_account is null or char_length(btrim(p_account)) not between 4 and 200 then
    raise exception 'the account''s reference' using errcode = '22023';
  end if;
  insert into public.organiser_pay_accounts (organisation_id, provider, account_ref, linked_by)
  values (p_org, p_provider, btrim(p_account), p_user)
  on conflict (organisation_id) do update set provider = excluded.provider,
    account_ref = excluded.account_ref, can_split = false, linked_at = now(),
    linked_by = excluded.linked_by;
  if p_ciphertext is null then
    delete from public.host_pay_keys where organisation_id = p_org;
  else
    insert into public.host_pay_keys (organisation_id, ciphertext, iv, key_version)
    values (p_org, p_ciphertext, p_iv, p_key_version)
    on conflict (organisation_id) do update set ciphertext = excluded.ciphertext,
      iv = excluded.iv, key_version = excluded.key_version, saved_at = now();
  end if;
  -- Never the keys, nor the reference itself.
  insert into public.audit_log (user_id, action, target, after)
  values (p_user, 'tickets.host_account', 'organisation:' || p_org,
    jsonb_build_object('provider', p_provider, 'linked', true, 'keys', p_ciphertext is not null));
end
$$;

/** The encrypted keys of a host's account, for the shop service only (checkout, refunds). */
create function public.shop_host_keys(p_org uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('provider', a.provider, 'account', a.account_ref,
           'ciphertext', k.ciphertext, 'iv', k.iv, 'key_version', k.key_version)
    from public.organiser_pay_accounts a
    join public.host_pay_keys k on k.organisation_id = a.organisation_id
   where a.organisation_id = p_org
$$;

/**
 * The organisation's own payment account, for its admins: which provider, the reference's last
 * four characters, when it was linked and whether keys are held; and the providers it may link.
 * Never the keys.
 */
create function public.my_pay_account(p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin sees this' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'may_link', public.host_may_link(p_org),
    'account', (select jsonb_build_object('provider', a.provider, 'name', p.name,
                  'hint', right(a.account_ref, 4), 'linked_at', a.linked_at,
                  'keys', exists (select 1 from public.host_pay_keys k
                                   where k.organisation_id = a.organisation_id),
                  'on', public.payment_provider_on_for_org(a.provider, p_org))
                  from public.organiser_pay_accounts a
                  join public.payment_providers p on p.id = a.provider
                 where a.organisation_id = p_org),
    'providers', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name)
                  order by p.id)
                  from public.payment_providers p
                 where p.id <> 'test' and public.payment_provider_on_for_org(p.id, p_org)), '[]'));
end
$$;

/** The organisation's admin removes its payment account and its keys (EV-77): at any time. */
create function public.unlink_my_pay_account(p_org uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_provider text;
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin removes its payment account'
      using errcode = '42501';
  end if;
  delete from public.organiser_pay_accounts where organisation_id = p_org
  returning provider into v_provider;
  if v_provider is not null then
    perform public.write_audit('tickets.host_account', 'organisation:' || p_org, null,
      jsonb_build_object('provider', v_provider, 'linked', false), null);
  end if;
end
$$;

revoke all on function public.organiser_pay_accounts_drop_keys(),
  public.payment_provider_on_for_org(text, uuid),
  public.host_may_link(uuid),
  public.shop_link_host_account(uuid, uuid, text, text, text, text, int),
  public.shop_host_keys(uuid), public.my_pay_account(uuid), public.unlink_my_pay_account(uuid)
  from public, anon, authenticated;
grant execute on function public.my_pay_account(uuid), public.unlink_my_pay_account(uuid)
  to authenticated;
grant execute on function public.shop_link_host_account(uuid, uuid, text, text, text, text, int),
  public.shop_host_keys(uuid)
  to service_role;
