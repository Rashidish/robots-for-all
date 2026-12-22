-- Funders register FR-d (FR-28 to FR-30) and newsletter NL-17 to NL-19: the STEM Brief's mailing
-- list drawn from the register, the one-time invitation, and both-way sync.
--   * Send newsletter (FR-28): a person ticks it on a kept organisation; while the legal switch
--     `partners_mailing_register` is on (off until the lawyer signs off, lawyer review §3.11), the
--     STEM Brief goes to its role-based business addresses: never to an organisation marked do not
--     contact or that opted out, never to an address on the suppression list or already
--     subscribed, with an unsubscribe in every message, honoured at once.
--   * Invite to newsletter (FR-29, NL-18): one invitation per contact, behind `newsletter_invite`
--     (off for later use): a pending subscription linked to the organisation, confirmed by the
--     existing double opt-in; No thanks declines it; a second invite is refused.
--   * Status and sync (FR-30, NL-19): on the list, subscribed, invited (no answer), declined or do
--     not contact; unsubscribing marks the organisation; do not contact unsubscribes it and blocks
--     every send and invite; subscribing counts towards the likelihood score (FR-10).

insert into public.legal_switches (key, about, review_ref) values
  ('partners_mailing_register',
   'Partners and funders: the STEM Brief is emailed to role-based business addresses of organisations in the funders register that a person marked Send newsletter, before they opted in (newsletter NL-17). Direct marketing under POPIA s69.',
   'Partners and funders register, mailing list (lawyer review §3.11)'),
  ('newsletter_invite',
   'Partners and funders: one invitation to subscribe to the STEM Brief, sent to a register contact (newsletter NL-18), confirmed by the double opt-in.',
   'Partners and funders register, the one-time invite (lawyer review §3.11)');

alter table public.fr_organisations
  add column send_newsletter boolean not null default false,
  add column do_not_contact boolean not null default false,
  add column newsletter_out boolean not null default false,
  add constraint fr_send_newsletter_ok check (not send_newsletter or not do_not_contact);

alter table public.fr_contacts
  add column invite_state text check (invite_state in ('invited', 'declined')),
  add column invited_at timestamptz,
  add column invite_mailed_at timestamptz;

alter table public.newsletter_subscribers
  add column organisation_id uuid references public.fr_organisations (id) on delete set null,
  add column invited_contact uuid references public.fr_contacts (id) on delete set null;

