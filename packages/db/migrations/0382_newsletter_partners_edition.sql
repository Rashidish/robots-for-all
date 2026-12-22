-- Newsletter NL-e2 (docs/specs/newsletter.md NL-16): the partners and funders edition, the
-- STEM Brief by Robots For All. A third edition on each issue, written in the same editor and
-- approved by the same two-person rule (saving it puts the issue back to draft). Email only:
-- subscribers with the partners section get it instead of the adult edition when the issue has
-- one, and a subscriber who chose only partners is never sent the issue on WhatsApp. The
-- archive gives it as "brief", so the flipbook (NL-20) shows the STEM Brief.

alter table public.newsletter_issues
  add column partners jsonb not null default '{}'::jsonb,
  add constraint newsletter_partners_ok check (public.newsletter_edition_ok(partners, false));

/** The partners edition of one issue in one language; an empty title removes it. */
create function public.newsletter_partners_save(p_id uuid, p_lang text, p_partners jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications write the newsletter' using errcode = '42501';
  end if;
  if p_lang !~ '^[a-z]{2,3}$' then
    raise exception 'unknown language' using errcode = '22023';
  end if;
  if p_partners is not null and coalesce(btrim(p_partners ->> 'title'), '') <> ''
     and public.newsletter_has_sponsor(jsonb_build_object(p_lang, p_partners))
     and not (select s.sponsor_slot from public.newsletter_settings s where s.id = 1) then
    raise exception 'the sponsor slot is switched off' using errcode = '22023';
  end if;
  update public.newsletter_issues i
     set partners = case when p_partners is null or coalesce(btrim(p_partners ->> 'title'), '') = ''
                         then i.partners - p_lang
                         else i.partners || jsonb_build_object(p_lang, p_partners) end,
         status = 'draft', approver = null, published_at = null, writer = auth.uid()
   where i.id = p_id;
  if not found then
    raise exception 'no such issue' using errcode = '22023';
  end if;
  perform public.write_audit('newsletter.partners_save', p_id::text, null,
    jsonb_build_object('language', p_lang), null);
end
$$;

/** The partners editions of the issues the editor lists. */
create function public.newsletter_partners_read()
returns table (id uuid, partners jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query select i.id, i.partners from public.newsletter_issues i
    order by i.month desc, i.special desc limit 36;
end
$$;

revoke all on function public.newsletter_partners_save(uuid, text, jsonb),
  public.newsletter_partners_read() from public, anon;
grant execute on function public.newsletter_partners_save(uuid, text, jsonb),
  public.newsletter_partners_read() to authenticated;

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
           -- NL-16: partners and funders get the STEM Brief (the partners edition) when the
           -- issue has one; everyone else the adult edition.
           case when 'partners' = any (n.sections) and i.partners <> '{}'::jsonb
                then coalesce(i.partners -> n.language, i.partners -> 'en')
                else coalesce(i.adult -> n.language, i.adult -> 'en') end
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
           -- NL-16: never WhatsApp for partners and funders only.
           and not (n.sections <@ array['partners']::public.newsletter_section[])
     where i.status = 'published' and i.published_at <= now()
       and i.published_at > now() - interval '7 days'
       and not exists (select 1 from public.newsletter_sends s
                        where s.issue = i.id and s.subscriber = n.id)
     order by i.published_at, n.confirmed_at
     limit v_left;
end
$$;

create or replace function public.newsletter_archive(p_month text, p_lang text) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_issues jsonb;
  v_months jsonb;
begin
  if p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'give the month as YYYY-MM' using errcode = '22023';
  end if;
  if coalesce(p_lang, '') !~ '^[a-z]{2,3}$' then
    raise exception 'unknown language' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'special', i.special,
           'title', coalesce(i.adult -> p_lang, i.adult -> 'en') ->> 'title',
           'blocks', coalesce(i.adult -> p_lang, i.adult -> 'en') -> 'blocks',
           'pdf', coalesce(i.adult -> p_lang, i.adult -> 'en') ->> 'pdf',
           -- NL-16: the STEM Brief (partners edition), read in the flipbook when there is one.
           'brief', case when i.partners <> '{}'::jsonb
             then coalesce(i.partners -> p_lang, i.partners -> 'en') end,
           'published_at', i.published_at) order by i.special), '[]'::jsonb)
    into v_issues
    from public.newsletter_issues i
   where i.month = p_month and i.status = 'published' and i.published_at <= now()
     and (i.adult ? p_lang or i.adult ? 'en');
  select coalesce(jsonb_agg(m.month order by m.month desc), '[]'::jsonb) into v_months
    from (select distinct i.month from public.newsletter_issues i
           where i.status = 'published' and i.published_at <= now()
           order by i.month desc limit 24) m;
  if jsonb_array_length(v_issues) > 0 then
    insert into public.newsletter_views as v (month, views) values (p_month, 1)
    on conflict (month, day) do update set views = v.views + 1;
  end if;
  return jsonb_build_object('month', p_month, 'issues', v_issues, 'months', v_months);
end
$$;

/** As in 0139; switching the slot off also takes sponsor lines out of the partners editions. */
create or replace function public.newsletter_sponsor_switch(p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner switches the sponsor slot' using errcode = '42501';
  end if;
  update public.newsletter_settings set sponsor_slot = coalesce(p_on, false), updated_at = now()
   where id = 1;
  if not coalesce(p_on, false) then
    update public.newsletter_issues set adult = public.newsletter_without_sponsor(adult)
     where public.newsletter_has_sponsor(adult);
    update public.newsletter_issues set partners = public.newsletter_without_sponsor(partners)
     where public.newsletter_has_sponsor(partners);
  end if;
  perform public.write_audit('newsletter.sponsor_slot', 'newsletter_settings', null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;
