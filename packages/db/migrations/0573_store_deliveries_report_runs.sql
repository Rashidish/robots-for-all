-- Modules MOD-g4bv and MOD-g4bu (docs/specs/modules.md §5.8, Kit store and Reports).
--
-- MOD-g4bv: deliveries, the third kit store sub-switch (kit_store.deliveries, site switch
-- store_deliveries, on), read for the platform like checkout (migration 0551).
-- Owner, 2026-12-30: off stops new delivery orders only; orders already paid are delivered as
-- promised. Every order is delivered today (there is no collection), so off, the database makes
-- no new order (from the cart, a quote or a sponsor) and the store says ordering is paused, as
-- with checkout off. Orders already placed are untouched: they can still be paid, cancelled,
-- handed off to the partner, tracked and marked delivered. Kits, prices and quotes stay.
--
-- MOD-g4bu: report runs per organisation per day (impact_reports.runs_per_organisation_day).
-- Owner, 2026-12-30: exports are made on the phone from a report already shown, so they stay
-- free; what is counted is each run of a foundation's impact report (foundation_impact_cells,
-- migrations 0172, 0182). A quota per organisation, set for the platform, a kind or the
-- organisation; past it the report says to try again tomorrow. Owners looking from the back
-- office are not counted. Kept: one row per organisation and day with a count.

insert into public.module_subs (id, module, feature) values
  ('kit_store.deliveries', 'kit_store', 'store_deliveries');

/** Refuses every new order while deliveries are off; orders already placed carry on. */
create function public.store_deliveries_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.module_sub_on('kit_store.deliveries') then
    raise exception 'ordering kits is paused for now; you can still ask for a quote'
      using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger orders_deliveries_guard before insert on public.orders
  for each row execute function public.store_deliveries_guard();
revoke all on function public.store_deliveries_guard() from public, anon, authenticated;

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('impact_reports.runs_per_organisation_day', 'impact_reports', null, 'quota', 'count',
     'organisation', 'day', 'max', 200, 1, 10000, false,
     array['platform', 'kind', 'organisation'], 'foundation_impact_cells (0573)');

create table public.report_runs (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  day date not null,
  runs int not null default 0 check (runs >= 0),
  primary key (organisation_id, day)
);
alter table public.report_runs enable row level security;
-- No policies: read and written only by foundation_impact_cells below.

create or replace function public.foundation_impact_cells(p_org uuid, p_measure text, p_from date,
  p_to date, p_splits text[] default '{}', p_filters jsonb default '{}')
returns table (cell jsonb, value bigint, suppressed boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Africa/Johannesburg')::date;
begin
  if not public.has_role('owner') and not public.module_on('impact_reports', p_org) then
    raise exception 'Impact reports are not switched on for this foundation' using errcode = '22023';
  end if;
  if not public.has_role('owner') then
    if coalesce((select r.runs from public.report_runs r
                  where r.organisation_id = p_org and r.day = v_day), 0)
       >= public.module_limit_value('impact_reports.runs_per_organisation_day', p_org) then
      raise exception 'This foundation has run its reports for today; try again tomorrow'
        using errcode = '22023';
    end if;
    insert into public.report_runs as r (organisation_id, day, runs) values (p_org, v_day, 1)
    on conflict (organisation_id, day) do update set runs = r.runs + 1;
  end if;
  return query select * from public.foundation_impact_cells_inner(p_org, p_measure, p_from, p_to,
    p_splits, p_filters);
end
$$;
