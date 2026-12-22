-- Newsletter NL-e3 and NL-e4 (docs/specs/newsletter.md NL-15, NL-17, NL-41). Two parts.
--
-- Outside addresses (NL-17): addresses the newsletter writes to that are not subscribers (the
-- STEM Brief to the funders register's business addresses, filled by the register's own migration
-- while its legal switch is on). Each has its own unsubscribe token: newsletter_unsubscribe takes
-- it, removes the address and keeps only its hash on the suppression list, so the suppression list
-- always wins. Sends to them count in the one email cap.
--
-- The short WhatsApp version and single
-- alerts on WhatsApp. The issue message now carries up to three headlines from the adult edition
-- with the archive link (the template decides whether it shows them). Approved alerts go to
-- WhatsApp subscribers who ticked Alerts, as one approved template with one link; STOP (as built)
-- ends every newsletter message on that number at once. Never to partners and funders only
-- (NL-16). Within the WhatsApp channel's monthly cap, alerts and issues counted together; only
-- while the newsletter_subscriptions switch and the WhatsApp channel are on.

create table public.newsletter_outside (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                                    and char_length(email) <= 254),
  unsubscribe_token text not null unique default public.random_token(),
  created_at timestamptz not null default now()
);
alter table public.newsletter_outside enable row level security;
revoke all on public.newsletter_outside from public, anon, authenticated;

/** One email of an issue to an outside address: sent, or refused for good. Counts only. */
create table public.newsletter_outside_sends (
  issue uuid not null references public.newsletter_issues (id) on delete cascade,
  outside uuid not null,
  ok boolean not null,
  sent_at timestamptz not null default now(),
  primary key (issue, outside)
);
alter table public.newsletter_outside_sends enable row level security;
revoke all on public.newsletter_outside_sends from public, anon, authenticated;

/** Records one email to an outside address (notify service only). */
create function public.newsletter_outside_sent(p_issue uuid, p_outside uuid, p_ok boolean)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.newsletter_outside_sends (issue, outside, ok)
  values (p_issue, p_outside, coalesce(p_ok, false)) on conflict do nothing
