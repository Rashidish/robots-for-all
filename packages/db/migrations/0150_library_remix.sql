-- Community project library PL-c3 (docs/specs/project-library.md §3 "Remix", PL-7): Make my own
-- version. The remixer copies the program into their own editor (on the phone, nothing here),
-- builds and changes it, and shares it as usual (library_share, 0143: the same judge, parent
-- approval and rules). The share is then marked as a remix of the original, which credits it
-- automatically: a published remix links back to the original, and the original lists its
-- published remixes. Points for a published remix (8 to the original's maker) come with PL-e.

alter table public.library_projects
  add column remix_of text references public.library_projects (id) on delete set null
    check (remix_of is null or remix_of <> id);

/**
 * Marks the caller's own share as a remix of a published project (not their own). Only before
 * it is first published, so a credit can't be moved later; marking it again with the same
 * original is harmless.
 */
create function public.library_mark_remix(p_id text, p_original text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  p public.library_projects;
  o public.library_projects;
begin
  select * into p from public.library_projects where id = p_id for update;
  if p.id is null
     or (v_learner is null and v_adult is null)
     or p.owner_learner is distinct from v_learner or p.owner_adult is distinct from v_adult then
    raise exception 'not your project' using errcode = '42501';
  end if;
  select * into o from public.library_projects where id = p_original;
  if o.id is null or not public.library_is_public(o) then
    raise exception 'no such project to remix' using errcode = 'P0002';
  end if;
  if o.id = p.id or (o.owner_learner is not null and o.owner_learner = v_learner)
     or (o.owner_adult is not null and o.owner_adult = v_adult) then
    raise exception 'a remix is of someone else''s project' using errcode = '22023';
  end if;
  if p.remix_of is not distinct from o.id then
    return;
  end if;
  if p.published_at is not null then
    raise exception 'a published project can''t become a remix' using errcode = '22023';
  end if;
  update public.library_projects set remix_of = o.id where id = p.id;
end
$$;

revoke all on function public.library_mark_remix(text, text) from public, anon;
grant execute on function public.library_mark_remix(text, text) to authenticated;

/** A project's credit as other projects show it: id, title and the maker's credit name. */
create function public.library_credit_of(p public.library_projects) returns jsonb
language sql stable
set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'title', p.title, 'credit_name', p.credit_name)
$$;
revoke all on function public.library_credit_of(public.library_projects) from public, anon,
  authenticated;

/**
 * One published project for its page (as in 0147), plus what it is a remix of (when that is
 * public) and its published remixes, newest first.
 */
create or replace function public.library_public_project(p_id text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'title', p.title, 'description', p.description,
           'difficulty', p.difficulty, 'phase', p.phase, 'grades', to_jsonb(p.grades),
           'machines', to_jsonb(p.machines), 'electronics', to_jsonb(p.electronics),
           'parts', p.parts, 'safety_notes', to_jsonb(p.safety_notes),
           'adult_help', p.adult_help, 'photos', to_jsonb(p.photo_items),
           'program', p.code_item, 'credit_name', p.credit_name,
           'credit_org', public.library_credit_org(p), 'published_at', p.published_at,
           'version', p.version,
           'steps', coalesce((select jsonb_agg(jsonb_build_object('body', s.body,
                      'photo', s.photo_item) order by s.position)
                      from public.library_steps s where s.project_id = p.id), '[]'::jsonb),
           'remix_of', (select public.library_credit_of(o) from public.library_projects o
                         where o.id = p.remix_of and public.library_is_public(o)),
           'remixes', coalesce((select jsonb_agg(public.library_credit_of(r)
                         order by r.published_at desc)
                         from public.library_projects r
                        where r.remix_of = p.id and public.library_is_public(r)), '[]'::jsonb))
    from public.library_projects p
   where p.id = p_id and public.library_is_public(p)
$$;
