-- Paths for groups (docs/specs/learn-your-way.md LW-16, step LW-c3): a club leader, a parent with a
-- family group, or a foundation centre picks a learning path (content/paths) for their group
-- instead of a grade, and the group's learners see the path's next lesson first on their page.
-- School classes keep grades (For School). One path id per class; no new personal data.

alter table public.classes
  add column path_id text check (path_id ~ '^[a-z]+(-[a-z]+)*$');

/**
 * Sets (or, with null, clears) the path a class follows. Only the class's own teachers, coaches or
 * family owner, and never for a school class. The site checks the path exists; the database only
 * checks its shape, so a path withdrawn later simply stops showing.
 */
create function public.set_class_path(p_class uuid, p_path text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only the group''s leader can do this' using errcode = '42501';
  end if;
  if exists (select 1 from public.classes c
               join public.organisations o on o.id = c.organisation_id
              where c.id = p_class and o.kind::text = 'school') then
    raise exception 'school classes follow grades' using errcode = '22023';
  end if;
  update public.classes set path_id = nullif(btrim(p_path), '') where id = p_class;
end
$$;
revoke all on function public.set_class_path(uuid, text) from public, anon;
grant execute on function public.set_class_path(uuid, text) to authenticated;

/** For the signed-in learner: the paths their groups follow (none for anyone else). */
create function public.my_group_paths() returns table (path_id text)
language sql stable security definer
set search_path = ''
as $$
  select distinct c.path_id
    from public.class_learners cl
    join public.classes c on c.id = cl.class_id
   where cl.learner_id = public.current_learner()
     and c.path_id is not null
   order by c.path_id;
$$;
revoke all on function public.my_group_paths() from public, anon;
grant execute on function public.my_group_paths() to authenticated;