$$;
revoke all on function public.newsletter_outside_sent(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.newsletter_outside_sent(uuid, uuid, boolean) to service_role;

/** As in 0136, and an outside address's token: it goes, and its hash is kept. */
create or replace function public.newsletter_unsubscribe(p_token text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_address text;
begin
  delete from public.newsletter_subscribers where unsubscribe_token = p_token
  returning coalesce(email, phone) into v_address;
  if v_address is null then
    delete from public.newsletter_outside where unsubscribe_token = p_token
    returning email into v_address;
  end if;
  if v_address is null then return false; end if;
  insert into public.newsletter_suppressed (email_hash, reason)
  values (public.newsletter_hash(v_address), 'unsubscribed')
  on conflict (email_hash) do update set reason = 'unsubscribed', at = now();
  return true;
end
$$;

/** Up to three headlines of an edition (headline blocks, else item titles), one line. */
create function public.newsletter_headlines(p_edition jsonb) returns text
language sql immutable
set search_path = ''
as $$
  select string_agg(h, ' · ' order by n) from (
    select left(regexp_replace(btrim(coalesce(b ->> 'text', it ->> 'title')), '\s+', ' ', 'g'), 60) h,
           row_number() over (order by o, io) n
      from jsonb_array_elements(coalesce(p_edition -> 'blocks', '[]')) with ordinality e(b, o)
      left join lateral jsonb_array_elements(
        case when b ->> 'type' = 'items' then b -> 'items' else '[]'::jsonb end)
        with ordinality i(it, io) on true
     where (b ->> 'type' = 'headline' and coalesce(btrim(b ->> 'text'), '') <> '')
        or (b ->> 'type' = 'items' and coalesce(btrim(it ->> 'title'), '') <> '')
  ) x where n <= 3
$$;

/** WhatsApp newsletter messages this month: issues and alerts. */
create or replace function public.newsletter_month_sent_whatsapp() returns int
language sql stable security definer
set search_path = ''
as $$
  select (select count(*)::int from public.newsletter_sends s
            join public.newsletter_subscribers n on n.id = s.subscriber
           where s.sent_at >= public.notify_month_start() and n.channel = 'whatsapp')
       + (select count(*)::int from public.newsletter_alert_sends s
            join public.newsletter_subscribers n on n.id = s.subscriber
           where s.sent_at >= public.notify_month_start() and n.channel = 'whatsapp')
$$;
revoke all on function public.newsletter_month_sent_whatsapp() from public, anon, authenticated;

/** As in 0334, alerts counted for email subscribers only, and emails to outside addresses. */
create or replace function public.newsletter_month_sent() returns int
language sql stable security definer
set search_path = ''
as $$
  select (select count(*)::int from public.newsletter_sends s
            join public.newsletter_subscribers n on n.id = s.subscriber
           where s.sent_at >= public.notify_month_start() and n.channel = 'email')
       + (select count(*)::int from public.newsletter_alert_sends s
            join public.newsletter_subscribers n on n.id = s.subscriber
           where s.sent_at >= public.notify_month_start() and n.channel = 'email')
       + (select count(*)::int from public.newsletter_outside_sends
           where sent_at >= public.notify_month_start())
$$;
revoke all on function public.newsletter_month_sent() from public, anon, authenticated;

drop function public.newsletter_whatsapp_send_due(int);
/** As in 0382, with the headlines (NL-15). */
create function public.newsletter_whatsapp_send_due(p_limit int default 50)
returns table (issue uuid, subscriber uuid, phone text, language text, month text, title text,
               headlines text)
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.channel_settings;
  v_left int;
begin
  if not public.legal_switch_on('newsletter_subscriptions') then return; end if;
  select * into c from public.channel_settings where channel = 'whatsapp';
  if c.channel is null or not c.enabled then return; end if;
  select c.month_messages - m.sent - public.newsletter_month_sent_whatsapp() into v_left
    from public.channel_month() m where m.channel = 'whatsapp';
  v_left := least(coalesce(v_left, 0), greatest(coalesce(p_limit, 50), 0), 500);
  if v_left <= 0 then return; end if;
  return query
    select i.id, n.id, n.phone, n.language, i.month,
           coalesce(i.adult -> n.language, i.adult -> 'en') ->> 'title',
           coalesce(public.newsletter_headlines(coalesce(i.adult -> n.language, i.adult -> 'en')), '')
      from public.newsletter_issues i
      join public.newsletter_subscribers n
        on n.channel = 'whatsapp' and n.status = 'active' and n.monthly
           and n.confirmed_at <= i.published_at
           and not (n.sections <@ array['partners']::public.newsletter_section[])
     where i.status = 'published' and i.published_at <= now()
       and i.published_at > now() - interval '7 days'
       and not exists (select 1 from public.newsletter_sends s
                        where s.issue = i.id and s.subscriber = n.id)
     order by i.published_at, n.confirmed_at
     limit v_left;
end
$$;
revoke all on function public.newsletter_whatsapp_send_due(int) from public, anon, authenticated;
grant execute on function public.newsletter_whatsapp_send_due(int) to service_role;

/** Approved alerts due to WhatsApp subscribers who ticked Alerts (NL-15, NL-41). */
create function public.newsletter_alert_whatsapp_due(p_limit int default 50)
returns table (alert uuid, subscriber uuid, phone text, language text, title text, link text,
               deadline date)
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.channel_settings;
  v_left int;
begin
  if not public.legal_switch_on('newsletter_subscriptions') then return; end if;
  select * into c from public.channel_settings where channel = 'whatsapp';
  if c.channel is null or not c.enabled then return; end if;
  select c.month_messages - m.sent - public.newsletter_month_sent_whatsapp() into v_left
    from public.channel_month() m where m.channel = 'whatsapp';
  v_left := least(coalesce(v_left, 0), greatest(coalesce(p_limit, 50), 0), 500);
  if v_left <= 0 then return; end if;
  return query
    select a.id, n.id, n.phone, n.language, a.title, a.link, a.deadline
      from public.newsletter_alerts a
      join public.newsletter_subscribers n
        on n.channel = 'whatsapp' and n.status = 'active' and n.alerts
           and n.confirmed_at <= a.approved_at
           and not (n.sections <@ array['partners']::public.newsletter_section[])
     where a.status = 'approved'
       and a.deadline >= (now() at time zone 'Africa/Johannesburg')::date
       and not exists (select 1 from public.newsletter_alert_sends s
                        where s.alert = a.id and s.subscriber = n.id)
     order by a.approved_at, n.confirmed_at
     limit v_left;
end
$$;
revoke all on function public.newsletter_alert_whatsapp_due(int) from public, anon, authenticated;
grant execute on function public.newsletter_alert_whatsapp_due(int) to service_role;

/** As in 0334, for a WhatsApp number too: the third refusal removes it and keeps its hash. */
create or replace function public.newsletter_alert_sent(p_alert uuid, p_subscriber uuid, p_ok boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_address text;
begin
  insert into public.newsletter_alert_sends (alert, subscriber, ok)
  values (p_alert, p_subscriber, p_ok)
  on conflict do nothing;
  if p_ok then return; end if;
  update public.newsletter_subscribers set bounces = bounces + 1 where id = p_subscriber
  returning case when bounces >= 3 then coalesce(email, phone) end into v_address;
  if v_address is null then return; end if;
  delete from public.newsletter_subscribers where id = p_subscriber;
  insert into public.newsletter_suppressed (email_hash, reason)
  values (public.newsletter_hash(v_address), 'bounced')
  on conflict (email_hash) do update set reason = 'bounced', at = now();
end
$$;
