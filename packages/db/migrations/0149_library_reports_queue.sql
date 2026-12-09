-- Community project library PL-c2 (docs/specs/project-library.md §4b "After publishing", PL-9,
-- PL-21): reports in the back office. A report (library_report, 0143) already hides a project at
-- once and sends it back to the judge under the strict rules; three keep it hidden. Nothing there
-- shows in the decision log until the judge looks again, so moderators get the reported projects
-- here: how many reports of each kind and when, never who reported (only a hash is kept).

/** Reported projects, most recently reported first: owners and moderators only. */
create function public.library_reports_queue(p_limit int default 100)
returns table (project_id text, title text, status public.library_status, reports jsonb,
  total int, last_reported_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('moderator')) then
    raise exception 'only a moderator or an owner sees reports' using errcode = '42501';
  end if;
  return query
  select p.id, p.title, p.status,
         (select jsonb_object_agg(c.reason, c.n) from (
            select r2.reason, count(*)::int as n from public.library_reports r2
             where r2.project_id = p.id group by r2.reason) c),
         count(r.*)::int, max(r.reported_at)
    from public.library_projects p
    join public.library_reports r on r.project_id = p.id
   group by p.id
   order by max(r.reported_at) desc
   limit greatest(1, least(coalesce(p_limit, 100), 500));
end
$$;

revoke all on function public.library_reports_queue(int) from public, anon;
grant execute on function public.library_reports_queue(int) to authenticated;
