-- Newsletter by email (newsletter NL-a2a; NL-1 to NL-3). Adults only, behind the
-- `newsletter_subscriptions` legal switch (electronic direct marketing, POPIA s69; the lawyer
-- confirms the opt-in wording first). Double opt-in: subscribing makes a pending row and the
-- notify service emails a confirmation link; only the tap on that link starts the newsletter, with
-- the consent (date, wording version, channel) recorded. Every email carries a one-tap unsubscribe
-- link; unsubscribing deletes the row and keeps only a hash of the address on the suppression
-- list, so nobody re-adds it (only the person's own confirmed opt-in lifts it). No tracking.
-- WhatsApp subscriptions come in NL-a2b.

insert into public.legal_switches (key, about, review_ref) values
  ('newsletter_subscriptions',
   'Newsletter: adults subscribe to the monthly newsletter by email (double opt-in, sections, language, one-tap unsubscribe, suppression list). Electronic direct marketing under POPIA s69 (newsletter NL-1 to NL-3).',
   'Newsletter subscriptions (newsletter §6)');

create type public.newsletter_section as enum ('teachers', 'parents', 'schools', 'partners');

create table public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                             and char_length(email) <= 254),
  channel text not null default 'email' check (channel in ('email')),
  sections public.newsletter_section[] not null check (cardinality(sections) between 1 and 4),
  language text not null default 'en' check (language ~ '^[a-z]{2,3}$'),
  status text not null default 'pending' check (status in ('pending', 'active')),
  -- The wording the person agreed to, and when they confirmed (the consent record).
  wording_version text not null check (wording_version ~ '^[0-9]{1,3}\.[0-9]{1,3}$'),
  confirmed_at timestamptz,
  -- The confirmation link's secret, sent once by the notify service; gone once confirmed.
  confirm_token text unique,
  confirm_mailed_at timestamptz,
  unsubscribe_token text not null unique default public.random_token(),
  bounces smallint not null default 0,
  created_at timestamptz not null default now()
);
create unique index newsletter_subscribers_one on public.newsletter_subscribers (email, channel);
alter table public.newsletter_subscribers enable row level security;
-- No policies: functions only.

/** Addresses that unsubscribed or bounced: a hash only, never the address. */
create table public.newsletter_suppressed (
  email_hash text primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  reason text not null check (reason in ('unsubscribed', 'bounced')),
  at timestamptz not null default now()
);
alter table public.newsletter_suppressed enable row level security;

create function public.newsletter_hash(p_email text) returns text
language sql immutable
set search_path = ''
as $$ select encode(sha256(convert_to(lower(btrim(p_email)), 'UTF8')), 'hex') $$;

/** Sections from text, checked; null when any is unknown or there are none. */
create function public.newsletter_sections(p_sections text[]) returns public.newsletter_section[]
language plpgsql immutable
set search_path = ''
as $$
declare v public.newsletter_section[];
begin
  if p_sections is null or cardinality(p_sections) not between 1 and 4 then return null; end if;
  select array_agg(distinct s::public.newsletter_section) into v from unnest(p_sections) s;
  return v;
exception when invalid_text_representation then
  return null;
end
$$;

/**
 * Subscribes an email (anyone, signed in or not, who says they are 18 or older; never a learner's
 * session). Answers the same whatever happens, so nobody learns whether an address is listed. An
 * address already active gets its sections and language updated only by its owner, signed in.
 */
create function public.newsletter_subscribe(p_email text, p_sections text[], p_language text,
                                            p_adult boolean, p_wording text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_sections public.newsletter_section[] := public.newsletter_sections(p_sections);
begin
  if not public.legal_switch_on('newsletter_subscriptions') then
    raise exception 'the newsletter by email is not open yet' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'kind', '') = 'learner' then
    raise exception 'the newsletter by email is for adults' using errcode = '42501';
  end if;
  if p_adult is not true then
    raise exception 'the newsletter by email is for adults (18 or older)' using errcode = '22023';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'that email address doesn''t look right' using errcode = '22023';
  end if;
  if v_sections is null then
    raise exception 'choose at least one section' using errcode = '22023';
  end if;
  if coalesce(p_language, '') !~ '^[a-z]{2,3}$' or coalesce(p_wording, '') !~ '^[0-9]{1,3}\.[0-9]{1,3}$' then
    raise exception 'bad language or wording version' using errcode = '22023';
  end if;
  -- A pending request is replaced (a new link), at most once an hour; an active one is left alone.
  insert into public.newsletter_subscribers as n
      (email, sections, language, wording_version, confirm_token)
  values (v_email, v_sections, p_language, p_wording, public.random_token())
  on conflict (email, channel) do update
     set sections = excluded.sections, language = excluded.language,
         wording_version = excluded.wording_version, confirm_token = excluded.confirm_token,
         confirm_mailed_at = null, created_at = now()
   where n.status = 'pending' and n.created_at < now() - interval '1 hour';
