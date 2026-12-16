-- Electronics lab EL-k2a (docs/specs/electronics-lab.md EL-40): boards in use, counted into
-- impact reporting. Counts only, never a board on its own: the report builder's minimum group
-- size of 10 applies to every cell.
--   * board_months: the months each board was seen (kept by a trigger on the register).
--   * boards_in_use, once per month (like active_learners): Kind is the controller model (letters
--     only: microbit, pico, esp), Item
--     the class's grade band, User type the organisation's kind or `individual` (18+), with the
--     province and age band; schools, clubs and foundations carry their organisation, so scopes
--     and foundation reports can count their own boards.
-- Funder, sponsor and programme wait for the planning chat (docs/next.md, 2026-12-15).

create table public.board_months (
  board_id uuid not null references public.boards (id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  primary key (board_id, month)
);
alter table public.board_months enable row level security;
revoke all on public.board_months from public, anon, authenticated;

create function public.board_month_seen() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.board_months (board_id, month)
  values (new.id, date_trunc('month', new.last_seen)::date)
  on conflict do nothing;
  return new;
end
$$;
create trigger boards_month_seen after insert or update of last_seen on public.boards
  for each row execute function public.board_month_seen();

create function public.build_board_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_last_month date := date_trunc('month', current_date - interval '1 month')::date;
  v_n int;
begin
  delete from public.stats_daily where measure = 'boards_in_use' and day >= v_last_month;
  insert into public.stats_daily as s
    (day, measure, item, kind, province, age_band, user_type, organisation_id, value)
  -- Kind allows letters only, so the model loses its digits (esp32 counts as esp).
  select m.month, 'boards_in_use', b.grade_band, translate(b.model, '0123456789', ''), b.province, b.age_band,
         case when b.individual then 'individual' else replace(b.org_kind, '_', '') end,
         case when b.org_kind in ('school', 'club', 'foundation') then b.organisation_id end,
         count(distinct b.id)
    from public.board_months m
    join public.boards b on b.id = m.board_id
   where m.month >= v_last_month
   group by 1, 2, 3, 4, 5, 6, 7, 8
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_n;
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
$$;

-- Foundation reports count their boards too (FO-41's list, last set in 0177).
create or replace function public.foundation_report_measures() returns text[]
language sql immutable as $$
  select array['learners_enrolled', 'active_learners', 'badges_awarded', 'learning_gain',
               'submissions', 'teacher_observations', 'work_on_paper', 'work_on_screen',
               'competition_entrants', 'boards_in_use']
$$;

revoke all on function public.board_month_seen(), public.build_board_stats(), public.build_stats()
  from public, anon, authenticated;
grant execute on function public.build_board_stats(), public.build_stats() to service_role;
