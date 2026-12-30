-- The back-office summary's month in South African time (fixes migration 0113). The month's end
-- was its start plus a month counted in UTC: a South African month starts at 22:00 UTC on the
-- day before, so from 1 December 00:00 SAST (30 November 22:00 UTC) a month on gave
-- 30 December 22:00 UTC, and on the month's last day nothing open counted. The end is now the
-- next South African month's first midnight. Same answer, same grants.

create or replace function public.back_office_summary() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_month_start timestamptz :=
    date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
  v_month_end timestamptz :=
    (date_trunc('month', now() at time zone 'Africa/Johannesburg') + interval '1 month')
      at time zone 'Africa/Johannesburg';
  v_owner boolean := public.has_role('owner');
  v_waiting int;
  v_events int;
  v_legal_on int;
  v_legal_total int;
  v_spend int;
  v_budget int;
begin
  if not public.is_admin() then
    raise exception 'only back-office users with MFA see the summary' using errcode = '42501';
  end if;

  -- Items whose latest review decision is "sent for review" (any content kind).
  select count(*) into v_waiting
    from (
      select distinct on (content_type, content_id) decision
        from public.content_reviews
       order by content_type, content_id, at desc, id desc
    ) latest
   where latest.decision = 'sent_for_review';

  -- Competitions and events open at some point this month (South African time), not hidden.
  select count(*) into v_events
    from public.competitions c
   where c.hidden_at is null and c.opens_at < v_month_end and c.closes_at >= v_month_start;

  if v_owner then
    select count(*) filter (where is_on), count(*) into v_legal_on, v_legal_total
      from public.legal_switches;
    select s.spend_cents, s.month_budget_cents into v_spend, v_budget
      from public.helper_month_status() s;
  end if;

  return jsonb_build_object(
    'waiting_review', v_waiting,
    'events_this_month', v_events,
    'legal_switches_on', v_legal_on,
    'legal_switches_total', v_legal_total,
    'ai_spend_cents', v_spend,
    'ai_budget_cents', v_budget
  );
end
$$;
revoke all on function public.back_office_summary() from public, anon;
grant execute on function public.back_office_summary() to authenticated;
