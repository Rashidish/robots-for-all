-- Parent engagement PE-c (spec PE-8 to PE-10, PE-12; ADR-0021): sending the parent's messages by
-- WhatsApp, SMS or email through the notify service (apps/notify), the only holder of the
-- providers' keys. A message in the in-app inbox is queued on the parent's first chosen channel;
-- if that channel fails (twice, or for good), the next one is tried, then only the inbox keeps it.
-- A delivery record holds the channel, status, attempts and the provider's id: never the number
-- or the words (ADR-0016). Button replies and STOP come back through the provider's webhook.
-- Only the service role calls these functions.

create type public.delivery_status as enum ('queued', 'sent', 'delivered', 'read', 'failed', 'skipped');

create table public.parent_deliveries (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references public.parent_messages (id) on delete cascade,
  channel public.parent_channel not null check (channel <> 'inbox'),
  status public.delivery_status not null default 'queued',
  attempts int not null default 0 check (attempts between 0 and 5),
  provider_id text unique check (provider_id is null or length(provider_id) <= 200),
  -- A short reason from the provider (a code, never a number or words).
  error text check (error is null or length(error) <= 200),
  queued_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (message_id, channel)
);
create index parent_deliveries_due on public.parent_deliveries (queued_at) where status = 'queued';

alter table public.parent_deliveries enable row level security;
revoke all on public.parent_deliveries from public, anon, authenticated;

/** The parent's next chosen channel after those already tried, or null (the inbox keeps it). */
create function public.next_parent_channel(p_message uuid) returns public.parent_channel
language sql stable security definer
set search_path = ''
as $$
  select c from public.parent_messages m
    join public.parent_settings s on s.user_id = m.user_id
    cross join lateral unnest(s.channels) with ordinality as o(c, n)
   where m.id = p_message and o.c <> 'inbox'
     and not exists (select 1 from public.parent_deliveries d
                      where d.message_id = p_message and d.channel = o.c)
   order by o.n
   limit 1
$$;

