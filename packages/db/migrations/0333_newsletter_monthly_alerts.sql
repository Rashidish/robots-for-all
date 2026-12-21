-- The Build TB-k2 (docs/specs/the-build.md TB-22, hand-off §3b): on the sign-up page, *Send me
-- The Build* (the monthly issue) and *Alerts* (single urgent items with a deadline, at most two a
-- month; sent in TB-k3) are separate ticks, nothing ticked at first. A person may take alerts
-- only, with no sections. Existing subscribers keep the monthly issue and have no alerts.
-- *Send it again* on the Check your email page asks for the same confirmation link again, at most
-- three times and not within two minutes of the last; it answers the same whatever happens, so
-- nobody learns whether an address is listed. Still behind the newsletter_subscriptions switch.

alter table public.newsletter_subscribers
  add column monthly boolean not null default true,
  add column alerts boolean not null default false,
  add column resends smallint not null default 0 check (resends between 0 and 3),
  drop constraint newsletter_subscribers_sections_check,
  add constraint newsletter_subscribers_sections_check check (
    cardinality(sections) <= 4 and (monthly or alerts)
    and (not monthly or cardinality(sections) >= 1));

/** Sections for a subscription: at least one with the monthly issue, none needed for alerts only. */
create function public.newsletter_sections_for(p_sections text[], p_monthly boolean)
returns public.newsletter_section[]
language plpgsql immutable
set search_path = ''
as $$
begin
  if not p_monthly and coalesce(cardinality(p_sections), 0) = 0 then
    return '{}'::public.newsletter_section[];
  end if;
  return public.newsletter_sections(p_sections);
end
$$;

drop function public.newsletter_subscribe(text, text[], text, boolean, text);
drop function public.newsletter_subscribe_whatsapp(text, text[], text, boolean, text);
drop function public.my_newsletter();
drop function public.newsletter_update_mine(text[], text);

create function public.newsletter_subscribe(p_email text, p_sections text[], p_language text,
                                            p_adult boolean, p_wording text,
                                            p_monthly boolean default true,
                                            p_alerts boolean default false)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_sections public.newsletter_section[] := public.newsletter_sections_for(p_sections, coalesce(p_monthly, true));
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
  if not coalesce(p_monthly, true) and not coalesce(p_alerts, false) then
    raise exception 'tick Send me The Build, Alerts or both' using errcode = '22023';
  end if;
  if v_sections is null then
    raise exception 'choose at least one section' using errcode = '22023';
  end if;
  if coalesce(p_language, '') !~ '^[a-z]{2,3}$' or coalesce(p_wording, '') !~ '^[0-9]{1,3}\.[0-9]{1,3}$' then
    raise exception 'bad language or wording version' using errcode = '22023';
  end if;
  -- A pending request is replaced (a new link), at most once an hour; an active one is left alone.
  insert into public.newsletter_subscribers as n
      (email, sections, monthly, alerts, language, wording_version, confirm_token)
  values (v_email, v_sections, coalesce(p_monthly, true), coalesce(p_alerts, false), p_language,
          p_wording, public.random_token())
  on conflict (email, channel) do update
     set sections = excluded.sections, monthly = excluded.monthly, alerts = excluded.alerts,
         resends = 0, language = excluded.language,
         wording_version = excluded.wording_version, confirm_token = excluded.confirm_token,
         confirm_mailed_at = null, created_at = now()
   where n.status = 'pending' and n.created_at < now() - interval '1 hour';
end
$$;
revoke all on function public.newsletter_subscribe(text, text[], text, boolean, text, boolean, boolean)
  from public;
grant execute on function public.newsletter_subscribe(text, text[], text, boolean, text, boolean, boolean)
  to anon, authenticated;

create function public.newsletter_subscribe_whatsapp(p_phone text, p_sections text[],
                                                     p_language text, p_adult boolean,
                                                     p_wording text,
                                                     p_monthly boolean default true,
                                                     p_alerts boolean default false)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_phone text := public.newsletter_phone(p_phone);
  v_sections public.newsletter_section[] := public.newsletter_sections_for(p_sections, coalesce(p_monthly, true));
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
  if not coalesce(p_monthly, true) and not coalesce(p_alerts, false) then
    raise exception 'tick Send me The Build, Alerts or both' using errcode = '22023';
  end if;
  if v_sections is null then
    raise exception 'choose at least one section' using errcode = '22023';
  end if;
  if coalesce(p_language, '') !~ '^[a-z]{2,3}$' or coalesce(p_wording, '') !~ '^[0-9]{1,3}\.[0-9]{1,3}$' then
    raise exception 'bad language or wording version' using errcode = '22023';
  end if;
  -- As for email: a pending request is replaced at most once an hour; an active one stays.
  insert into public.newsletter_subscribers as n
      (phone, channel, sections, monthly, alerts, language, wording_version, confirm_token)
  values (v_phone, 'whatsapp', v_sections, coalesce(p_monthly, true), coalesce(p_alerts, false),
          p_language, p_wording, public.random_token())
  on conflict (phone) where channel = 'whatsapp' do update
     set sections = excluded.sections, monthly = excluded.monthly, alerts = excluded.alerts,
         resends = 0, language = excluded.language,
         wording_version = excluded.wording_version, confirm_token = excluded.confirm_token,
         confirm_mailed_at = null, created_at = now()
   where n.status = 'pending' and n.created_at < now() - interval '1 hour';