/** FR-28: tick or untick Send newsletter on a kept organisation. */
create function public.fr_set_send_newsletter(p_org uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare o public.fr_organisations;
begin
  perform public.fr_require();
  select * into o from public.fr_organisations where id = p_org for update;
  if o.id is null then raise exception 'no such organisation' using errcode = 'P0002'; end if;
  if coalesce(p_on, false) and o.card <> 'kept' then
    raise exception 'keep the organisation first' using errcode = '22023';
  end if;
  if coalesce(p_on, false) and (o.do_not_contact or o.newsletter_out) then
    raise exception 'this organisation is marked do not contact or unsubscribed'
      using errcode = '22023';
  end if;
  update public.fr_organisations set send_newsletter = coalesce(p_on, false), updated_at = now(),
         updated_by = auth.uid() where id = p_org;
  perform public.write_audit('funders.send_newsletter', 'fr_organisation:' || p_org, null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;

/** Unsubscribes the organisation's linked subscriptions and keeps their hashes (NL-19). */
create function public.fr_unsubscribe_org(p_org uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  with gone as (
    delete from public.newsletter_subscribers n where n.organisation_id = p_org
    returning coalesce(n.email, n.phone) a)
  insert into public.newsletter_suppressed (email_hash, reason)
  select public.newsletter_hash(g.a), 'unsubscribed' from gone g where g.a is not null
  on conflict (email_hash) do update set reason = 'unsubscribed', at = now();
end
$$;
revoke all on function public.fr_unsubscribe_org(uuid) from public, anon, authenticated;

/** FR-30: do not contact blocks every send and invite, and unsubscribes the organisation. */
create function public.fr_set_do_not_contact(p_org uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  update public.fr_organisations
     set do_not_contact = coalesce(p_on, false),
         send_newsletter = case when coalesce(p_on, false) then false else send_newsletter end,
         updated_at = now(), updated_by = auth.uid()
   where id = p_org;
  if not found then raise exception 'no such organisation' using errcode = 'P0002'; end if;
  if coalesce(p_on, false) then perform public.fr_unsubscribe_org(p_org); end if;
  perform public.write_audit('funders.do_not_contact', 'fr_organisation:' || p_org, null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;

/**
 * FR-29, NL-18: one invitation to a contact's business address. Only while `newsletter_invite`
 * (and `newsletter_subscriptions`) are on; never twice, never to do not contact, an unsubscribed
 * organisation, a suppressed or already subscribed address. Makes a pending subscription (partners
 * section) linked to the organisation; the notify service sends the invitation with the confirm
 * link, and the subscription starts only when the person confirms.
 */
create function public.fr_invite_newsletter(p_contact uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.fr_contacts;
  o public.fr_organisations;
begin
  perform public.fr_require();
  if not public.legal_switch_on('newsletter_invite')
     or not public.legal_switch_on('newsletter_subscriptions') then
    raise exception 'the newsletter invite is switched off' using errcode = '42501';
  end if;
  select * into c from public.fr_contacts where id = p_contact for update;
  if c.id is null then raise exception 'no such contact' using errcode = 'P0002'; end if;
  select * into o from public.fr_organisations where id = c.organisation_id;
  if c.email is null then raise exception 'this contact has no email address' using errcode = '22023'; end if;
  if c.invite_state is not null then
    raise exception 'this contact was invited already' using errcode = '22023';
  end if;
  if o.card <> 'kept' or o.do_not_contact or o.newsletter_out then
    raise exception 'this organisation can''t be invited' using errcode = '22023';
  end if;
  if exists (select 1 from public.newsletter_suppressed s
              where s.email_hash = public.newsletter_hash(lower(btrim(c.email))))
     or exists (select 1 from public.newsletter_subscribers n
                 where n.email = lower(btrim(c.email)) and n.channel = 'email') then
    raise exception 'this address unsubscribed or is subscribed already' using errcode = '22023';
  end if;
  -- confirm_mailed_at is set so the plain confirmation never goes; the invitation carries the
  -- same confirm link instead (newsletter_invite_due).
  insert into public.newsletter_subscribers (email, sections, language, wording_version,
    confirm_token, confirm_mailed_at, organisation_id, invited_contact)
  values (lower(btrim(c.email)), array['partners']::public.newsletter_section[], 'en', '0.1',
    public.random_token(), now(), o.id, c.id);
  update public.fr_contacts set invite_state = 'invited', invited_at = now() where id = c.id;
  perform public.write_audit('funders.newsletter_invite', 'fr_contact:' || c.id, null,
    jsonb_build_object('organisation', o.id), null);
end
$$;

/** Invitations to send (NL-18), marked with newsletter_invite_mailed once sent. */
create function public.newsletter_invite_due()
returns table (id uuid, email text, language text, token text, unsubscribe_token text,
               organisation text)
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.legal_switch_on('newsletter_invite')
     or not public.legal_switch_on('newsletter_subscriptions') then return; end if;
  return query
    select k.id, n.email, n.language, n.confirm_token, n.unsubscribe_token, o.name
      from public.newsletter_subscribers n
      join public.fr_contacts k on k.id = n.invited_contact
      join public.fr_organisations o on o.id = n.organisation_id
     where n.status = 'pending' and k.invite_mailed_at is null and not o.do_not_contact
     order by n.created_at
     limit 25;
end
$$;

/** One invitation sent (notify service only). */
create function public.newsletter_invite_mailed(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.fr_contacts set invite_mailed_at = now() where id = p_id
$$;

/**
 * NL-19: an unsubscribe (from an issue, an invitation's No thanks or a register email) reaches
 * the register through the suppression list: an invited contact is marked declined and its
 * organisation unsubscribed, so it is never sent to or invited again.
 */
create function public.fr_newsletter_left() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.reason <> 'unsubscribed' then return new; end if;
  update public.fr_contacts set invite_state = 'declined'
   where invite_state = 'invited' and email is not null
     and public.newsletter_hash(lower(btrim(email))) = new.email_hash;
  update public.fr_organisations o set newsletter_out = true, send_newsletter = false,
         updated_at = now()
   where exists (select 1 from public.fr_contacts k where k.organisation_id = o.id
                   and k.email is not null
                   and public.newsletter_hash(lower(btrim(k.email))) = new.email_hash);
  return new;
end
$$;
create trigger fr_newsletter_left after insert or update on public.newsletter_suppressed
  for each row execute function public.fr_newsletter_left();
revoke all on function public.fr_newsletter_left() from public, anon, authenticated;

/** On confirming, an invited contact's subscription is linked (and shows as subscribed). */
create function public.newsletter_link_confirmed() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'active' and old.status = 'pending' and new.organisation_id is not null then
    update public.fr_organisations set newsletter_out = false where id = new.organisation_id;
  end if;
  return new;
end
$$;
create trigger newsletter_link_confirmed after update of status on public.newsletter_subscribers
  for each row execute function public.newsletter_link_confirmed();
revoke all on function public.newsletter_link_confirmed() from public, anon, authenticated;

/**
 * FR-30: an organisation's newsletter state and its contacts' invitations:
 * { state, send_newsletter, do_not_contact, unsubscribed, register_on, invite_on, contacts }.
 */
create function public.fr_newsletter(p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  o public.fr_organisations;
  v_sub boolean;
begin
  perform public.fr_require();
  select * into o from public.fr_organisations where id = p_org;
  if o.id is null then raise exception 'no such organisation' using errcode = 'P0002'; end if;
  v_sub := exists (select 1 from public.newsletter_subscribers n
                    where n.organisation_id = o.id and n.status = 'active');
  return jsonb_build_object(
    'state', case
      when o.do_not_contact then 'do_not_contact'
      when v_sub then 'subscribed'
      when o.newsletter_out then 'declined'
      when exists (select 1 from public.fr_contacts c
                    where c.organisation_id = o.id and c.invite_state = 'invited') then 'invited'
      when exists (select 1 from public.fr_contacts c
                    where c.organisation_id = o.id and c.invite_state = 'declined') then 'declined'
      when o.send_newsletter then 'on_the_list'
      else 'none' end,
    'send_newsletter', o.send_newsletter, 'do_not_contact', o.do_not_contact,
    'unsubscribed', o.newsletter_out,
    'register_on', public.legal_switch_on('partners_mailing_register'),
    'invite_on', public.legal_switch_on('newsletter_invite')
                 and public.legal_switch_on('newsletter_subscriptions'),
    'contacts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id,
        'invite', case when exists (select 1 from public.newsletter_subscribers n
                         where n.invited_contact = c.id and n.status = 'active') then 'subscribed'
                       else c.invite_state end) order by c.role)
      from public.fr_contacts c where c.organisation_id = o.id), '[]'::jsonb));
end
$$;

/**
 * NL-17: STEM Brief emails due to register addresses, while `partners_mailing_register` is on and
 * within the email channel's monthly cap (one cap for every newsletter email). Each address is an
 * outside address (migration 0383) with its own unsubscribe token.
 */
create function public.newsletter_register_due(p_limit int default 50)
returns table (issue uuid, outside uuid, email text, unsubscribe_token text, month text,
               edition jsonb)
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.channel_settings;
  v_left int;
begin
  if not public.legal_switch_on('partners_mailing_register') then return; end if;
  select * into c from public.channel_settings where channel = 'email';
  if c.channel is null or not c.enabled then return; end if;
  select c.month_messages - m.sent - public.newsletter_month_sent()
    into v_left from public.channel_month() m where m.channel = 'email';
  v_left := least(coalesce(v_left, 0), greatest(coalesce(p_limit, 50), 0), 200);
  if v_left <= 0 then return; end if;
  -- The addresses on the list, never a suppressed or subscribed one.
  insert into public.newsletter_outside (email)
  select distinct lower(btrim(k.email))
    from public.fr_contacts k
    join public.fr_organisations o on o.id = k.organisation_id
   where o.card = 'kept' and o.send_newsletter and not o.do_not_contact and not o.newsletter_out
     and k.email is not null
     and not exists (select 1 from public.newsletter_suppressed s
                      where s.email_hash = public.newsletter_hash(lower(btrim(k.email))))
     and not exists (select 1 from public.newsletter_subscribers n
                      where n.email = lower(btrim(k.email)))
  on conflict on constraint newsletter_outside_email_key do nothing;
  return query
    select i.id, x.id, x.email, x.unsubscribe_token, i.month,
           coalesce(i.partners -> 'en', (select v from jsonb_each(i.partners) e(l, v) limit 1))
      from public.newsletter_issues i
      cross join public.newsletter_outside x
     where i.status = 'published' and i.published_at <= now()
       and i.published_at > now() - interval '7 days' and i.partners <> '{}'::jsonb
       and exists (select 1 from public.fr_contacts k
                     join public.fr_organisations o on o.id = k.organisation_id
                    where lower(btrim(k.email)) = x.email and o.card = 'kept'
                      and o.send_newsletter and not o.do_not_contact and not o.newsletter_out)
       and not exists (select 1 from public.newsletter_suppressed s
                        where s.email_hash = public.newsletter_hash(x.email))
       and not exists (select 1 from public.newsletter_subscribers n where n.email = x.email)
       and not exists (select 1 from public.newsletter_outside_sends r
                        where r.issue = i.id and r.outside = x.id)
     order by i.published_at, x.id
     limit v_left;
end
$$;

revoke all on function public.fr_set_send_newsletter(uuid, boolean),
  public.fr_set_do_not_contact(uuid, boolean), public.fr_invite_newsletter(uuid),
  public.fr_newsletter(uuid), public.newsletter_invite_due(), public.newsletter_invite_mailed(uuid),
  public.newsletter_register_due(int)
  from public, anon;
grant execute on function public.fr_set_send_newsletter(uuid, boolean),
  public.fr_set_do_not_contact(uuid, boolean), public.fr_invite_newsletter(uuid),
  public.fr_newsletter(uuid) to authenticated;
revoke all on function public.newsletter_invite_due(), public.newsletter_invite_mailed(uuid),
  public.newsletter_register_due(int) from authenticated;
grant execute on function public.newsletter_invite_due(), public.newsletter_invite_mailed(uuid),
  public.newsletter_register_due(int) to service_role;

create or replace function public.fr_score(p_id uuid)
returns table (fit smallint, size smallint, likelihood smallint, ready boolean)
language sql stable security definer
set search_path = ''
as $$
  with o as (select * from public.fr_organisations where id = p_id),
  have as (select s.have from public.fr_settings s where s.id = 1),
  parts as (
    select
      coalesce(o.fit_set, least(5, 1 + cardinality(o.fit_tags)))::smallint as fit,
      coalesce(o.size_set, public.fr_size((select max(coalesce(p.amount_max, p.amount_min))
        from public.fr_opportunities p
        where p.organisation_id = o.id and p.status not in ('closed', 'lost'))))::smallint as size,
      o.needs <@ (select have from have) as ready,
      o.likelihood_set, o.gives_to_similar, o.id
    from o
  )
  select p.fit, p.size,
    coalesce(p.likelihood_set, least(5, 1 + (case when p.ready then 2 else 0 end)
      + (case when exists (select 1 from public.fr_activities a where a.organisation_id = p.id)
          then 1 else 0 end)
      + (case when p.gives_to_similar then 1 else 0 end)
      -- NL-19 (migration 0383): subscribed to the newsletter counts as engagement.
      + (case when exists (select 1 from public.newsletter_subscribers n
          where n.organisation_id = p.id and n.status = 'active') then 1 else 0 end)))::smallint,
    p.ready
  from parts p
$$;
