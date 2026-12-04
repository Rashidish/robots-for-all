-- Parent engagement PE-e (spec PE-13, PE-14, PE-17): Communications → Channels in the back
-- office. Per channel: on or off, a monthly message cap, a monthly budget in rand with the
-- estimated cost of one message, and the warning level. For all channels: the per-parent limit
-- (messages a week, 1 or 2) and quiet hours. The notify service reads these on every run
-- (notify_config): a channel that is off, or over its cap or budget this month, falls back to
-- the parent's next channel (PE-12). Counts only on the dashboard; every change is audited.

create table public.channel_settings (
  channel public.parent_channel primary key check (channel <> 'inbox'),
  enabled boolean not null default false,
  month_messages int not null default 0 check (month_messages between 0 and 10000000),
  month_budget_cents int not null default 0 check (month_budget_cents between 0 and 100000000),
  -- The estimated cost of one message (the provider's price list), for the budget.
  cost_cents int not null default 0 check (cost_cents between 0 and 10000),
  warn_percent int not null default 80 check (warn_percent between 1 and 100),
  -- When this month's warning level was passed (shown on the dashboard until the month ends).
  warned_at timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.channel_settings (channel) values ('whatsapp'), ('sms'), ('email');

create table public.notify_settings (
  id int primary key default 1 check (id = 1),
  per_parent_week int not null default 1 check (per_parent_week between 1 and 2),
  quiet_from int not null default 19 check (quiet_from between 0 and 23),
  quiet_to int not null default 7 check (quiet_to between 0 and 23),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into public.notify_settings (id) values (1);

alter table public.channel_settings enable row level security;
alter table public.notify_settings enable row level security;
revoke all on public.channel_settings, public.notify_settings from public, anon, authenticated;

/** The first moment of this month, South African time. */
create function public.notify_month_start(p_at timestamptz default now()) returns timestamptz
language sql stable
set search_path = ''
as $$
  select date_trunc('month', p_at at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg'
$$;

/** Messages sent this month per channel, and their estimated spend. */
create function public.channel_month()
returns table (channel public.parent_channel, sent int, spend_cents int)
language sql stable security definer
set search_path = ''
as $$
  select c.channel, count(d.id)::int, (count(d.id) * c.cost_cents)::int
    from public.channel_settings c
    left join public.parent_deliveries d on d.channel = c.channel and d.sent_at is not null
     and d.sent_at >= public.notify_month_start()
   group by c.channel, c.cost_cents
$$;

/**
 * What the notify service needs on each run (service role): the channels it may use now (on, and
 * under this month's message cap and budget), quiet hours, and the per-parent limit. Passing the
 * warning level is recorded once a month, for the dashboard and the audit log.
 */
create function public.notify_config() returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
  v_on text[] := '{}';
  v public.notify_settings;
begin
  for r in
    select c.*, m.sent, m.spend_cents from public.channel_settings c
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
                            'quiet_to', v.quiet_to, 'per_parent_week', v.per_parent_week);
end
$$;

/** Settings and this month for the owner (Communications → Channels). */
create function public.channel_settings_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner can see the channel settings' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'channels', (select jsonb_agg(to_jsonb(c) - 'updated_by' || jsonb_build_object(
                   'sent', m.sent, 'spend_cents', m.spend_cents,
                   'warned', c.warned_at is not null and c.warned_at >= public.notify_month_start())
                   order by array_position(array['whatsapp', 'sms', 'email'], c.channel::text))
                   from public.channel_settings c join public.channel_month() m using (channel)),
    'general', (select to_jsonb(n) - 'updated_by' - 'id' from public.notify_settings n where id = 1)
  );
end
$$;

