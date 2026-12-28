-- Modules MOD-g4bm (docs/specs/modules.md §5.8, Parent channels): messages per organisation per
-- month for each paid channel. WhatsApp and SMS already stop at the platform's month
-- (parent_<channel>.messages_platform_month, migration 0189). Each paid channel now also has a
-- limit per organisation, parent_whatsapp.messages_org_month and parent_sms.messages_org_month,
-- a quota set from Modules → Limits for the platform (the same for every organisation), a kind
-- or one school or club, between 0 and 10 000 000, default 10 000 000, so nothing changes today.
--   * Counted: the month's messages sent on that channel (sent, delivered or read) about the
--     school's or club's learners (the learner's classes; a learner in two schools counts for
--     both). Messages about no learner (an adult's own event notices) belong to no organisation:
--     only the platform's month covers them.
--   * Past it, notify_due skips the delivery ("organisation limit") and the message goes on to
--     the parent's next channel, free email or the in-app inbox, which always has it (MOD-26).
--     Nothing already sent is touched and nothing is deleted.
--   * Email costs nothing, so it has no organisation month.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('parent_whatsapp.messages_org_month', 'parent_whatsapp', null, 'quota', 'count',
     'organisation', 'month', 'max', 10000000, 0, 10000000, false,
     array['platform', 'kind', 'organisation'], 'notify_due (0189)'),
    ('parent_sms.messages_org_month', 'parent_sms', null, 'quota', 'count',
     'organisation', 'month', 'max', 10000000, 0, 10000000, false,
     array['platform', 'kind', 'organisation'], 'notify_due (0189)');

/** The schools and clubs a parent message belongs to (MOD-g4bm): its learner's classes. */
create function public.parent_message_orgs(p_learner uuid) returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select distinct c.organisation_id from public.class_learners cl
    join public.classes c on c.id = cl.class_id
   where cl.learner_id = p_learner and c.organisation_id is not null
$$;

/** An organisation's messages sent this month on one channel (MOD-g4bm). */
create function public.org_channel_month_sent(p_org uuid, p_channel public.parent_channel)
returns bigint
language sql stable security definer
set search_path = ''
as $$
  select count(distinct d.id) from public.parent_deliveries d
    join public.parent_messages m on m.id = d.message_id
    join public.class_learners cl on cl.learner_id = m.learner_id
    join public.classes c on c.id = cl.class_id
   where c.organisation_id = p_org and d.channel = p_channel
     and d.status in ('sent', 'delivered', 'read')
     and d.sent_at >= public.notify_month_start()
$$;
revoke all on function public.parent_message_orgs(uuid),
  public.org_channel_month_sent(uuid, public.parent_channel) from public, anon, authenticated;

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