end
$$;
revoke all on function public.newsletter_subscribe_whatsapp(text, text[], text, boolean, text,
  boolean, boolean) from public;
grant execute on function public.newsletter_subscribe_whatsapp(text, text[], text, boolean, text,
  boolean, boolean) to anon, authenticated;

/** A signed-in adult's own subscription (by their account's email), or nothing. */
create function public.my_newsletter()
returns table (status text, sections text[], language text, confirmed_at timestamptz,
  unsubscribe_token text, monthly boolean, alerts boolean)
language sql stable security definer
set search_path = ''
as $$
  select n.status, n.sections::text[], n.language, n.confirmed_at, n.unsubscribe_token,
         n.monthly, n.alerts
    from public.newsletter_subscribers n
   where n.email = (select lower(u.email) from auth.users u where u.id = auth.uid()) and n.channel = 'email'
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
$$;
revoke all on function public.my_newsletter() from public, anon;
grant execute on function public.my_newsletter() to authenticated;

/** A signed-in adult changes their own sections, language, monthly issue and alerts. */
create function public.newsletter_update_mine(p_sections text[], p_language text,
                                              p_monthly boolean default true,
                                              p_alerts boolean default false) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sections public.newsletter_section[] :=
    public.newsletter_sections_for(p_sections, coalesce(p_monthly, true));
begin
  if not coalesce(p_monthly, true) and not coalesce(p_alerts, false) then
    raise exception 'tick Send me The Build, Alerts or both' using errcode = '22023';
  end if;
  if v_sections is null or coalesce(p_language, '') !~ '^[a-z]{2,3}$' then
    raise exception 'choose at least one section' using errcode = '22023';
  end if;
  update public.newsletter_subscribers
     set sections = v_sections, language = p_language,
         monthly = coalesce(p_monthly, true), alerts = coalesce(p_alerts, false)
   where email = (select lower(u.email) from auth.users u where u.id = auth.uid()) and channel = 'email'
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner';
  if not found then
    raise exception 'you have no newsletter subscription' using errcode = 'P0002';
  end if;
end
$$;
revoke all on function public.newsletter_update_mine(text[], text, boolean, boolean) from public, anon;
grant execute on function public.newsletter_update_mine(text[], text, boolean, boolean) to authenticated;

/**
 * *Send it again* (Check your email page): the pending request's link goes out once more, at most
 * three times and not within two minutes of the last. Answers nothing either way.
 */
create function public.newsletter_resend(p_email text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.legal_switch_on('newsletter_subscriptions') then
    raise exception 'the newsletter by email is not open yet' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'kind', '') = 'learner' then
    raise exception 'the newsletter by email is for adults' using errcode = '42501';
  end if;
  update public.newsletter_subscribers
     set confirm_mailed_at = null, resends = resends + 1
   where channel = 'email' and email = lower(btrim(coalesce(p_email, '')))
     and status = 'pending' and confirm_token is not null and resends < 3
     and confirm_mailed_at is not null and confirm_mailed_at < now() - interval '2 minutes'
     and created_at > now() - interval '7 days';
end
$$;
revoke all on function public.newsletter_resend(text) from public;
grant execute on function public.newsletter_resend(text) to anon, authenticated;

-- The monthly issue goes only to people who ticked *Send me The Build*.
create or replace function public.newsletter_send_due(p_limit int default 50)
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
        on n.channel = 'email' and n.status = 'active' and n.monthly
           and n.confirmed_at <= i.published_at
     where i.status = 'published' and i.published_at <= now()
       and i.published_at > now() - interval '7 days'
       and not exists (select 1 from public.newsletter_sends s
                        where s.issue = i.id and s.subscriber = n.id)
     order by i.published_at, n.confirmed_at
     limit v_left;
end
$$;

create or replace function public.newsletter_whatsapp_send_due(p_limit int default 50)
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
        on n.channel = 'whatsapp' and n.status = 'active' and n.monthly
           and n.confirmed_at <= i.published_at
     where i.status = 'published' and i.published_at <= now()
       and i.published_at > now() - interval '7 days'
       and not exists (select 1 from public.newsletter_sends s
                        where s.issue = i.id and s.subscriber = n.id)
     order by i.published_at, n.confirmed_at
     limit v_left;
end
$$;