end
$$;
revoke all on function public.newsletter_subscribe(text, text[], text, boolean, text) from public;
grant execute on function public.newsletter_subscribe(text, text[], text, boolean, text)
  to anon, authenticated;

/** The tap on the confirmation link: the consent is recorded and the newsletter starts. */
create function public.newsletter_confirm(p_token text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_email text;
begin
  if not public.legal_switch_on('newsletter_subscriptions') then return false; end if;
  update public.newsletter_subscribers
     set status = 'active', confirmed_at = now(), confirm_token = null
   where confirm_token = p_token and status = 'pending'
     and created_at > now() - interval '7 days'
  returning email into v_email;
  if v_email is null then return false; end if;
  delete from public.newsletter_suppressed where email_hash = public.newsletter_hash(v_email);
  return true;
end
$$;
revoke all on function public.newsletter_confirm(text) from public;
grant execute on function public.newsletter_confirm(text) to anon, authenticated;

/** One tap from any newsletter email: the row goes, the address's hash is suppressed. */
create function public.newsletter_unsubscribe(p_token text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_email text;
begin
  delete from public.newsletter_subscribers where unsubscribe_token = p_token
  returning email into v_email;
  if v_email is null then return false; end if;
  insert into public.newsletter_suppressed (email_hash, reason)
  values (public.newsletter_hash(v_email), 'unsubscribed')
  on conflict (email_hash) do update set reason = 'unsubscribed', at = now();
  return true;
end
$$;
revoke all on function public.newsletter_unsubscribe(text) from public;
grant execute on function public.newsletter_unsubscribe(text) to anon, authenticated;

/** A signed-in adult's own subscription (by their account's email), or nothing. */
create function public.my_newsletter()
returns table (status text, sections text[], language text, confirmed_at timestamptz,
  unsubscribe_token text)
language sql stable security definer
set search_path = ''
as $$
  select n.status, n.sections::text[], n.language, n.confirmed_at, n.unsubscribe_token
    from public.newsletter_subscribers n
   where n.email = (select lower(u.email) from auth.users u where u.id = auth.uid()) and n.channel = 'email'
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
$$;
revoke all on function public.my_newsletter() from public, anon;
grant execute on function public.my_newsletter() to authenticated;

/** A signed-in adult changes their own sections and language. */
create function public.newsletter_update_mine(p_sections text[], p_language text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_sections public.newsletter_section[] := public.newsletter_sections(p_sections);
begin
  if v_sections is null or coalesce(p_language, '') !~ '^[a-z]{2,3}$' then
    raise exception 'choose at least one section' using errcode = '22023';
  end if;
  update public.newsletter_subscribers
     set sections = v_sections, language = p_language
   where email = (select lower(u.email) from auth.users u where u.id = auth.uid()) and channel = 'email'
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner';
  if not found then
    raise exception 'you have no newsletter subscription' using errcode = 'P0002';
  end if;
end
$$;
revoke all on function public.newsletter_update_mine(text[], text) from public, anon;
grant execute on function public.newsletter_update_mine(text[], text) to authenticated;

/**
 * The confirmation emails to send (notify service only), while the switch is on. Pending requests
 * older than 7 days are deleted first.
 */
create function public.newsletter_confirm_due()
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
     where n.status = 'pending' and n.confirm_mailed_at is null and n.confirm_token is not null
     order by n.created_at
     limit 100;
end
$$;
revoke all on function public.newsletter_confirm_due() from public, anon, authenticated;
grant execute on function public.newsletter_confirm_due() to service_role;

/** The notify service reports a confirmation email sent. */
create function public.newsletter_confirm_mailed(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.newsletter_subscribers set confirm_mailed_at = now() where id = p_id
$$;
revoke all on function public.newsletter_confirm_mailed(uuid) from public, anon, authenticated;
grant execute on function public.newsletter_confirm_mailed(uuid) to service_role;

/** Subscriber counts for the back office (owners and communications): no addresses. */
create function public.newsletter_subscriber_counts()
returns table (status text, section text, language text, subscribers int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only owners and communications see subscriber counts' using errcode = '42501';
  end if;
  return query
    select n.status, s::text, n.language, count(*)::int
      from public.newsletter_subscribers n, unnest(n.sections) s
     group by 1, 2, 3
     order by 1, 2, 3;
end
$$;
revoke all on function public.newsletter_subscriber_counts() from public, anon;
grant execute on function public.newsletter_subscriber_counts() to authenticated;
