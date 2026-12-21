-- The Build TB-k3 (docs/specs/the-build.md TB-22, hand-off §3b): single alerts by email. One
-- urgent item with a deadline (a closing entry date, a last day to register), written by the
-- owner or communications and approved by someone else, at most two approved in a calendar month.
-- Sent once to adults who ticked *Alerts* (migration 0333) and confirmed before it was approved,
-- within the email channel's monthly cap, and never after its deadline. Every alert carries
-- *Stop alerts* (alerts off, the monthly issue kept) and *Unsubscribe from everything*.
-- WhatsApp alerts wait for an approved Meta template. Behind the newsletter_subscriptions switch.

create table public.newsletter_alerts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 90),
  body text not null check (char_length(btrim(body)) between 10 and 300),
  -- Inside the site (/competitions/…) or https elsewhere; never a tracking parameter.
  link text check (link is null or (char_length(link) <= 300
    and (link ~ '^/[^/\\]' or link ~ '^https://[a-z0-9.-]+(/|$)')
    and link !~* '[?&](utm_|fbclid|gclid)')),
  deadline date not null,
  language text not null default 'en' check (language ~ '^[a-z]{2,3}$'),
  status text not null default 'draft' check (status in ('draft', 'approved')),
  writer uuid not null references auth.users (id) on delete restrict,
  approver uuid references auth.users (id) on delete restrict,
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'approved') = (approver is not null and approved_at is not null))
);
alter table public.newsletter_alerts enable row level security;
revoke all on public.newsletter_alerts from public, anon, authenticated;

create table public.newsletter_alert_sends (
  alert uuid not null references public.newsletter_alerts (id) on delete cascade,
  subscriber uuid not null references public.newsletter_subscribers (id) on delete cascade,
  sent_at timestamptz not null default now(),
  ok boolean not null,
  primary key (alert, subscriber)
);
alter table public.newsletter_alert_sends enable row level security;
revoke all on public.newsletter_alert_sends from public, anon, authenticated;

-- Alerts count towards the email channel's monthly cap with the monthly issue's emails
-- (WhatsApp issues keep their own count, newsletter_month_sent_whatsapp; alerts are email only).
create or replace function public.newsletter_month_sent() returns int
language sql stable security definer
set search_path = ''
as $$
  select (select count(*)::int from public.newsletter_sends s
            join public.newsletter_subscribers n on n.id = s.subscriber
           where s.sent_at >= public.notify_month_start() and n.channel = 'email')
       + (select count(*)::int from public.newsletter_alert_sends
           where sent_at >= public.notify_month_start())
$$;
revoke all on function public.newsletter_month_sent() from public, anon, authenticated;

