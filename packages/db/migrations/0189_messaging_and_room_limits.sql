-- Modules MOD-f3b (spec docs/specs/modules.md §5.7, MOD-25): parent messaging and Build together
-- read their limits through the module check (migration 0187). The values are unchanged: the
-- parent-channel caps and the per-parent limit stay on Communications → Channels (their platform
-- value comes from there), and a room's size is the class's value (or its organisation's, or its
-- kind's), never above 5 people and 4 learners. The upload size (submissions.file_bytes) is fixed
-- by its floor and ceiling, so the files service keeps it in code, tested against the register.

-- room_join again (from 0184), now saying how many people and learners the room may hold.
create or replace function public.room_join(p_kind text, p_circle uuid, p_room uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_org uuid;
  v_class uuid;
  v_room uuid := p_room;
  v_name text;
  v_avatar text := 'robot';
  v_guardian_of uuid[] := '{}';
begin
  if v_learner is null and v_adult is null then
    raise exception 'sign in to build together' using errcode = '42501';
  end if;
  if not public.build_together_on() then
    raise exception 'Build together is switched off' using errcode = '42501';
  end if;
  select rc.organisation_id, rc.class_id into v_org, v_class
    from public.room_circle(p_kind, p_circle) rc;
  if v_org is null then
    raise exception 'no such group' using errcode = '22023';
  end if;
  if v_learner is not null and p_kind = 'staff' then
    raise exception 'staff rooms are for adults' using errcode = '42501';
  end if;
  if exists (select 1 from public.organisations where id = v_org and build_together_off)
     or exists (select 1 from public.classes where id = v_class and build_together_off) then
    raise exception 'Build together is switched off for this group' using errcode = '42501';
  end if;
  -- Modules (MOD-14, MOD-16): the module itself, for the platform, the kind of organisation and
  -- the organisation. The page explains it from my_modules(), so this message is only a backstop.
  if not public.module_on_at('build_together', v_org, v_class) then
    raise exception 'Build together is not switched on for this group' using errcode = '42501';
  end if;

  if v_learner is not null then
    if not exists (select 1 from public.room_circle_learners(p_kind, p_circle) where learner_id = v_learner) then
      raise exception 'not in this group' using errcode = '42501';
    end if;
    if exists (select 1 from public.learners where id = v_learner and build_together_off) then
      raise exception 'Build together is switched off for you' using errcode = '42501';
    end if;
    select nickname, avatar into v_name, v_avatar from public.learners where id = v_learner;
  else
    if not exists (select 1 from public.room_circle_adults(p_kind, p_circle) where user_id = v_adult) then
      raise exception 'not in this group' using errcode = '42501';
    end if;
    select split_part(btrim(display_name), ' ', 1) into v_name from public.adults where user_id = v_adult;
    select coalesce(array_agg(g.learner_id), '{}') into v_guardian_of
      from public.learner_guardians g
      join public.room_circle_learners(p_kind, p_circle) cl on cl.learner_id = g.learner_id
     where g.user_id = v_adult;
  end if;

  if v_room is null then
    insert into public.room_log (circle_kind, circle_id, organisation_id, class_id,
        opened_by_learner, opened_by_user)
      values (p_kind, p_circle, v_org, v_class, v_learner, v_adult)
      returning id into v_room;
  elsif not exists (select 1 from public.room_log r where r.id = v_room and r.circle_kind = p_kind
                      and r.circle_id = p_circle and r.closed_at is null) then
    raise exception 'this room has closed' using errcode = '22023';
  end if;

  return jsonb_build_object(
    'room', v_room,
    'id', coalesce(v_learner, v_adult),
    'kind', case when v_learner is not null then 'learner' else 'adult' end,
    'name', coalesce(v_name, '?'),
    'avatar', v_avatar,
    'guardian_of', to_jsonb(v_guardian_of),
    -- The room's size (MOD-f3b): the tightest of the platform, kind, organisation and class.
    'max_people', public.module_limit_value('build_together.people_per_room', v_org,
                    case when v_class is not null then 'class' end, v_class),
    'max_learners', public.module_limit_value('build_together.learners_per_room', v_org,
                      case when v_class is not null then 'class' end, v_class)
  );
end
$$;


-- notify_config again (from 0065): the channel caps and the per-parent limit through the check.
create or replace function public.notify_config() returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
  v_on text[] := '{}';
  v public.notify_settings;
begin
  for r in
    select c.channel, c.enabled, c.cost_cents, c.warn_percent, c.warned_at,
           public.module_limit_value('parent_' || c.channel::text || '.messages_platform_month')
             as month_messages,
           public.module_limit_value('parent_' || c.channel::text || '.rand_platform_month')
             as month_budget_cents,
           m.sent, m.spend_cents
      from public.channel_settings c
      join public.channel_month() m on m.channel = c.channel
  loop
    if r.enabled and r.sent < r.month_messages
       and (r.cost_cents = 0 or r.spend_cents + r.cost_cents <= r.month_budget_cents) then
      v_on := v_on || r.channel::text;
    end if;
    if r.enabled and (r.warned_at is null or r.warned_at < public.notify_month_start())
       and ((r.month_messages > 0 and r.sent * 100 >= r.month_messages * r.warn_percent)
         or (r.month_budget_cents > 0 and r.spend_cents * 100 >= r.month_budget_cents * r.warn_percent)) then
      update public.channel_settings set warned_at = now() where channel = r.channel;
      perform public.write_audit('channels.warning', r.channel::text, null,
        jsonb_build_object('sent', r.sent, 'spend_cents', r.spend_cents,
                           'month_messages', r.month_messages,
                           'month_budget_cents', r.month_budget_cents), null);
    end if;
  end loop;
  select * into v from public.notify_settings where id = 1;
  return jsonb_build_object('channels', to_jsonb(v_on), 'quiet_from', v.quiet_from,
                            'quiet_to', v.quiet_to, 'per_parent_week',
                            public.module_limit_value('parent_engagement.messages_per_parent_week'));
end
$$;


-- notify_due again (from 0065): the per-parent limit through the check.
create or replace function public.notify_due(p_limit int default 50)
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

