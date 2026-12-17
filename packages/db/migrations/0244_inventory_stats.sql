-- Inventory IN-c4 (docs/specs/inventory.md IN-12): counts only, into impact and foundation
-- reports. The report builder's minimum group size of 10 applies to every cell. No inventory
-- item is ever linked to a learner, and an individual adult's My inventory is never counted (it
-- stays on their phone).
--   * inventory_kits, once per month (like boards_in_use): the kits an organisation holds that
--     aren't broken, as last counted that month. Kind is where they came from (bought,
--     sponsored, donated, made; empty when not given), so sponsored kits can be set against all
--     kits in use. User type is the organisation's kind, with its province, quintile and area;
--     schools, clubs and foundations carry their organisation, so scopes and foundation reports
--     count their own.
--   * inventory_organisations, once per month: organisations keeping an inventory (at least one
--     item), by kind, province, quintile and area.
-- Earlier months keep the value they had at the month's end; the current month is rebuilt
-- nightly.

create function public.build_inventory_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', current_date)::date;
  v_n int;
  v_more int;
begin
  delete from public.stats_daily
   where day = v_month and measure in ('inventory_kits', 'inventory_organisations');
  insert into public.stats_daily as s
    (day, measure, kind, province, quintile, area, user_type, organisation_id, value)
  select v_month, 'inventory_kits', i.source, o.province, o.quintile, o.area::text,
         replace(o.kind::text, '_', ''),
         case when o.kind::text in ('school', 'club', 'foundation') then o.id end,
         sum(i.quantity)
    from public.inventory_items i
    join public.organisations o on o.id = i.organisation_id
   where i.kind = 'kit' and i.condition <> 'broken' and i.quantity > 0
   group by 1, 2, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  insert into public.stats_daily as s
    (day, measure, kind, province, quintile, area, organisation_id, value)
  select v_month, 'inventory_organisations', o.kind::text, o.province, o.quintile, o.area::text,
         case when o.kind::text in ('school', 'club', 'foundation') then o.id end,
         count(*)
    from public.organisations o
   where exists (select 1 from public.inventory_items i where i.organisation_id = o.id)
   group by 1, 2, 3, 4, 5, 6, 7
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_more = row_count;
  return v_n + v_more;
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
       + public.build_newsletter_stats() + public.build_library_stats()
       + public.build_formal_stats() + public.build_board_stats()
       + public.build_inventory_stats()
$$;

-- Foundation reports count their kits too (FO-41's list, last set in 0219).
create or replace function public.foundation_report_measures() returns text[]
language sql immutable as $$
  select array['learners_enrolled', 'active_learners', 'badges_awarded', 'learning_gain',
               'submissions', 'teacher_observations', 'work_on_paper', 'work_on_screen',
               'competition_entrants', 'boards_in_use', 'inventory_kits']
$$;

revoke all on function public.build_inventory_stats(), public.build_stats()
  from public, anon, authenticated;
grant execute on function public.build_inventory_stats(), public.build_stats() to service_role;
