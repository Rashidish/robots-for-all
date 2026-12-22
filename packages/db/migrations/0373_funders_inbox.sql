-- Partners and funders register FR-b2b (docs/specs/funders-register.md FR-13): the funding inbox.
-- Funder newsletters are subscribed with funding@alerts.robotsforall.org.za; the notify Worker
-- keeps the mail of listed senders in the "funding" mailbox (migration 0372). Here a listed sender
-- is a collector of the kind "inbox" (its address is https:// and the sender's domain), so its
-- items are seen once, joined and shown like a feed's. The back office takes the waiting mail when
-- the collectors run, splits each into items and applies the FR-b1 rules; a taken mail's body is
-- cleared. Private class (the back office's register, docs/split-classes.json). No AI calls.

alter table public.fr_collectors drop constraint fr_collectors_kind_check;
alter table public.fr_collectors add constraint fr_collectors_kind_check
  check (kind in ('feed', 'page', 'inbox'));
-- A sender is a domain only: https://example.org with nothing after it.
alter table public.fr_collectors add constraint fr_collectors_inbox_url
  check (kind <> 'inbox' or url ~ '^https://[a-z0-9-]+(\.[a-z0-9-]+)+$');

/** Keeps the funding mailbox's listed senders the same as the active inbox collectors. */
create function public.fr_inbox_sync() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.mail_inbox_senders where mailbox = 'funding';
  insert into public.mail_inbox_senders (mailbox, domain)
    select distinct 'funding', substr(c.url, 9) from public.fr_collectors c
    where c.kind = 'inbox' and c.active
    on conflict do nothing;
  return null;
end
$$;
revoke all on function public.fr_inbox_sync() from public, anon, authenticated;
create trigger fr_collectors_inbox_sync after insert or update or delete on public.fr_collectors
  for each statement execute function public.fr_inbox_sync();

/** As in 0370, without inbox senders: they aren't read from the web. */
create or replace function public.fr_collect_plan(p_force boolean, p_limit int)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return jsonb_build_object(
    'sources', coalesce((select jsonb_agg(to_jsonb(c) order by c.last_checked_at nulls first)
      from (select * from public.fr_collectors c where c.active and c.kind <> 'inbox'
        and (p_force or c.last_checked_at is null or c.last_checked_at < now() - interval '6 days')
        order by c.last_checked_at nulls first
        limit least(greatest(coalesce(p_limit, 10), 1), 25)) c), '[]'),
    'fit_tags', coalesce((select jsonb_agg(jsonb_build_object('id', t.id,
      'keywords', to_jsonb(t.keywords)) order by t.sort) from public.fr_fit_tags t), '[]'),
    'kinds', coalesce((select jsonb_object_agg(k.kind, to_jsonb(k.keywords))
      from public.fr_kind_keywords k), '{}'),
    'names', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'website', o.website))
      from public.fr_organisations o where char_length(o.name_key) >= 4), '[]'));
end
$$;

/**
 * The funding mail waiting to be read, oldest first, at most p_limit, each with the inbox
 * collector of its sender (the longest listed domain it falls under).
 */
create function public.fr_inbox_waiting(p_limit int)
returns setof jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return query select jsonb_build_object('id', m.id, 'sender_domain', m.sender_domain,
      'subject', m.subject, 'body_type', m.body_type, 'body', m.body,
      'received_at', m.received_at, 'collector', to_jsonb(c) - 'last_text')
    from public.mail_inbox m
    cross join lateral (select * from public.fr_collectors c where c.kind = 'inbox'
      and (m.sender_domain = substr(c.url, 9) or m.sender_domain like '%.' || substr(c.url, 9))
      order by char_length(c.url) desc limit 1) c
    where m.mailbox = 'funding' and m.taken_at is null
    order by m.received_at
    limit least(greatest(coalesce(p_limit, 20), 1), 50);
end
$$;
revoke all on function public.fr_inbox_waiting(int) from public, anon;
grant execute on function public.fr_inbox_waiting(int) to authenticated;

/** How many funding mails are waiting, and when the last one came. */
create function public.fr_inbox_count()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return jsonb_build_object(
    'waiting', (select count(*) from public.mail_inbox m
      where m.mailbox = 'funding' and m.taken_at is null),
    'last', (select max(m.received_at) from public.mail_inbox m where m.mailbox = 'funding'));
end
$$;
revoke all on function public.fr_inbox_count() from public, anon;
grant execute on function public.fr_inbox_count() to authenticated;

/** A mail has been read: marked taken and its body cleared; its sender's collector notes the read. */
create function public.fr_inbox_taken(p_id uuid, p_status text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_domain text;
begin
  perform public.fr_require();
  update public.mail_inbox m set taken_at = now(), body = ''
    where m.id = p_id and m.mailbox = 'funding'
    returning m.sender_domain into v_domain;
  if v_domain is null then
    raise exception 'no such mail' using errcode = 'P0002';
  end if;
  update public.fr_collectors c set last_checked_at = now(), last_status = left(p_status, 200)
    where c.kind = 'inbox'
      and (v_domain = substr(c.url, 9) or v_domain like '%.' || substr(c.url, 9));
end
$$;
revoke all on function public.fr_inbox_taken(uuid, text) from public, anon;
grant execute on function public.fr_inbox_taken(uuid, text) to authenticated;