/** The alerts, newest first, with how many were sent (owner or communications). */
create function public.newsletter_alert_list()
returns table (id uuid, title text, body text, link text, deadline date, language text,
               status text, mine boolean, approved_at timestamptz, sent int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query
    select a.id, a.title, a.body, a.link, a.deadline, a.language, a.status,
           a.writer = auth.uid(), a.approved_at,
           (select count(*)::int from public.newsletter_alert_sends s
             where s.alert = a.id and s.ok)
      from public.newsletter_alerts a
     order by a.created_at desc
     limit 50;
end
$$;
revoke all on function public.newsletter_alert_list() from public, anon;
grant execute on function public.newsletter_alert_list() to authenticated;

/** Writes or rewrites a draft alert (owner or communications); returns its id. */
create function public.newsletter_alert_save(p_id uuid, p_title text, p_body text, p_link text,
                                             p_deadline date, p_language text default 'en')
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications write alerts' using errcode = '42501';
  end if;
  if p_deadline is null or p_deadline < (now() at time zone 'Africa/Johannesburg')::date then
    raise exception 'an alert needs a deadline that has not passed' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.newsletter_alerts (title, body, link, deadline, language, writer)
    values (btrim(p_title), btrim(p_body), nullif(btrim(coalesce(p_link, '')), ''), p_deadline,
            coalesce(p_language, 'en'), auth.uid())
    returning id into v_id;
  else
    update public.newsletter_alerts
       set title = btrim(p_title), body = btrim(p_body),
           link = nullif(btrim(coalesce(p_link, '')), ''), deadline = p_deadline,
           language = coalesce(p_language, 'en'), writer = auth.uid()
     where id = p_id and status = 'draft'
    returning id into v_id;
    if v_id is null then
      raise exception 'only a draft alert can be changed' using errcode = '22023';
    end if;
  end if;
  perform public.write_audit('newsletter.alert_save', v_id::text, null,
    jsonb_build_object('deadline', p_deadline), null);
  return v_id;
end
$$;
revoke all on function public.newsletter_alert_save(uuid, text, text, text, date, text) from public, anon;
grant execute on function public.newsletter_alert_save(uuid, text, text, text, date, text) to authenticated;

/** Someone other than the writer approves an alert: at most two a calendar month. */
create function public.newsletter_alert_approve(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.newsletter_alerts;
  v_month date := date_trunc('month', now() at time zone 'Africa/Johannesburg')::date;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications approve alerts' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('newsletter_alert_approve'));
  select * into v from public.newsletter_alerts where id = p_id for update;
  if v.id is null or v.status <> 'draft' then
    raise exception 'only a draft alert can be approved' using errcode = '22023';
  end if;
  if v.writer = auth.uid() then
    raise exception 'someone else approves an alert' using errcode = '42501';
  end if;
  if v.deadline < (now() at time zone 'Africa/Johannesburg')::date then
    raise exception 'the deadline has passed' using errcode = '22023';
  end if;
  if (select count(*) from public.newsletter_alerts a
       where a.status = 'approved'
         and date_trunc('month', a.approved_at at time zone 'Africa/Johannesburg')::date = v_month)
     >= 2 then
    raise exception 'two alerts have gone out this month already' using errcode = '22023';
  end if;
  update public.newsletter_alerts
     set status = 'approved', approver = auth.uid(), approved_at = now()
   where id = p_id;
  perform public.write_audit('newsletter.alert_approve', p_id::text, null,
    jsonb_build_object('deadline', v.deadline), null);
end
$$;
revoke all on function public.newsletter_alert_approve(uuid) from public, anon;
grant execute on function public.newsletter_alert_approve(uuid) to authenticated;

/** A draft alert is deleted (owner or communications); an approved one stays as the record. */
create function public.newsletter_alert_delete(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  delete from public.newsletter_alerts where id = p_id and status = 'draft';
  if not found then
    raise exception 'only a draft alert can be deleted' using errcode = '22023';
  end if;
  perform public.write_audit('newsletter.alert_delete', p_id::text, null, null, null);
end
$$;
revoke all on function public.newsletter_alert_delete(uuid) from public, anon;
grant execute on function public.newsletter_alert_delete(uuid) to authenticated;

/**
 * The next batch of alert emails (notify service only): approved alerts whose deadline has not
 * passed, to active email subscribers who ticked Alerts and confirmed before the approval, within
 * the email channel's monthly cap. Nothing while the switch or the email channel is off.
 */
create function public.newsletter_alert_send_due(p_limit int default 50)
returns table (alert uuid, subscriber uuid, email text, language text, unsubscribe_token text,
               title text, body text, link text, deadline date, monthly boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.channel_settings;
  v_left int;
begin
  if not public.legal_switch_on('newsletter_subscriptions') then return; end if;
  select * into c from public.channel_settings where channel = 'email';
  if c.channel is null or not c.enabled then return; end if;
  select c.month_messages - m.sent - public.newsletter_month_sent() into v_left
    from public.channel_month() m where m.channel = 'email';
  v_left := least(coalesce(v_left, 0), greatest(coalesce(p_limit, 50), 0), 500);
  if v_left <= 0 then return; end if;
  return query
    select a.id, n.id, n.email, n.language, n.unsubscribe_token, a.title, a.body, a.link,
           a.deadline, n.monthly
      from public.newsletter_alerts a
      join public.newsletter_subscribers n
        on n.channel = 'email' and n.status = 'active' and n.alerts
           and n.confirmed_at <= a.approved_at
     where a.status = 'approved'
       and a.deadline >= (now() at time zone 'Africa/Johannesburg')::date
       and not exists (select 1 from public.newsletter_alert_sends s
                        where s.alert = a.id and s.subscriber = n.id)
     order by a.approved_at, n.confirmed_at
     limit v_left;
end
$$;
revoke all on function public.newsletter_alert_send_due(int) from public, anon, authenticated;
grant execute on function public.newsletter_alert_send_due(int) to service_role;

/** The result of one alert email (notify service only); a bounce counts as for the newsletter. */
create function public.newsletter_alert_sent(p_alert uuid, p_subscriber uuid, p_ok boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_email text;
begin
  insert into public.newsletter_alert_sends (alert, subscriber, ok)
  values (p_alert, p_subscriber, p_ok)
  on conflict do nothing;
  if p_ok then return; end if;
  update public.newsletter_subscribers set bounces = bounces + 1
   where id = p_subscriber and bounces + 1 >= 3
  returning email into v_email;
  if v_email is null then
    update public.newsletter_subscribers set bounces = bounces + 1 where id = p_subscriber;
    return;
  end if;
  delete from public.newsletter_subscribers where id = p_subscriber;
  insert into public.newsletter_suppressed (email_hash, reason)
  values (public.newsletter_hash(v_email), 'bounced')
  on conflict (email_hash) do update set reason = 'bounced', at = now();
end
$$;
revoke all on function public.newsletter_alert_sent(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.newsletter_alert_sent(uuid, uuid, boolean) to service_role;

/**
 * *Stop alerts* from an alert email: alerts off, the monthly issue kept. Someone who took alerts
 * only is unsubscribed instead (the row goes, the address's hash is suppressed).
 */
create function public.newsletter_stop_alerts(p_token text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v public.newsletter_subscribers;
begin
  select * into v from public.newsletter_subscribers where unsubscribe_token = p_token for update;
  if v.id is null then return false; end if;
  if not v.monthly then return public.newsletter_unsubscribe(p_token); end if;
  update public.newsletter_subscribers set alerts = false where id = v.id;
  return true;
end
$$;
revoke all on function public.newsletter_stop_alerts(text) from public;
grant execute on function public.newsletter_stop_alerts(text) to anon, authenticated;
