-- Funders register FR-31a and newsletter NL-49 (3) (docs/specs/funders-register.md FR-31a,
-- newsletter.md NL-i2b; private): the standard STEM Brief invitation, drafted into the Outbox
-- (outbox.md) for a person to check and send, never sent by the platform on its own.
--   * Only while `newsletter_invite` (and `newsletter_subscriptions`) are on: the legal switch stays
--     off until the lawyer has checked the wording (lawyer review §3.20, question 4).
--   * One per card: when a kept card has a contact with an email (its public business address),
--     the Outbox drafts the invitation once, for the first such contact by role. The *Invite to
--     newsletter* button on a contact drafts it too (it no longer queues an automatic email), and
--     *Draft the invitations* drafts one for every kept card that has never had one.
--   * The fields in brackets fill from the card: the organisation's name, its focus (its fit tags),
--     the latest STEM Brief's open address (/stem-brief/<yyyy-mm>/), the subscribe link (the
--     existing double opt-in confirm link) and the sender's name. A person can edit it before
--     sending; no reach or impact numbers about us.
--   * Never twice unless they subscribe: a contact invited (Send pressed) or with an invitation
--     waiting is never drafted again, and nor is a card with one. Discarding the draft takes its
--     pending subscription away, so the card can be invited by hand later; it is never redrafted
--     on its own.
--   * A reply that says "no thanks" (filed against the invitation, OB-5) marks the organisation
--     do not contact (FR-30), which also unsubscribes it.
--   * The automatic invitation email (newsletter_invite_due, NL-18 as first built) is retired:
--     the Outbox is the one way an invitation goes.

insert into public.ob_kinds (kind, label, marketing, sort)
values ('stem_brief_invite', 'STEM Brief invitation', true, 5);

alter table public.fr_contacts
  add column invite_item uuid references public.ob_items (id) on delete set null;
-- The card's invitation was drafted on its own once: never again on its own (FR-31a).
alter table public.fr_organisations add column invite_drafted_at timestamptz;

/** The open address of the latest published STEM Brief, else the newsletter page. */
create function public.fr_invite_latest_link() returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select 'https://robotsforall.org.za/stem-brief/' || i.month || '/'
            || case when i.special > 0 then '?issue=' || i.special else '' end
       from public.newsletter_issues i
      where i.status = 'published'
        and coalesce(btrim(coalesce(i.partners -> 'en', '{}'::jsonb) ->> 'title'), '') <> ''
      order by i.month desc, i.special desc limit 1),
    'https://robotsforall.org.za/newsletter/')
$$;
revoke all on function public.fr_invite_latest_link() from public, anon, authenticated;

