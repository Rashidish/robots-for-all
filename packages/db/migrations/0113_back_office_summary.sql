-- BRAND-2 part 2b2 (docs/brand.md §5b): the four summary cards on the back-office home, in one
-- call. Each number is given only to the roles that may already see it elsewhere; for anyone
-- else it is null and the card is left out. Counts only: no names, no item lists.

create function public.back_office_summary() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_month_start timestamptz :=
    date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
  v_month_end timestamptz := v_month_start + interval '1 month';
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
