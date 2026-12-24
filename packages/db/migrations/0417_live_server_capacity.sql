-- Resilience and security RS-6 (RS-d2b1): live sessions sized to the server. The live server's
-- tested capacity (learners at once, from the load test, RS-f2) is the quota of a new telemetry
-- figure, `services.live_learners`, set by an owner on Capacity with a reason, like every other
-- quota. Scheduling a session that would book more learners at once than that is refused with a
-- plain message (MOD-26), never squeezed in to degrade everyone; while no quota is set nothing is
-- refused. The figure itself (learners booked into sessions running now) is recorded every five
-- minutes with the others (the figures as migration 0413 left them, plus this one), so Capacity warns at 80% as usual. Counts only, nothing about a person.

insert into public.telemetry_metrics (id, source, unit, about) values
  ('services.live_learners', 'services', 'count',
   'Learners booked into live sessions running now (quota: the live server''s tested capacity)');

/**
 * Learners booked into live sessions that run at any time in [p_from, p_to] and are neither
 * cancelled nor ended: the sum of their sizes. Counted as if every overlapping session met at
 * once, which is never less than the real busiest moment.
 */
create function public.live_booked(p_from timestamptz, p_to timestamptz) returns int
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum(s.max_learners), 0)::int from public.live_sessions s
   where s.cancelled_at is null and s.ended_at is null
     and s.starts_at <= p_to
     and s.starts_at + make_interval(mins => s.duration_minutes) >= p_from
$$;
revoke all on function public.live_booked(timestamptz, timestamptz) from public, anon, authenticated;

/** A host schedules a session (FR-1), now refused when the live server would be full (RS-6). */
create or replace function public.live_schedule(p_title text, p_lessons text[], p_grade int,
  p_starts_at timestamptz, p_duration int, p_max int, p_audience text, p_class uuid,
  p_org uuid, p_view_choice boolean, p_adaptive boolean) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_set public.live_settings;
  v_org uuid;
  v_id uuid;
  v_max int;
  v_quota numeric;
begin
  select * into v_set from public.live_settings;
  v_org := case when p_audience = 'class'
                then (select c.organisation_id from public.classes c where c.id = p_class)
                when p_audience = 'organisation' then p_org end;
  if not public.live_open(v_org) then
    raise exception 'live sessions: not on' using errcode = '42501';
  end if;
  if not public.live_may_host(p_audience, p_class, p_org) then
    raise exception 'live sessions: you can''t host for these learners' using errcode = '42501';
  end if;
  if p_starts_at < now() - interval '5 minutes' then
    raise exception 'live sessions: the start is in the past';
  end if;
  -- RS-6: never more learners booked at once than the live server was tested to carry. One
  -- booking checked at a time, so two hosts can't both take the last places.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('live_schedule'));
  v_max := least(coalesce(p_max, v_set.max_learners), v_set.max_learners);
  v_quota := (select m.quota from public.telemetry_metrics m where m.id = 'services.live_learners');
  if v_quota is not null and public.live_booked(p_starts_at,
       p_starts_at + make_interval(mins => p_duration)) + v_max > v_quota then
    raise exception 'live sessions: the live server is full at that time';
  end if;
  insert into public.live_sessions (host, title, lesson_ids, grade, starts_at, duration_minutes,
      max_learners, audience, class_id, organisation_id, view_choice, adaptive)
    values (v_user, btrim(p_title), coalesce(p_lessons, '{}'), p_grade, p_starts_at, p_duration,
      v_max, p_audience,
      case when p_audience = 'class' then p_class end,
      case when p_audience = 'organisation' then p_org end,
      coalesce(p_view_choice, true) and v_set.view_choice,
      coalesce(p_adaptive, true) and v_set.adaptive)
    returning id into v_id;
  insert into public.live_log (session_id, actor, action) values (v_id, null, 'scheduled');
  return v_id;
end
$$;

create or replace function public.telemetry_db_figures()
returns table (metric text, value numeric)
language sql stable security definer
set search_path = ''
as $$
  select 'supabase.db_size', pg_catalog.pg_database_size(pg_catalog.current_database())::numeric
  union all
  select 'supabase.connections', count(*)::numeric from pg_catalog.pg_stat_activity
   where datname = pg_catalog.current_database()
  union all
  select 'supabase.auth_events', public.telemetry_auth_events()
  union all
  select 'security.new_admin_role', count(*)::numeric from public.audit_log
   where action in ('role.grant', 'role.bootstrap') and at > now() - interval '1 hour'
  union all
  select 'security.admin_new_country', count(*)::numeric from public.audit_log
   where action = 'auth.new_country' and at > now() - interval '1 hour'
  union all
  select 'security.learner_sign_in_failures', public.learner_sign_in_failures_last_hour()
  union all
  select 'security.bulk_reads', count(*)::numeric from (
    select a.user_id from public.audit_log a
     where a.action = any (public.bulk_read_actions()) and a.at > now() - interval '1 hour'
     group by a.user_id having count(*) > 10
  ) heavy
  union all
  select 'intake.' || k.kind, count(i.id)::numeric
    from (values ('critical'), ('warning'), ('unrecognised')) k (kind)
    left join public.alert_intake i on i.kind = k.kind and i.at > now() - interval '1 hour'
   group by k.kind
  union all
  select 'services.queue_length',
    (select count(*) from public.parent_deliveries where status = 'queued')::numeric
    + (select count(*) from public.foundation_report_mails where sent_at is null)::numeric
  union all
  select 'services.ai_spend',
    coalesce((select m.spend_cents from public.helper_month m
               where m.month = date_trunc('month', public.helper_today())::date), 0)::numeric / 100
  union all
  select 'services.message_spend',
    coalesce((select sum(c.spend_cents) from public.channel_month() c), 0)::numeric / 100
  union all
  select 'services.live_learners', public.live_booked(now(), now())::numeric
$$;