/** Queues the message on the parent's next channel, if any (PE-12). */
create function public.queue_parent_delivery(p_message uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.parent_channel := public.next_parent_channel(p_message);
begin
  if v is not null then
    insert into public.parent_deliveries (message_id, channel) values (p_message, v)
    on conflict (message_id, channel) do nothing;
  end if;
end
$$;

create function public.parent_messages_queue() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.queue_parent_delivery(new.id);
  return new;
end
$$;
create trigger parent_messages_queue after insert on public.parent_messages
  for each row execute function public.parent_messages_queue();

/**
 * Deliveries due now, with what the provider needs: the parent's number (WhatsApp, SMS) or email,
 * the words, the language, the lesson for the link, and the child's nickname only when the parent
 * allowed it. A channel the parent has since dropped is skipped and the next one queued.
 */
create function public.notify_due(p_limit int default 50)
returns table (
  id uuid, message_id uuid, channel public.parent_channel, kind public.parent_message_kind,
  phone text, email text, body text, language text, lesson_id text, nickname text
)
language plpgsql security definer
set search_path = ''
as $$
declare r record;
begin
  -- Dropped since queueing: skip and move on.
  for r in
    select d.id, d.message_id from public.parent_deliveries d
      join public.parent_messages m on m.id = d.message_id
      left join public.parent_settings s on s.user_id = m.user_id
     where d.status = 'queued' and not (d.channel = any (coalesce(s.channels, '{}')))
  loop
    update public.parent_deliveries x set status = 'skipped', error = 'channel dropped',
      updated_at = now() where x.id = r.id;
    perform public.queue_parent_delivery(r.message_id);
  end loop;
  return query
  select d.id, d.message_id, d.channel, m.kind,
         case when d.channel in ('whatsapp', 'sms') then s.phone end,
         case when d.channel = 'email' then u.email::text end,
         m.body, m.language, m.lesson_id,
         case when s.show_nickname then l.nickname end
    from public.parent_deliveries d
    join public.parent_messages m on m.id = d.message_id
    join public.parent_settings s on s.user_id = m.user_id
    join auth.users u on u.id = m.user_id
    left join public.learners l on l.id = m.learner_id
   where d.status = 'queued'
   order by d.queued_at
   limit greatest(1, least(coalesce(p_limit, 50), 200));
end
$$;

/**
 * What the provider said when sending. A failure is tried once more; a second failure, or one
 * that can't succeed (`p_final`), moves the message to the next channel.
 */
create function public.notify_result(
  p_id uuid, p_ok boolean, p_provider_id text, p_error text, p_final boolean default false
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.parent_deliveries;
begin
  select * into v from public.parent_deliveries where id = p_id for update;
  if v.id is null or v.status <> 'queued' then
    return; -- already handled (a retried job never sends twice)
  end if;
  if p_ok then
    update public.parent_deliveries set status = 'sent', attempts = attempts + 1,
      provider_id = nullif(p_provider_id, ''), error = null, sent_at = now(), updated_at = now()
     where id = p_id;
  elsif p_final or v.attempts + 1 >= 2 then
    update public.parent_deliveries set status = 'failed', attempts = attempts + 1,
      error = left(coalesce(p_error, 'failed'), 200), updated_at = now() where id = p_id;
    perform public.queue_parent_delivery(v.message_id);
  else
    update public.parent_deliveries set attempts = attempts + 1,
      error = left(coalesce(p_error, 'failed'), 200), updated_at = now() where id = p_id;
  end if;
end
$$;

/** A status from the provider's webhook (delivered, read, failed); a failure falls back. */
create function public.notify_status(p_provider_id text, p_status text, p_error text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.parent_deliveries;
begin
  select * into v from public.parent_deliveries where provider_id = p_provider_id for update;
  if v.id is null then return; end if;
  if p_status = 'failed' and v.status <> 'failed' then
    update public.parent_deliveries set status = 'failed',
      error = left(coalesce(p_error, 'failed'), 200), updated_at = now() where id = v.id;
    perform public.queue_parent_delivery(v.message_id);
  elsif p_status in ('delivered', 'read') and v.status in ('sent', 'delivered') then
    update public.parent_deliveries set status = p_status::public.delivery_status,
      updated_at = now() where id = v.id;
  end if;
end
$$;

/**
 * A button reply from WhatsApp or SMS (PE-4): counted only when it comes from the number of the
 * parent the message was sent to, and the question is still their latest. Returns whether it
 * counted.
 */
create function public.notify_reply(p_message uuid, p_phone text, p_reply public.parent_reply)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v public.parent_messages;
begin
  select m.* into v from public.parent_messages m
    join public.parent_settings s on s.user_id = m.user_id
   where m.id = p_message and m.kind = 'question' and s.phone = p_phone;
  if v.id is null or p_reply is null then return false; end if;
  if exists (select 1 from public.parent_messages m where m.user_id = v.user_id
               and m.kind = 'question' and (m.created_at, m.id) > (v.created_at, v.id)) then
    return false;
  end if;
  update public.parent_messages set reply = p_reply, replied_at = now(),
    teacher_told_at = case when p_reply = 'help' then teacher_told_at end
   where id = v.id;
  return true;
end
$$;

/**
 * STOP from a number (PE-9, spec §6): the channel is dropped at once for every parent with that
 * number, the opt-out is recorded, and anything still queued on it is skipped. Returns how many
 * parents it stopped.
 */
create function public.notify_stop(p_phone text, p_channel public.parent_channel) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
  q record;
  n int := 0;
begin
  if p_channel not in ('whatsapp', 'sms') then
    raise exception 'STOP comes by WhatsApp or SMS' using errcode = '22023';
  end if;
  for r in select user_id, channels from public.parent_settings
            where phone = p_phone and p_channel = any (channels) for update
  loop
    update public.parent_settings
       set channels = array_remove(r.channels, p_channel),
           phone = case when array_remove(r.channels, p_channel)
                            && array['whatsapp', 'sms']::public.parent_channel[] then phone end,
           updated_at = now()
     where user_id = r.user_id;
    insert into public.parent_channel_consents (user_id, channel, given, notice_version)
    values (r.user_id, p_channel, false, coalesce((
      select notice_version from public.parent_channel_consents
       where user_id = r.user_id and channel = p_channel order by at desc, id desc limit 1), '1.0'));
    for q in
      update public.parent_deliveries d set status = 'skipped', error = 'stopped', updated_at = now()
        from public.parent_messages m
       where d.message_id = m.id and m.user_id = r.user_id and d.channel = p_channel
         and d.status = 'queued'
      returning d.message_id
    loop
      perform public.queue_parent_delivery(q.message_id); -- the next channel, if any
    end loop;
    n := n + 1;
  end loop;
  return n;
end
$$;

revoke all on function public.next_parent_channel(uuid), public.queue_parent_delivery(uuid),
  public.parent_messages_queue(), public.notify_due(int),
  public.notify_result(uuid, boolean, text, text, boolean), public.notify_status(text, text, text),
  public.notify_reply(uuid, text, public.parent_reply),
  public.notify_stop(text, public.parent_channel) from public, anon, authenticated;
grant execute on function public.notify_due(int),
  public.notify_result(uuid, boolean, text, text, boolean), public.notify_status(text, text, text),
  public.notify_reply(uuid, text, public.parent_reply),
  public.notify_stop(text, public.parent_channel) to service_role;
