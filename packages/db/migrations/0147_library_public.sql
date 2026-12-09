-- Community project library PL-b1 (docs/specs/project-library.md §3 Find, PL-4, §5, §6): what
-- anyone may read of a published project, signed in or not, and which of its files the files
-- service may serve publicly. Only published projects; learners' projects only while the
-- community_projects_children legal switch is on (switching it off hides them at once). The
-- credit is the nickname (or the adult's chosen name) and the school only when the maker chose to
-- show it and is 13 or older. Never a Learner ID, owner or submission.

/** Whether a project may be shown to the public now. */
create function public.library_is_public(p public.library_projects) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p.status = 'published'
     and (p.owner_adult is not null or public.legal_switch_on('community_projects_children'))
$$;
revoke all on function public.library_is_public(public.library_projects) from public, anon,
  authenticated;

/** The credit line's school or club: only when shown and the maker is 13 or older. */
create function public.library_credit_org(p public.library_projects) returns text
language sql stable security definer
set search_path = ''
as $$
  select o.name from public.organisations o
   where o.id = p.credit_org and p.show_org and not p.under_13
$$;
revoke all on function public.library_credit_org(public.library_projects) from public, anon,
  authenticated;

/** Published projects, newest first, for /projects/ (the page filters and sorts on the phone). */
create function public.library_public_list(p_limit int default 200)
returns table (id text, title text, description text, difficulty int, phase int, grades int[],
  machines text[], electronics text[], parts jsonb, adult_help boolean, photo uuid,
  has_program boolean, credit_name text, credit_org text, published_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.title, p.description, p.difficulty, p.phase, p.grades, p.machines,
         p.electronics, p.parts, p.adult_help, p.photo_items[1], p.code_item is not null,
         p.credit_name, public.library_credit_org(p), p.published_at
    from public.library_projects p
   where public.library_is_public(p)
   order by p.published_at desc
   limit greatest(1, least(coalesce(p_limit, 200), 500))
$$;

/** One published project for its page: words, parts, steps and the ids of its public files. */
create function public.library_public_project(p_id text) returns jsonb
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
                      from public.library_steps s where s.project_id = p.id), '[]'::jsonb))
    from public.library_projects p
   where p.id = p_id and public.library_is_public(p)
$$;

/**
 * The bucket key of one file of a published project, for the files service's public route
 * (service role only): a photo of the project or a step, or its program, still in its hand-in.
 */
create function public.library_public_file(p_project text, p_item uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select si.object_key
    from public.library_projects p
    join public.submission_items si on si.id = p_item and si.submission_id = p.submission_id
   where p.id = p_project and public.library_is_public(p) and si.hidden_at is null
     and si.object_key is not null
     and ((si.type = 'photo' and si.face_check in ('passed', 'blurred')
           and (p_item = any (p.photo_items)
                or exists (select 1 from public.library_steps s
                            where s.project_id = p.id and s.photo_item = p_item)))
          or (si.type = 'code' and p_item = p.code_item))
$$;

revoke all on function public.library_public_list(int), public.library_public_project(text),
  public.library_public_file(text, uuid) from public, anon, authenticated;
grant execute on function public.library_public_list(int), public.library_public_project(text)
  to anon, authenticated;
grant execute on function public.library_public_file(text, uuid) to service_role;
