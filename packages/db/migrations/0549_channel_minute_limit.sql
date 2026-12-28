-- Modules MOD-g4bo (docs/specs/modules.md §5.8, Parent channels): messages per minute on each
-- channel. The notify service sends what is due every five minutes, at most 50 a round and three
-- rounds a run (apps/notify sendDue), with no rate of its own per channel. Each channel now has a
-- rate in the register, parent_whatsapp.messages_per_minute, parent_sms.messages_per_minute and
-- parent_email.messages_per_minute, set from Modules → Limits for the platform only (a provider's
-- sending rate is the platform's, not a school's), between 1 and 1 000, default 1 000, far above
-- the 150 a run sends today, so nothing changes today.
--   * Counted: the deliveries on that channel sent (sent, delivered or read) in the last minute.
--   * Past it, notify_due hands out no more on that channel: they stay queued, in order, and go
--     at the next run. Nothing is skipped, sent on another channel or deleted, and the in-app
--     inbox always has the message (MOD-26).

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('parent_whatsapp.messages_per_minute', 'parent_whatsapp', null, 'rate', 'count', 'platform',
     'minute', 'max', 1000, 1, 1000, false, array['platform'], 'notify_due (0189)'),
    ('parent_sms.messages_per_minute', 'parent_sms', null, 'rate', 'count', 'platform',
     'minute', 'max', 1000, 1, 1000, false, array['platform'], 'notify_due (0189)'),
    ('parent_email.messages_per_minute', 'parent_email', null, 'rate', 'count', 'platform',
     'minute', 'max', 1000, 1, 1000, false, array['platform'], 'notify_due (0189)');

create index parent_deliveries_sent on public.parent_deliveries (channel, sent_at)
  where sent_at is not null;

/** What one channel may still send this minute (MOD-g4bo): its rate less the last minute's.
 * The in-app inbox has no rate. */
create function public.channel_minute_room(p_channel public.parent_channel) returns int
language sql stable security definer
set search_path = ''
as $$
  select case when p_channel = 'inbox' then 2147483647 else
         greatest(0, least(1000, greatest(1,
           public.module_limit_value('parent_' || p_channel::text || '.messages_per_minute')))
         - (select count(*) from public.parent_deliveries d
             where d.channel = p_channel and d.status in ('sent', 'delivered', 'read')
               and d.sent_at > now() - interval '1 minute'))::int end
$$;
revoke all on function public.channel_minute_room(public.parent_channel)
  from public, anon, authenticated;

create or replace function public.notify_due(p_limit int default 50)
returns table (
  id uuid, message_id uuid, channel public.parent_channel, kind public.parent_message_kind,
  phone text, email text, body text, language text, lesson_id text, nickname text
)
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
  v_over int;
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
  -- The per-parent limit (PE-13): a parent already sent their messages for the last seven days
  -- gets this one in the inbox only.
  update public.parent_deliveries x set status = 'skipped', error = 'parent limit', updated_at = now()
    from public.parent_messages m
   where x.message_id = m.id and x.status = 'queued' and x.attempts = 0
     and (select count(*) from public.parent_deliveries d2
            join public.parent_messages m2 on m2.id = d2.message_id
           where m2.user_id = m.user_id and d2.sent_at > now() - interval '7 days'
             and d2.status in ('sent', 'delivered', 'read'))
         >= public.module_limit_value('parent_engagement.messages_per_parent_week');
  -- MOD-g4bm: an organisation past its month on a paid channel. The message tries the parent's
  -- next channel (the inbox always has it); repeated, so the next channel is checked as well.
  for i in 1..3 loop
    v_over := 0;
    for r in
      select d.id, d.message_id from public.parent_deliveries d
        join public.parent_messages m on m.id = d.message_id
       where d.status = 'queued' and d.attempts = 0 and d.channel in ('whatsapp', 'sms')
         and m.learner_id is not null
         and exists (select 1 from public.parent_message_orgs(m.learner_id) o(id)
                      where public.org_channel_month_sent(o.id, d.channel)
                            >= public.module_limit_value(
                                 'parent_' || d.channel::text || '.messages_org_month', o.id))
    loop
      update public.parent_deliveries x set status = 'skipped', error = 'organisation limit',
        updated_at = now() where x.id = r.id;
      perform public.queue_parent_delivery(r.message_id);
      v_over := v_over + 1;
    end loop;
    exit when v_over = 0;
  end loop;
  -- MOD-g4bo: no more on a channel than its rate leaves this minute; the rest wait, in order.
  return query
  select q.id, q.message_id, q.channel, q.kind, q.phone, q.email, q.body, q.language,
         q.lesson_id, q.nickname
    from (
      select d.id, d.message_id, d.channel, m.kind,
             case when d.channel in ('whatsapp', 'sms') then s.phone end as phone,
             case when d.channel = 'email' then u.email::text end as email,
             m.body, m.language, m.lesson_id,
             case when s.show_nickname then l.nickname end as nickname,
             d.queued_at,
             row_number() over (partition by d.channel order by d.queued_at, d.id) as n
        from public.parent_deliveries d
        join public.parent_messages m on m.id = d.message_id
        join public.parent_settings s on s.user_id = m.user_id
        join auth.users u on u.id = m.user_id
        left join public.learners l on l.id = m.learner_id
       where d.status = 'queued'
    ) q
   where q.n <= public.channel_minute_room(q.channel)
   order by q.queued_at
   limit greatest(1, least(coalesce(p_limit, 50), 200));
end
$$;
