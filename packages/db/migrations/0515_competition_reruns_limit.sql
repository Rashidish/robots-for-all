-- Modules MOD-g4av (docs/specs/modules.md §5.8, Competitions): reruns per hour on the service.
-- When the back office chooses `service` (CPT-2b, migration 0071), the competition service reruns
-- every entry's program after it is recorded, with no limit. It is now a limit in the register,
-- competitions.reruns_per_hour, a rate for the whole platform, set from Modules → Limits.
--   * Counted from the entries the service reran in the last hour (rerun_by = 'service').
--   * At the limit, service_rerun_plan answers `organiser` for that entry, so it waits for the
--     organiser's device (CP-5a) like any entry rerun there; nobody's entry is lost or refused.
--   * The default, 10 000 an hour, is far above anything seen today, so nothing changes until
--     someone sets a value; 0 sends every rerun to the organiser's device.
--   * Nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('competitions.reruns_per_hour', 'competitions', null, 'rate', 'count', 'platform',
    'hour', 'max', 10000, 0, 2147483647, false, array['platform'], 'service_rerun_plan (0071)');

create index competition_entries_service_reruns on public.competition_entries (rerun_at)
  where rerun_by = 'service';

/** Where this entry is rerun: the service's place, unless the service is at its hourly limit. */
create or replace function public.service_rerun_plan(p_competition uuid)
returns table (where_runs text, share numeric, ms int)
language sql stable security definer
set search_path = ''
as $$
  select case
           when public.rerun_where() = 'service'
                and (select count(*) from public.competition_entries e
                      where e.rerun_by = 'service' and e.rerun_at > now() - interval '1 hour')
                    >= public.module_limit_value('competitions.reruns_per_hour')
             then 'organiser'
           else public.rerun_where()
         end,
         c.rerun_share, c.rerun_ms
    from public.competitions c where c.id = p_competition
$$;
revoke all on function public.service_rerun_plan(uuid) from public, anon, authenticated;
grant execute on function public.service_rerun_plan(uuid) to service_role;
