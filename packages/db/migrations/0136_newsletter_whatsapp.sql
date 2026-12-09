-- Newsletter on WhatsApp (newsletter NL-a2b; NL-1 to NL-3). The same table, switch and rules as
-- email (migration 0135): adults only, behind the `newsletter_subscriptions` legal switch. Double
-- opt-in: subscribing makes a pending row; the notify service sends one approved template with a
-- "Yes, subscribe" button, and only that button, pressed from the same number within 7 days,
-- starts the newsletter (the consent: date, wording version, channel). Replying STOP at any time
-- deletes the number and keeps only its hash on the suppression list. No tracking.

alter table public.newsletter_subscribers
  alter column email drop not null,
  add column phone text check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  drop constraint newsletter_subscribers_channel_check,
  add constraint newsletter_subscribers_channel_check check (channel in ('email', 'whatsapp')),
  add constraint newsletter_subscribers_address check (
    (channel = 'email' and email is not null and phone is null)
    or (channel = 'whatsapp' and phone is not null and email is null));
create unique index newsletter_subscribers_phone on public.newsletter_subscribers (phone)
  where channel = 'whatsapp';

/** A South African or international number as +<digits>, or null when it doesn't look right. */
create function public.newsletter_phone(p_phone text) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when v ~ '^0[1-9][0-9]{8}$' then '+27' || substr(v, 2)
    when v ~ '^\+[1-9][0-9]{7,14}$' then v
    when v ~ '^00[1-9][0-9]{7,14}$' then '+' || substr(v, 3)
    when v ~ '^27[1-9][0-9]{8}$' then '+' || v
  end
  from (select regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g') as v) s
$$;

/** Subscribe a WhatsApp number (pending until the "Yes, subscribe" button is pressed). */
create function public.newsletter_subscribe_whatsapp(p_phone text, p_sections text[],
                                                     p_language text, p_adult boolean,
                                                     p_wording text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_phone text := public.newsletter_phone(p_phone);
  v_sections public.newsletter_section[] := public.newsletter_sections(p_sections);
begin
  if not public.legal_switch_on('newsletter_subscriptions') then
    raise exception 'the newsletter on WhatsApp is not open yet' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'kind', '') = 'learner' then
    raise exception 'the newsletter on WhatsApp is for adults' using errcode = '42501';
  end if;
  if p_adult is not true then
    raise exception 'the newsletter on WhatsApp is for adults (18 or older)' using errcode = '22023';
  end if;
  if v_phone is null then
    raise exception 'that WhatsApp number doesn''t look right' using errcode = '22023';
  end if;
  if v_sections is null then
    raise exception 'choose at least one section' using errcode = '22023';
  end if;
  if coalesce(p_language, '') !~ '^[a-z]{2,3}$' or coalesce(p_wording, '') !~ '^[0-9]{1,3}\.[0-9]{1,3}$' then
    raise exception 'bad language or wording version' using errcode = '22023';
  end if;
  -- As for email: a pending request is replaced at most once an hour; an active one stays.
  insert into public.newsletter_subscribers as n
      (phone, channel, sections, language, wording_version, confirm_token)
  values (v_phone, 'whatsapp', v_sections, p_language, p_wording, public.random_token())
  on conflict (phone) where channel = 'whatsapp' do update
     set sections = excluded.sections, language = excluded.language,
         wording_version = excluded.wording_version, confirm_token = excluded.confirm_token,
         confirm_mailed_at = null, created_at = now()
   where n.status = 'pending' and n.created_at < now() - interval '1 hour';
end
$$;
revoke all on function public.newsletter_subscribe_whatsapp(text, text[], text, boolean, text) from public;
grant execute on function public.newsletter_subscribe_whatsapp(text, text[], text, boolean, text)
  to anon, authenticated;

-- The unsubscribe link (in every newsletter, either channel) suppresses an address or a number.
create or replace function public.newsletter_unsubscribe(p_token text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_address text;
begin
  delete from public.newsletter_subscribers where unsubscribe_token = p_token
  returning coalesce(email, phone) into v_address;
  if v_address is null then return false; end if;
  insert into public.newsletter_suppressed (email_hash, reason)
  values (public.newsletter_hash(v_address), 'unsubscribed')
  on conflict (email_hash) do update set reason = 'unsubscribed', at = now();
  return true;
end
$$;

-- The email queue gives email rows only.
create or replace function public.newsletter_confirm_due()
returns table (id uuid, email text, language text, token text)
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.newsletter_subscribers
   where status = 'pending' and created_at <= now() - interval '7 days';
  if not public.legal_switch_on('newsletter_subscriptions') then return; end if;
  return query
    select n.id, n.email, n.language, n.confirm_token
      from public.newsletter_subscribers n
     where n.channel = 'email' and n.status = 'pending' and n.confirm_mailed_at is null
       and n.confirm_token is not null
     order by n.created_at
     limit 100;
end
$$;

/** The WhatsApp confirmations to send (notify service only), while the switch is on. */
create function public.newsletter_whatsapp_due()
returns table (id uuid, phone text, language text, token text)
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.newsletter_subscribers
   where status = 'pending' and created_at <= now() - interval '7 days';
  if not public.legal_switch_on('newsletter_subscriptions') then return; end if;
  return query
    select n.id, n.phone, n.language, n.confirm_token
      from public.newsletter_subscribers n
     where n.channel = 'whatsapp' and n.status = 'pending' and n.confirm_mailed_at is null
       and n.confirm_token is not null
     order by n.created_at
     limit 100;
end
$$;
revoke all on function public.newsletter_whatsapp_due() from public, anon, authenticated;
grant execute on function public.newsletter_whatsapp_due() to service_role;

/**
 * The "Yes, subscribe" button (notify service only): it counts only from the number it was sent
 * to, within 7 days, while the switch is on. Returns the subscriber's language, or null.
 */
create function public.newsletter_confirm_whatsapp(p_token text, p_phone text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare v_language text;
begin
  if not public.legal_switch_on('newsletter_subscriptions') then return null; end if;
  update public.newsletter_subscribers
     set status = 'active', confirmed_at = now(), confirm_token = null
   where confirm_token = p_token and channel = 'whatsapp' and phone = p_phone
     and status = 'pending' and created_at > now() - interval '7 days'
  returning language into v_language;
  if v_language is null then return null; end if;
  delete from public.newsletter_suppressed where email_hash = public.newsletter_hash(p_phone);
  return v_language;
end
$$;
revoke all on function public.newsletter_confirm_whatsapp(text, text) from public, anon, authenticated;
grant execute on function public.newsletter_confirm_whatsapp(text, text) to service_role;

/** STOP from a number (notify service only): its row goes and only its hash is kept. */
create function public.newsletter_stop_whatsapp(p_phone text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.newsletter_subscribers where channel = 'whatsapp' and phone = p_phone;
  if not found then return false; end if;
  insert into public.newsletter_suppressed (email_hash, reason)
  values (public.newsletter_hash(p_phone), 'unsubscribed')
  on conflict (email_hash) do update set reason = 'unsubscribed', at = now();
  return true;
end
$$;
revoke all on function public.newsletter_stop_whatsapp(text) from public, anon, authenticated;
grant execute on function public.newsletter_stop_whatsapp(text) to service_role;

-- Counts by channel too (no addresses or numbers).
drop function public.newsletter_subscriber_counts();
create function public.newsletter_subscriber_counts()
returns table (channel text, status text, section text, language text, subscribers int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only owners and communications see subscriber counts' using errcode = '42501';
  end if;
  return query
    select n.channel, n.status, s::text, n.language, count(*)::int
      from public.newsletter_subscribers n, unnest(n.sections) s
     group by 1, 2, 3, 4
     order by 1, 2, 3, 4;
end
$$;
revoke all on function public.newsletter_subscriber_counts() from public, anon;
grant execute on function public.newsletter_subscriber_counts() to authenticated;
