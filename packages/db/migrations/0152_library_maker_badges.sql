-- Community project library PL-c4b (docs/specs/project-library.md PL-8): the Featured Maker badge
-- (content/badges/featured-maker.json, audience "maker"). Earned once a maker's project is on a
-- month's featured shelf (library_featured, migration 0151), by learners and adults alike, and kept
-- if they later withdraw the project; not when a moderator removed it. Only the maker reads it.

/** The caller's featured projects, newest first: each is a Featured Maker badge. */
create function public.my_library_badges()
returns table (badge text, project_id text, title text, month date)
language sql stable security definer
set search_path = ''
as $$
  select 'featured-maker', p.id, p.title, f.month
    from public.library_featured f
    join public.library_projects p on p.id = f.project_id
   where (p.owner_learner = public.current_learner() or p.owner_adult = public.current_adult())
     and p.status <> 'removed'
     and f.month <= now()::date
   order by f.month desc, p.id
$$;
revoke all on function public.my_library_badges() from public, anon;
grant execute on function public.my_library_badges() to authenticated;