/** The card's focus for "supports [focus] in South Africa": its fit tags, else STEM education. */
create function public.fr_invite_focus(p_org uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  with t as (
    select lower(f.label) l, f.sort, row_number() over (order by f.sort) n,
           count(*) over () c
      from public.fr_organisations o, public.fr_fit_tags f
     where o.id = p_org and f.id = any (o.fit_tags))
  select coalesce(
    (select case when max(c) = 1 then string_agg(l, '')
                 else string_agg(l, ', ' order by sort) filter (where n < c)
                      || ' and ' || max(l) filter (where n = c) end
       from t
     having count(*) > 0),
    'STEM education')
$$;
revoke all on function public.fr_invite_focus(uuid) from public, anon, authenticated;

/** The standard invitation's subject (FR-31a). */
create function public.fr_invite_subject() returns text
language sql immutable
set search_path = ''
as $$ select 'Evidence to help your CSI reach further in STEM education' $$;

/** The standard invitation's body with the card's fields filled (FR-31a). */
create function public.fr_invite_body(p_org_name text, p_focus text, p_latest text,
  p_subscribe text, p_sender text) returns text
language sql immutable
set search_path = ''
as $$
  select concat_ws(E'\n\n',
    'Dear ' || p_org_name || ' team,',
    'Every rand of CSI invested in STEM education should reach as many learners as possible, '
      || 'and do so where the evidence says it works.',
    'STEM Brief is a free monthly briefing from Robots For All that helps with exactly that. '
      || 'Each issue brings together, in a few minutes'' reading:',
    concat_ws(E'\n',
      '- research and data on STEM, coding, robotics and AI education in South Africa, with what '
        || 'other countries are learning;',
      '- policy and curriculum changes that affect schools;',
      '- funding calls, awards and conferences across the sector;',
      '- events across the country, not only ours;',
      '- ideas that work: programmes locally and abroad worth copying, with what each one costs.'),
    'Every item names its source, so you can check it and use it in your own planning.',
    'You can read the latest issue here, with no sign-up needed: ' || p_latest,
    'If you''d like it each month, subscribe here: ' || p_subscribe,
    'We''re writing because ' || p_org_name || ' supports ' || p_focus || ' in South Africa. '
      || 'This is the only email we''ll send unless you subscribe. If you''d rather not hear from '
      || 'us at all, reply "no thanks" or write to privacy@robotsforall.org.za and we''ll remove '
      || 'your details.',
    concat_ws(E'\n', 'Kind regards,', p_sender, 'Robots For All', 'robotsforall.org.za',
      'Engineers start with cardboard.'))
$$;

/**
 * Drafts the invitation to one contact (internal): checks the switches, the card, the contact and
 * the address; makes the pending subscription whose confirm link is the subscribe link (the plain
 * confirmation and the old automatic invitation never go for it) and adds the Outbox draft.
 * Returns the Outbox item, or raises with the reason.
 */
create function public.fr_invite_draft(p_contact uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.fr_contacts;
  o public.fr_organisations;
  v_token text := public.random_token();
  v_sender text;
  v_item uuid;
begin
  if not public.legal_switch_on('newsletter_invite')
     or not public.legal_switch_on('newsletter_subscriptions') then
    raise exception 'the newsletter invite is switched off' using errcode = '42501';
  end if;
  select * into c from public.fr_contacts where id = p_contact for update;
  if c.id is null then raise exception 'no such contact' using errcode = 'P0002'; end if;
  select * into o from public.fr_organisations where id = c.organisation_id for update;
  if c.email is null then
    raise exception 'this contact has no email address' using errcode = '22023';
  end if;
  if c.invite_state is not null then
    raise exception 'this contact was invited already' using errcode = '22023';
  end if;
  if c.invite_item is not null then
    raise exception 'an invitation to this contact is waiting in the Outbox' using errcode = '22023';
  end if;
  if exists (select 1 from public.fr_contacts k where k.organisation_id = o.id
               and (k.invite_state is not null or k.invite_item is not null)) then
    raise exception 'this organisation was invited already' using errcode = '22023';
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
  insert into public.newsletter_subscribers (email, sections, language, wording_version,
    confirm_token, confirm_mailed_at, organisation_id, invited_contact)
  values (lower(btrim(c.email)), array['partners']::public.newsletter_section[], 'en', '0.1',
    v_token, now(), o.id, c.id);
  v_sender := coalesce((select case when k.from_name = 'Robots For All'
                                    then 'The Robots For All team' else k.from_name end
                          from public.ob_kinds k where k.kind = 'stem_brief_invite'),
                       'The Robots For All team');
  v_item := public.ob_item_add('stem_brief_invite', c.email, c.role, public.fr_invite_subject(),
    public.fr_invite_body(o.name, public.fr_invite_focus(o.id), public.fr_invite_latest_link(),
      'https://robotsforall.org.za/newsletter/#confirm=' || v_token, v_sender),
    'organisation', o.id, o.name, 'platform', null, o.id, '[]'::jsonb);
  -- invite_mailed_at keeps the retired automatic invitation from ever sending it.
  update public.fr_contacts set invite_item = v_item, invite_mailed_at = now() where id = c.id;
  return v_item;
end
$$;
revoke all on function public.fr_invite_draft(uuid) from public, anon, authenticated;

/**
 * The card's invitation on its own, once (internal): the first contact with an email by role,
 * while the switches are on and the card has never had one. Quiet when it can't be drafted.
 */
create function public.fr_invite_auto(p_org uuid) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_contact uuid;
  v_item uuid;
begin
  if not public.legal_switch_on('newsletter_invite')
     or not public.legal_switch_on('newsletter_subscriptions') then
    return null;
  end if;
  if not exists (select 1 from public.fr_organisations o where o.id = p_org and o.card = 'kept'
                   and o.invite_drafted_at is null and not o.do_not_contact
                   and not o.newsletter_out) then
    return null;
  end if;
  select k.id into v_contact from public.fr_contacts k
   where k.organisation_id = p_org and k.email is not null
   order by k.role, k.id limit 1;
  if v_contact is null then return null; end if;
  begin
    v_item := public.fr_invite_draft(v_contact);
  exception when others then
    -- Editing the register never waits on the invitation.
    raise warning 'STEM Brief invitation not drafted: %', sqlerrm;
    v_item := null;
  end;
  update public.fr_organisations set invite_drafted_at = now() where id = p_org;
  return v_item;
end
$$;
revoke all on function public.fr_invite_auto(uuid) from public, anon, authenticated;

create function public.fr_invite_auto_contact() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.email is not null then perform public.fr_invite_auto(new.organisation_id); end if;
  return new;
end
$$;
create trigger fr_contacts_invite_auto after insert or update of email on public.fr_contacts
  for each row execute function public.fr_invite_auto_contact();

create function public.fr_invite_auto_card() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.card = 'kept' and old.card is distinct from 'kept' then
    perform public.fr_invite_auto(new.id);
  end if;
  return new;
end
$$;
create trigger fr_organisations_invite_auto after update of card on public.fr_organisations
  for each row execute function public.fr_invite_auto_card();
revoke all on function public.fr_invite_auto_contact(), public.fr_invite_auto_card()
  from public, anon, authenticated;

/** FR-29 and FR-31a: the *Invite to newsletter* button drafts the invitation into the Outbox. */
create or replace function public.fr_invite_newsletter(p_contact uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_item uuid;
begin
  perform public.fr_require();
  v_item := public.fr_invite_draft(p_contact);
  update public.fr_organisations o set invite_drafted_at = coalesce(o.invite_drafted_at, now())
   where o.id = (select k.organisation_id from public.fr_contacts k where k.id = p_contact);
  perform public.write_audit('funders.newsletter_invite', 'fr_contact:' || p_contact, null,
    jsonb_build_object('outbox_item', v_item), null);
end
$$;

/**
 * *Draft the invitations* (FR-31a), for when the switch is first turned on: one draft for each kept
 * card that has never had one, at most 100 a press. Returns how many were drafted.
 */
create function public.fr_invite_draft_all() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_n int := 0;
begin
  perform public.fr_require();
  if not public.legal_switch_on('newsletter_invite')
     or not public.legal_switch_on('newsletter_subscriptions') then
    raise exception 'the newsletter invite is switched off' using errcode = '42501';
  end if;
  for v_org in
    select o.id from public.fr_organisations o
     where o.card = 'kept' and o.invite_drafted_at is null and not o.do_not_contact
       and not o.newsletter_out
       and exists (select 1 from public.fr_contacts k where k.organisation_id = o.id
                     and k.email is not null)
     order by o.name, o.id limit 100
  loop
    if public.fr_invite_auto(v_org) is not null then v_n := v_n + 1; end if;
  end loop;
  perform public.write_audit('funders.newsletter_invite_all', 'fr_register', null,
    jsonb_build_object('drafted', v_n), null);
  return v_n;
end
$$;
revoke all on function public.fr_invite_draft_all() from public, anon;
grant execute on function public.fr_invite_draft_all() to authenticated;

/**
 * Send pressed (queued): the contact is invited, and the card shows it as a sent email. Discarded:
 * the pending subscription goes, so the contact can be invited by hand later.
 */
create function public.fr_invite_item_status() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.fr_contacts;
begin
  if new.kind <> 'stem_brief_invite' or new.status = old.status then return new; end if;
  select * into c from public.fr_contacts k where k.invite_item = new.id;
  if c.id is null then return new; end if;
  if new.status = 'queued' then
    update public.fr_contacts set invite_state = 'invited', invited_at = now() where id = c.id;
    insert into public.fr_activities (organisation_id, kind, happened_on, note, created_by)
    values (c.organisation_id, 'email_sent', current_date, 'STEM Brief invitation (Outbox)',
      new.sent_by);
  elsif new.status = 'discarded' then
    delete from public.newsletter_subscribers n
     where n.invited_contact = c.id and n.status = 'pending';
    update public.fr_contacts set invite_item = null, invite_mailed_at = null where id = c.id;
  end if;
  return new;
end
$$;
create trigger ob_items_invite_status after update of status on public.ob_items
  for each row execute function public.fr_invite_item_status();
revoke all on function public.fr_invite_item_status() from public, anon, authenticated;

/** Is this reply a "no thanks"? Its first line that isn't a quote, case and punctuation aside. */
create function public.fr_invite_no_thanks(p_body text) returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce((
    select lower(regexp_replace(l, '[^[:alpha:] ]', '', 'g')) ~ '^\s*(no\s+thanks?|no\s+thank\s+you)\M'
      from regexp_split_to_table(coalesce(p_body, ''), E'\r?\n') with ordinality x(l, n)
     where btrim(l) <> '' and btrim(l) !~ '^>'
     order by n limit 1), false)
$$;

/** A "no thanks" filed against an invitation marks the organisation do not contact (FR-30). */
create function public.fr_invite_reply() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if new.item_id is null or (tg_op = 'UPDATE' and old.item_id is not distinct from new.item_id) then
    return new;
  end if;
  select i.organisation_id into v_org from public.ob_items i
   where i.id = new.item_id and i.kind = 'stem_brief_invite';
  if v_org is null or not public.fr_invite_no_thanks(new.body) then return new; end if;
  update public.fr_organisations
     set do_not_contact = true, send_newsletter = false, updated_at = now()
   where id = v_org and not do_not_contact;
  if found then
    perform public.fr_unsubscribe_org(v_org);
    update public.fr_contacts set invite_state = 'declined'
     where organisation_id = v_org and invite_state = 'invited';
    perform public.write_audit('funders.do_not_contact', 'fr_organisation:' || v_org, null,
      jsonb_build_object('on', true, 'from', 'no_thanks_reply'), null);
  end if;
  return new;
end
$$;
create trigger ob_messages_invite_reply after insert or update of item_id on public.ob_messages
  for each row execute function public.fr_invite_reply();
revoke all on function public.fr_invite_reply() from public, anon, authenticated;

/** Retired (FR-31a): invitations go only through the Outbox, sent by a person. */
create or replace function public.newsletter_invite_due()
returns table (id uuid, email text, language text, token text, unsubscribe_token text,
               organisation text)
language sql security definer
set search_path = ''
as $$
  select null::uuid, null::text, null::text, null::text, null::text, null::text where false
$$;

/**
 * FR-30, with FR-31a: as before, plus a contact's invitation waiting in the Outbox ('drafted', with
 * its item) and whether the card was invited at all (then no contact gets the button).
 */
create or replace function public.fr_newsletter(p_org uuid) returns jsonb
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
    'invited_any', exists (select 1 from public.fr_contacts c where c.organisation_id = o.id
                             and (c.invite_state is not null or c.invite_item is not null)),
    'contacts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id,
        'invite', case when exists (select 1 from public.newsletter_subscribers n
                         where n.invited_contact = c.id and n.status = 'active') then 'subscribed'
                       when c.invite_state is null and c.invite_item is not null then 'drafted'
                       else c.invite_state end,
        'invite_item', c.invite_item) order by c.role)
      from public.fr_contacts c where c.organisation_id = o.id), '[]'::jsonb));
end
$$;
