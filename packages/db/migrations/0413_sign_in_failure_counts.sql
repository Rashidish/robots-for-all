-- Access and profile AP-c3b (docs/specs/access-and-profile.md AP-13; resilience and security
-- RS-18, RS-22): a back-office alert when failed learner sign-in tries spike.
--   * Counted, never who: one row per hour with how many tries failed in it. A wrong picture PIN
--     (record_pin_attempt) and a robot or picture name that names nobody (the sign-in service
--     calls count_learner_sign_in_failure) each add one. Nothing about the learner, the phone or
--     the address is kept. Tries the sign-in service refuses at its own rate limits never reach
--     the database and are not counted (an attacker could otherwise flood it with writes); a spray
--     spread over many addresses stays under those limits and is counted here.
--   * security.learner_sign_in_failures is the last hour's count. Children mistype their pictures
--     every day, so it is not "any value is critical": it warns at 100 failed tries in an hour and
--     is critical at 300 (quota 100, warning 100%, critical 300%), which owners change on Capacity
--     (set_telemetry_watermark). The notify Worker's five-minute run records it (0198), so an
--     alert opens, groups repeats and clears as for every other figure (RS-23, RS-25).
--   * Counts older than 2 days go each time a failure is counted.
-- Public class.

create table public.learner_sign_in_failures (
  hour timestamptz primary key check (hour = date_trunc('hour', hour)),
  failures int not null default 0 check (failures >= 0)
);
alter table public.learner_sign_in_failures enable row level security;
revoke all on public.learner_sign_in_failures from public, anon, authenticated;

insert into public.telemetry_metrics (id, source, unit, about, quota, warning_pct, critical_pct, security)
values ('security.learner_sign_in_failures', 'security', 'count',
        'Failed learner sign-in tries (wrong picture PIN or unknown name) in the last hour',
        100, 100, 300, false);

/** One failed learner sign-in try, counted in its hour (never who). */
create function public.count_learner_sign_in_failure(p_now timestamptz default now()) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.learner_sign_in_failures (hour, failures)
    values (date_trunc('hour', p_now), 1)
    on conflict (hour) do update set failures = public.learner_sign_in_failures.failures + 1;
  delete from public.learner_sign_in_failures where hour < date_trunc('hour', p_now) - interval '2 days';
end
$$;

revoke all on function public.count_learner_sign_in_failure(timestamptz) from public, anon, authenticated;
grant execute on function public.count_learner_sign_in_failure(timestamptz) to service_role;

/** The failed tries in the hour up to p_now: this hour's count and the part of the hour before. */
create function public.learner_sign_in_failures_last_hour(p_now timestamptz default now())
returns numeric
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum(case
    when f.hour = date_trunc('hour', p_now) then f.failures
    -- The hour before, weighted by how much of it falls in the last 60 minutes.
    else f.failures * (1 - extract(epoch from (p_now - date_trunc('hour', p_now))) / 3600)
  end), 0)::numeric(12, 0)
    from public.learner_sign_in_failures f
   where f.hour in (date_trunc('hour', p_now), date_trunc('hour', p_now) - interval '1 hour')
$$;

revoke all on function public.learner_sign_in_failures_last_hour(timestamptz)
  from public, anon, authenticated;

/** Records a PIN attempt (0010): 5 wrong tries lock the learner for 5 minutes, and each wrong try
 * is now counted for the spike alert. Returns true if allowed. */
create or replace function public.record_pin_attempt(p_learner uuid, p_ok boolean) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v_locked timestamptz;
begin
  select locked_until into v_locked from public.learners where id = p_learner for update;
  if v_locked is not null and v_locked > now() then return false; end if;
  if p_ok then
    update public.learners set pin_failures = 0, locked_until = null where id = p_learner;
    return true;
  end if;
  update public.learners
     set pin_failures = pin_failures + 1,
         locked_until = case when pin_failures + 1 >= 5 then now() + interval '5 minutes' end
   where id = p_learner;
  perform public.count_learner_sign_in_failure();
  return false;
end
$$;

/** The database's figures (0396), with security.learner_sign_in_failures. */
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
$$;
