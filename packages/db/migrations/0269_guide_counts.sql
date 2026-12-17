-- Guides GD-12 (spec docs/specs/guides.md): finding the hard parts without trackers. Each time a
-- guide is opened, finished or skipped in a tool, the phone queues one event and sends it signed
-- out through /db/ when online, like the print counter (migrations 0038, 0247): no account, no
-- session, no cookie, no IP (the /db/ proxy sends none), no device, no language and no day: only
-- the month. Each event adds 1 to a monthly count per tool, guide, step and event, so no row is
-- about a person and nothing links a learner to a count. The back office reads the counts summed
-- over the last months, every count under the minimum group size (10 or more, report_settings)
-- hidden. Behind the guides module's sub-switch `guides_counts` (site switch guides_counts), which
-- the server checks as well: off, nothing is counted.

insert into public.module_subs (id, module, feature) values
  ('guides.counts', 'guides', 'guides_counts');

create table public.guide_counts (
  -- The month's first day.
  month date not null check (extract(day from month) = 1),
  tool text not null check (tool ~ '^[a-z]{2,20}$'),
  guide text not null check (guide ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(guide) <= 60),
  -- The step in the guide's file (1 = the first): where it was opened (1), finished (its last) or
  -- skipped.
  step smallint not null check (step between 1 and 8),
  event text not null check (event in ('opened', 'completed', 'skipped')),
  n bigint not null default 0 check (n >= 0),
  primary key (month, tool, guide, step, event)
);
alter table public.guide_counts enable row level security;
revoke all on public.guide_counts from public, anon, authenticated;

/**
 * Adds guide events (at most 20 a call, so an offline queue goes in a few calls). Each event:
 * {tool, guide, step, event, month?}; a queued event keeps its month ('YYYY-MM', this month or the
 * last). Unknown fields are ignored; a bad event is skipped, not an error. Shares the counters'
 * per-minute limit. Returns how many counted (0 while the counts sub-switch is off).
 */
create function public.count_guide_events(p_events jsonb)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_event jsonb;
  v_this date := date_trunc('month', current_date)::date;
  v_month date;
  v_kept int := 0;
begin
  if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 20 then
    raise exception 'send at most 20 guide events at a time' using errcode = '22023';
  end if;
  if not public.module_sub_on('guides.counts') then return 0; end if;
  if not public.counter_room() then return 0; end if;
  for v_event in select * from jsonb_array_elements(p_events) loop
    begin
      if coalesce(v_event ->> 'month', '') ~ '^\d{4}-\d{2}$' then
        v_month := ((v_event ->> 'month') || '-01')::date;
        if v_month > v_this or v_month < (v_this - interval '1 month')::date then
          v_month := v_this;
        end if;
      else
        v_month := v_this;
      end if;
      insert into public.guide_counts as c (month, tool, guide, step, event, n)
      values (v_month, v_event ->> 'tool', v_event ->> 'guide', (v_event ->> 'step')::smallint,
              v_event ->> 'event', 1)
      on conflict (month, tool, guide, step, event) do update set n = c.n + 1;
      v_kept := v_kept + 1;
    exception when others then
      -- A bad tool, guide, step or event is skipped; the rest still count.
      null;
    end;
  end loop;
  return v_kept;
end
$$;

/**
 * The guide counts for the back office (Guides → Guide counts), summed over the last p_months
 * months (1 to 24): a row per guide (step null: its totals) and a row per step, with how many
 * times it was opened, finished and skipped there. A count from 1 to under the minimum group size
 * is null ("fewer than 10"), never the number; none at all is 0. Content editors, reviewers,
 * build testers, the reports role and owners (with MFA).
 */
create function public.guide_count_list(p_months int default 12)
returns table (tool text, guide text, step smallint, opened bigint, completed bigint,
  skipped bigint, min_group int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_least int := (select r.min_group from public.report_settings r);
  v_from date := (date_trunc('month', current_date)
                  - make_interval(months => least(greatest(coalesce(p_months, 12), 1), 24) - 1))::date;
begin
  if not (public.has_role('content_editor') or public.has_role('reviewer')
          or public.has_role('build_tester') or public.has_role('reports')
          or public.has_role('owner')) then
    raise exception 'guide counts are for content editors, reviewers and reports'
      using errcode = '42501';
  end if;
  return query
  with s as (
    select c.tool, c.guide, c.step,
           coalesce(sum(c.n) filter (where c.event = 'opened'), 0)::bigint as o,
           coalesce(sum(c.n) filter (where c.event = 'completed'), 0)::bigint as d,
           coalesce(sum(c.n) filter (where c.event = 'skipped'), 0)::bigint as k
      from public.guide_counts c
     where c.month >= v_from
     group by grouping sets ((c.tool, c.guide), (c.tool, c.guide, c.step))
  )
  select s.tool, s.guide, s.step,
         case when s.o = 0 or s.o >= v_least then s.o end,
         case when s.d = 0 or s.d >= v_least then s.d end,
         case when s.k = 0 or s.k >= v_least then s.k end,
         v_least
    from s
   order by s.tool, s.guide, s.step nulls first;
end
$$;

revoke all on function public.count_guide_events(jsonb), public.guide_count_list(int)
  from public, anon, authenticated;
grant execute on function public.count_guide_events(jsonb) to anon, authenticated;
grant execute on function public.guide_count_list(int) to authenticated;
