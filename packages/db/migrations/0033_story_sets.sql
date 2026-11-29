-- Junior stories sets (junior-stories spec S-5, step 5): a teacher or coach sets stories for a
-- class; a parent for their family group (a family group is a class too, with its guardians as
-- staff). Stored on the class, never on a child: only story ids, the scene for a story that has
-- a choice, who set them and when. Learners see their classes' sets first, under "Set for you".

create table public.class_story_sets (
  class_id uuid not null references public.classes (id) on delete cascade,
  story_id text not null check (story_id ~ '^[a-z]+(-[a-z]+)*$' and length(story_id) <= 40),
  scene text check (scene in ('bush', 'garden', 'city', 'neighbourhood', 'classroom', 'village')),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now(),
  primary key (class_id, story_id)
);

alter table public.class_story_sets enable row level security;
create policy class_story_sets_staff_read on public.class_story_sets for select to authenticated
  using (public.is_class_staff(class_id));
revoke all on public.class_story_sets from public, anon, authenticated;
grant select on public.class_story_sets to authenticated;

/**
 * Replaces a class's set stories: p_stories is a list of {"story": id, "scene": scene or null}.
 * The class's teachers and coaches, or a family group's guardians, only.
 */
create function public.set_class_stories(p_class uuid, p_stories jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.is_class_staff(p_class) then
    raise exception 'only this class''s teachers, coaches or guardians can set stories'
      using errcode = '42501';
  end if;
  if jsonb_typeof(p_stories) <> 'array' or jsonb_array_length(p_stories) > 20 then
    raise exception 'a list of at most 20 stories' using errcode = '22023';
  end if;
  delete from public.class_story_sets where class_id = p_class;
  insert into public.class_story_sets (class_id, story_id, scene, set_by)
  select p_class, e ->> 'story', nullif(e ->> 'scene', ''), v_user
    from jsonb_array_elements(p_stories) e;
end
$$;

/** For a learner's own session: the stories set for any of their classes. */
create function public.my_story_sets()
returns table (story_id text, scene text)
language plpgsql stable security definer
set search_path = ''
as $$
declare v uuid := public.current_learner();
begin
  return query
    select distinct on (s.story_id) s.story_id, s.scene
      from public.class_story_sets s
      join public.class_learners cl on cl.class_id = s.class_id
     where v is not null and cl.learner_id = v
     order by s.story_id, s.set_at desc;
end
$$;

revoke all on function public.set_class_stories(uuid, jsonb), public.my_story_sets()
  from public, anon;
grant execute on function public.set_class_stories(uuid, jsonb), public.my_story_sets()
  to authenticated;
