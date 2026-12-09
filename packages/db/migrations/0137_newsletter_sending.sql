-- Newsletter NL-b2 (spec NL-7, NL-8): the email version of an issue, sent to subscribers.
--   * An approved issue goes by email at its publish time to every active email subscriber who had
--     confirmed by then (never an old issue to someone who joined later), in their language where
--     the issue has it, else English. The adult edition only; the child edition stays in the app.
--   * The notify service sends in batches on every run, within the email channel's monthly cap
--     (Communications → Channels, counted together with parent emails), and only while the email
--     channel is on and the newsletter_subscriptions legal switch is on. An issue withdrawn from
--     News stops going out. Issues older than 7 days are not sent any more.
--   * Plain text, no tracking: we record that an email was sent, never whether it was opened.
--   * Bounces: an address the provider refuses for good is counted; at the third it is removed
--     and its hash suppressed ('bounced').
--   * Test send: the owner or communications send an issue to their own account's email first.

create table public.newsletter_sends (
  issue uuid not null references public.newsletter_issues (id) on delete cascade,
  subscriber uuid not null references public.newsletter_subscribers (id) on delete cascade,
  sent_at timestamptz not null default now(),
  ok boolean not null,
  primary key (issue, subscriber)
);
alter table public.newsletter_sends enable row level security;
revoke all on public.newsletter_sends from public, anon, authenticated;

create table public.newsletter_tests (
  id uuid primary key default gen_random_uuid(),
  issue uuid not null references public.newsletter_issues (id) on delete cascade,
  language text not null check (language ~ '^[a-z]{2,3}$'),
  requested_by uuid not null references auth.users (id) on delete cascade,
  requested_at timestamptz not null default now(),
  sent_at timestamptz
);
alter table public.newsletter_tests enable row level security;
revoke all on public.newsletter_tests from public, anon, authenticated;

/** Newsletter emails sent this month (counted with parent emails against the email cap). */
create function public.newsletter_month_sent() returns int
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.newsletter_sends where sent_at >= public.notify_month_start()
$$;
revoke all on function public.newsletter_month_sent() from public, anon, authenticated;

/** Sends a test of one issue, in one language, to the caller's own account email. */
create function public.newsletter_issue_test(p_id uuid, p_lang text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications send test emails' using errcode = '42501';
  end if;
  if not exists (select 1 from public.newsletter_issues i where i.id = p_id and i.adult ? p_lang) then
    raise exception 'the adult edition has no words in that language yet' using errcode = '22023';
  end if;
  if (select count(*) from public.newsletter_tests t
       where t.requested_by = auth.uid() and t.requested_at > now() - interval '1 hour') >= 5 then
    raise exception 'at most 5 test emails an hour' using errcode = '54000';
  end if;
  insert into public.newsletter_tests (issue, language, requested_by)
  values (p_id, p_lang, auth.uid());
  perform public.write_audit('newsletter.test_send', p_id::text, null,
    jsonb_build_object('language', p_lang), null);
end
$$;
revoke all on function public.newsletter_issue_test(uuid, text) from public, anon;
grant execute on function public.newsletter_issue_test(uuid, text) to authenticated;

/** Test emails to send (notify service only); tests older than a day are dropped. */
create function public.newsletter_tests_due()
returns table (id uuid, email text, language text, month text, edition jsonb)
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.newsletter_tests where requested_at < now() - interval '1 day';
  return query
    select t.id, u.email::text, t.language, i.month, i.adult -> t.language
      from public.newsletter_tests t
      join public.newsletter_issues i on i.id = t.issue
      join auth.users u on u.id = t.requested_by
     where t.sent_at is null and u.email is not null and i.adult ? t.language
     order by t.requested_at
     limit 20;
end
$$;
revoke all on function public.newsletter_tests_due() from public, anon, authenticated;
grant execute on function public.newsletter_tests_due() to service_role;

create function public.newsletter_test_sent(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.newsletter_tests set sent_at = now() where id = p_id
$$;
revoke all on function public.newsletter_test_sent(uuid) from public, anon, authenticated;
grant execute on function public.newsletter_test_sent(uuid) to service_role;

/**
 * The next batch of newsletter emails (notify service only): at most p_limit, and no more than
 * the email channel's monthly cap leaves. Nothing while the switch or the email channel is off.
 */
create function public.newsletter_send_due(p_limit int default 50)
returns table (issue uuid, subscriber uuid, email text, language text, unsubscribe_token text,
               month text, edition jsonb)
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
    select i.id, n.id, n.email, n.language, n.unsubscribe_token, i.month,
           coalesce(i.adult -> n.language, i.adult -> 'en')
      from public.newsletter_issues i
      join public.newsletter_subscribers n
        on n.channel = 'email' and n.status = 'active' and n.confirmed_at <= i.published_at
     where i.status = 'published' and i.published_at <= now()
       and i.published_at > now() - interval '7 days'
       and not exists (select 1 from public.newsletter_sends s
                        where s.issue = i.id and s.subscriber = n.id)
     order by i.published_at, n.confirmed_at
     limit v_left;
end
$$;
revoke all on function public.newsletter_send_due(int) from public, anon, authenticated;
grant execute on function public.newsletter_send_due(int) to service_role;

/**
 * The result of one newsletter email (notify service only). Sent, or refused for good (a bounce:
 * counted, and at the third the address is removed and its hash suppressed). A failure worth
 * another try records nothing, so it goes again on the next run.
 */
create function public.newsletter_sent(p_issue uuid, p_subscriber uuid, p_ok boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_email text;
begin
  insert into public.newsletter_sends (issue, subscriber, ok)
  values (p_issue, p_subscriber, p_ok)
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
revoke all on function public.newsletter_sent(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.newsletter_sent(uuid, uuid, boolean) to service_role;

/** Per issue, for the back office: emails sent, refused, and still to go (counts only). */
create function public.newsletter_send_counts()
returns table (issue uuid, sent int, refused int, waiting int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query
    select i.id,
           (select count(*)::int from public.newsletter_sends s where s.issue = i.id and s.ok),
           (select count(*)::int from public.newsletter_sends s where s.issue = i.id and not s.ok),
           case when i.published_at > now() - interval '7 days' then
             (select count(*)::int from public.newsletter_subscribers n
               where n.channel = 'email' and n.status = 'active' and n.confirmed_at <= i.published_at
                 and not exists (select 1 from public.newsletter_sends s
                                  where s.issue = i.id and s.subscriber = n.id))
           else 0 end
      from public.newsletter_issues i
     where i.status = 'published';
end
$$;
revoke all on function public.newsletter_send_counts() from public, anon;
grant execute on function public.newsletter_send_counts() to authenticated;
