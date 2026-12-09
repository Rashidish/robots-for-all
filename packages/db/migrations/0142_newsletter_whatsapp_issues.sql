-- Newsletter NL-d3 (spec docs/specs/newsletter.md NL-2, NL-8): issues on WhatsApp. An approved
-- issue goes to active WhatsApp subscribers who confirmed by its publish time, as one marketing
-- template message: the issue's title and its link in the public archive (NL-d1), in the
-- subscriber's language where the template has it. Only while the newsletter_subscriptions legal
-- switch and the WhatsApp channel are on, within the WhatsApp channel's monthly cap (shared with
-- parent messages), never after 7 days. Sends are recorded like emails (sent or refused, counts
-- only). A number refused for good three times is removed; nothing about it is kept.

/** Newsletter emails sent this month: now email only (WhatsApp counts against its own cap). */
create or replace function public.newsletter_month_sent() returns int
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.newsletter_sends s
    join public.newsletter_subscribers n on n.id = s.subscriber
   where s.sent_at >= public.notify_month_start() and n.channel = 'email'
$$;

/** Newsletter WhatsApp messages sent this month (counted with parent WhatsApp messages). */
create function public.newsletter_month_sent_whatsapp() returns int
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.newsletter_sends s
    join public.newsletter_subscribers n on n.id = s.subscriber
   where s.sent_at >= public.notify_month_start() and n.channel = 'whatsapp'
$$;

/**
 * The next batch of newsletter WhatsApp messages (notify service only): at most p_limit, and no
 * more than the WhatsApp channel's monthly cap leaves. Nothing while the switch or the channel is
 * off. The issue's title in the subscriber's language, else English.
 */
create function public.newsletter_whatsapp_send_due(p_limit int default 50)
returns table (issue uuid, subscriber uuid, phone text, language text, month text, title text)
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
           coalesce(i.adult -> n.language, i.adult -> 'en') ->> 'title'
      from public.newsletter_issues i
      join public.newsletter_subscribers n
        on n.channel = 'whatsapp' and n.status = 'active' and n.confirmed_at <= i.published_at
     where i.status = 'published' and i.published_at <= now()
       and i.published_at > now() - interval '7 days'
       and not exists (select 1 from public.newsletter_sends s
                        where s.issue = i.id and s.subscriber = n.id)
     order by i.published_at, n.confirmed_at
     limit v_left;
end
$$;

/**
 * The result of one newsletter message (notify service only), email or WhatsApp. Sent, or refused
 * for good: counted, and at the third the subscriber is removed. An email address's hash is kept
 * on the suppression list; a WhatsApp number keeps nothing (it can subscribe again).
 */
create or replace function public.newsletter_sent(p_issue uuid, p_subscriber uuid, p_ok boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.newsletter_subscribers;
begin
  insert into public.newsletter_sends (issue, subscriber, ok)
  values (p_issue, p_subscriber, p_ok)
  on conflict do nothing;
  if p_ok then return; end if;
  update public.newsletter_subscribers set bounces = bounces + 1
   where id = p_subscriber
  returning * into v;
  if v.id is null or v.bounces < 3 then return; end if;
  delete from public.newsletter_subscribers where id = p_subscriber;
  if v.channel = 'email' then
    insert into public.newsletter_suppressed (email_hash, reason)
    values (public.newsletter_hash(v.email), 'bounced')
    on conflict (email_hash) do update set reason = 'bounced', at = now();
  end if;
end
$$;

revoke all on function public.newsletter_month_sent_whatsapp(),
  public.newsletter_whatsapp_send_due(int) from public, anon, authenticated;
grant execute on function public.newsletter_whatsapp_send_due(int) to service_role;
