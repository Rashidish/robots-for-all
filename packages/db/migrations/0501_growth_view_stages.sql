-- Growth engine GE-c with GE-14 (docs/specs/growth-engine.md; private, as 0493): the growth view
-- shows pilots by stage too, now that the pilot tracker (migration 0500) gives each pilot interest
-- entry a stage. Counts only; the view's other figures are as in 0493.

/**
 * Counts for the growth view (0493): pilots by kind and by stage, open funding calls, drafts
 * waiting for approval, issues sent, this month's AI drafting spend against the cap, the two speed
 * measures and the open nudges.
 */
create or replace function public.ge_growth_view() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now())::date;
begin
  perform public.ge_require('any');
  return jsonb_build_object(
    'pilots', coalesce((select jsonb_object_agg(k.kind, k.n)
       from (select p.kind, count(*) as n from public.pilot_interest p group by p.kind) k),
       '{}'::jsonb),
    'pilot_stages', coalesce((select jsonb_object_agg(k.stage, k.n)
       from (select p.stage, count(*) as n from public.pilot_interest p group by p.stage) k),
       '{}'::jsonb),
    'open_calls', (select count(*) from public.fr_opportunities c
                    where c.status = 'open' and (c.deadline is null or c.deadline >= current_date)),
    'drafts_waiting', (select count(*) from public.ge_drafts d where d.status = 'draft'),
    'issues_sent', jsonb_build_object(
      'this_year', (select count(*) from public.newsletter_issues i
                     where i.status = 'published'
                       and i.published_at >= date_trunc('year', now())),
      'all', (select count(*) from public.newsletter_issues i where i.status = 'published')),
    'ai_spend', jsonb_build_object(
      'spend_cents', coalesce((select m.spend_cents from public.ge_month m where m.month = v_month), 0),
      'cap_cents', (select s.month_cap_cents from public.ge_settings s where s.id = 1)),
    'speed', public.ge_speed_medians(),
    'nudges', (select count(*) from public.ge_speed_rows() s where s.lesson_nudge or s.report_nudge));
end
$$;
revoke all on function public.ge_growth_view() from public, anon;
grant execute on function public.ge_growth_view() to authenticated;