/** Changes one channel's settings (p_channel) or the general ones (null); audited. */
create function public.channel_settings_update(p_channel public.parent_channel, p_changes jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  k text;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner can change the channel settings' using errcode = '42501';
  end if;
  for k in select jsonb_object_keys(p_changes) loop
    if (p_channel is null and k not in ('per_parent_week', 'quiet_from', 'quiet_to'))
       or (p_channel is not null and k not in ('enabled', 'month_messages', 'month_budget_cents',
                                                'cost_cents', 'warn_percent')) then
      raise exception 'unknown setting %', k using errcode = '22023';
    end if;
  end loop;
  if p_channel is null then
    select to_jsonb(n) - 'updated_at' - 'updated_by' into v_before from public.notify_settings n where id = 1;
    update public.notify_settings n set
      per_parent_week = coalesce((p_changes ->> 'per_parent_week')::int, n.per_parent_week),
      quiet_from = coalesce((p_changes ->> 'quiet_from')::int, n.quiet_from),
      quiet_to = coalesce((p_changes ->> 'quiet_to')::int, n.quiet_to),
      updated_at = now(), updated_by = auth.uid()
     where id = 1;
    select to_jsonb(n) - 'updated_at' - 'updated_by' into v_after from public.notify_settings n where id = 1;
    perform public.write_audit('channels.settings', 'notify_settings', v_before, v_after, null);
  else
    if p_channel = 'inbox' then
      raise exception 'the inbox is always on' using errcode = '22023';
    end if;
    select to_jsonb(c) - 'updated_at' - 'updated_by' - 'warned_at' into v_before
      from public.channel_settings c where channel = p_channel;
    update public.channel_settings c set
      enabled = coalesce((p_changes ->> 'enabled')::boolean, c.enabled),
      month_messages = coalesce((p_changes ->> 'month_messages')::int, c.month_messages),
      month_budget_cents = coalesce((p_changes ->> 'month_budget_cents')::int, c.month_budget_cents),
      cost_cents = coalesce((p_changes ->> 'cost_cents')::int, c.cost_cents),
      warn_percent = coalesce((p_changes ->> 'warn_percent')::int, c.warn_percent),
      updated_at = now(), updated_by = auth.uid()
     where channel = p_channel;
    select to_jsonb(c) - 'updated_at' - 'updated_by' - 'warned_at' into v_after
      from public.channel_settings c where channel = p_channel;
    perform public.write_audit('channels.settings', p_channel::text, v_before, v_after, null);
  end if;
end
$$;

/**
 * The cost and delivery dashboard (PE-14): per day and channel, messages sent, delivered or read,
 * and failed, with estimated spend; opt-outs per day; parents reached this month. Counts only.
 */
create function public.channel_dashboard(p_days int default 30) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v_since date := (now() at time zone 'Africa/Johannesburg')::date - least(greatest(p_days, 1), 366) + 1;
begin
  if not public.has_role('owner') then
    raise exception 'only the owner can see the channel dashboard' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'days', coalesce((
      select jsonb_agg(x order by x.day desc, x.channel) from (
        select (d.queued_at at time zone 'Africa/Johannesburg')::date as day, d.channel,
               count(*) filter (where d.sent_at is not null)::int as sent,
               count(*) filter (where d.status in ('delivered', 'read'))::int as delivered,
               count(*) filter (where d.status = 'failed')::int as failed,
               (count(*) filter (where d.sent_at is not null) * max(c.cost_cents))::int as spend_cents
          from public.parent_deliveries d
          join public.channel_settings c on c.channel = d.channel
         where (d.queued_at at time zone 'Africa/Johannesburg')::date >= v_since
         group by 1, 2) x), '[]'::jsonb),
    'opt_outs', coalesce((
      select jsonb_agg(y order by y.day desc, y.channel) from (
        select (k.at at time zone 'Africa/Johannesburg')::date as day, k.channel, count(*)::int as n
          from public.parent_channel_consents k
         where not k.given and (k.at at time zone 'Africa/Johannesburg')::date >= v_since
         group by 1, 2) y), '[]'::jsonb),
    'reached', (select count(distinct m.user_id)::int from public.parent_deliveries d
                  join public.parent_messages m on m.id = d.message_id
                 where d.status in ('delivered', 'read') and d.sent_at >= public.notify_month_start()),
    'spend_cents', (select coalesce(sum(spend_cents), 0)::int from public.channel_month())
  );
end
$$;

-- notify_due again (from 0063), now with the per-parent limit.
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
         >= (select n.per_parent_week from public.notify_settings n where n.id = 1);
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

revoke all on function public.notify_month_start(timestamptz), public.channel_month(),
  public.notify_config(), public.channel_settings_read(),
  public.channel_settings_update(public.parent_channel, jsonb), public.channel_dashboard(int)
  from public, anon, authenticated;
grant execute on function public.notify_config() to service_role;
grant execute on function public.channel_settings_read(),
  public.channel_settings_update(public.parent_channel, jsonb), public.channel_dashboard(int)
  to authenticated;
