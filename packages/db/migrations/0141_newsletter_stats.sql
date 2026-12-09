-- Newsletter NL-d2 (spec docs/specs/newsletter.md NL-10): newsletter statistics into impact
-- reporting. Counts only, built into stats_daily like every other measure and hidden below the
-- minimum group size by stats_cells. Subscribers carry no province, gender or age band: they are
-- counted by channel, section (who the news is for) and language, nothing about the person.
--   newsletter_subscribers  confirmed subscribers on the day (a snapshot), by channel and section
--   newsletter_sends        issue emails sent or refused for good, by the subscriber's language
--   newsletter_leaving      addresses that unsubscribed or were removed after bouncing
--   newsletter_views        public archive views (anonymous), by the issue's month

create function public.build_newsletter_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_rows int := 0;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from and measure in ('newsletter_sends', 'newsletter_leaving', 'newsletter_views');
  delete from public.stats_daily where day = current_date and measure = 'newsletter_subscribers';

  -- Today's snapshot: confirmed subscribers by channel (Kind), section (Item) and language.
  insert into public.stats_daily as s (day, measure, kind, item, language, user_type, value)
  select current_date, 'newsletter_subscribers', n.channel, sec::text, n.language, 'adult', count(*)
    from public.newsletter_subscribers n, unnest(n.sections) sec
   where n.status = 'active'
   group by 3, 4, 5
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Issue emails, sent or refused for good (Kind), by the subscriber's language.
  insert into public.stats_daily as s (day, measure, kind, language, user_type, value)
  select d.sent_at::date, 'newsletter_sends', case when d.ok then 'sent' else 'refused' end,
         n.language, 'adult', count(*)
    from public.newsletter_sends d
    join public.newsletter_subscribers n on n.id = d.subscriber
   where d.sent_at >= v_from
   group by 1, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Leaving: unsubscribed, or removed after the third bounce (Kind).
  insert into public.stats_daily as s (day, measure, kind, user_type, value)
  select x.at::date, 'newsletter_leaving', x.reason, 'adult', count(*)
    from public.newsletter_suppressed x
   where x.at >= v_from
   group by 1, 3
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Public archive views (anonymous), by the issue's month (Item).
  insert into public.stats_daily as s (day, measure, item, value)
  select v.day, 'newsletter_views', v.month, sum(v.views)
    from public.newsletter_views v
   where v.day >= v_from
   group by 1, 3
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end
$$;

create or replace function public.build_stats() returns int
language sql security definer
set search_path = ''
as $$
  select public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats() + public.build_submission_stats()
       + public.build_paper_work_stats() + public.build_room_stats()
       + public.build_newsletter_stats()
$$;

revoke all on function public.build_newsletter_stats() from public, anon, authenticated;
grant execute on function public.build_newsletter_stats() to service_role;
