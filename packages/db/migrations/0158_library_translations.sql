-- Community project library PL-d2 (docs/specs/project-library.md PL-12): a published project's
-- title and description in other languages, through the back office's translation flow. A
-- translator who reads the language writes it (a draft); a reviewer who reads the language
-- publishes it. A translation is of one version of the project: when the maker shares a new
-- version, the old translation stops showing until it is redone. The public page shows the
-- translation while the project is public; the English words stay the project's own.

create table public.library_translations (
  project_id text not null references public.library_projects (id) on delete cascade,
  lang text not null check (lang ~ '^[a-z]{2,3}$' and lang <> 'en'),
  -- The project version these words translate.
  version int not null check (version between 1 and 50),
  title text not null check (length(btrim(title)) between 3 and 80),
  description text not null check (length(btrim(description)) between 10 and 600),
  status text not null default 'draft' check (status in ('draft', 'published')),
  written_by uuid references auth.users (id) on delete set null,
  reviewed_by text,
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  primary key (project_id, lang)
);
alter table public.library_translations enable row level security;
revoke all on public.library_translations from public, anon, authenticated;

/** Who may write this language's words: translators and owners who read it. */
create function public.library_can_translate(p_lang text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (public.has_role('translator') or public.has_role('owner'))
     and public.reads_language(p_lang)
$$;

/** Who may publish this language's words: reviewers and owners who read it. */
create function public.library_can_review_translation(p_lang text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (public.has_role('reviewer') or public.has_role('owner'))
     and public.reads_language(p_lang)
$$;

/**
 * Public projects with their translation in one language, if any: what needs translating (none
 * or stale), waits for review (draft) or is live (published and current).
 */
create function public.library_translation_queue(p_lang text)
returns table (project_id text, title text, description text, version int, t_title text,
  t_description text, t_status text, t_version int, t_reviewed_by text, published_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.library_can_translate(p_lang) or public.library_can_review_translation(p_lang))
  then
    raise exception 'only translators and reviewers who read this language' using errcode = '42501';
  end if;
  return query
    select p.id, p.title, p.description, p.version, t.title, t.description, t.status, t.version,
           t.reviewed_by, p.published_at
      from public.library_projects p
      left join public.library_translations t on t.project_id = p.id and t.lang = p_lang
     where public.library_is_public(p)
     order by (t.status = 'published' and t.version = p.version) nulls first,
              p.published_at desc
     limit 300;
end
$$;

/** Save a translation (a draft until a reviewer publishes it); saving again redrafts it. */
create function public.library_translation_save(p_project text, p_lang text, p_title text,
  p_description text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_project public.library_projects;
begin
  if not public.library_can_translate(p_lang) then
    raise exception 'only translators who read this language' using errcode = '42501';
  end if;
  select * into v_project from public.library_projects where id = p_project;
  if not found or not public.library_is_public(v_project) then
    raise exception 'only published projects are translated' using errcode = '22023';
  end if;
  insert into public.library_translations as t
         (project_id, lang, version, title, description, status, written_by, reviewed_by,
          updated_at, published_at)
  values (p_project, p_lang, v_project.version, btrim(p_title), btrim(p_description), 'draft',
          auth.uid(), null, now(), null)
  on conflict (project_id, lang) do update
     set version = excluded.version, title = excluded.title,
         description = excluded.description, status = 'draft', written_by = auth.uid(),
         reviewed_by = null, updated_at = now(), published_at = null;
  perform public.write_audit('library.translation', p_project || ':' || p_lang, null,
    jsonb_build_object('status', 'draft', 'version', v_project.version), null);
end
$$;

/**
 * Publish a draft translation. It must be of the project's current version, and someone other
 * than its translator reviews it: a second person always checks.
 */
create function public.library_translation_publish(p_project text, p_lang text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_t public.library_translations;
  v_name text;
begin
  if not public.library_can_review_translation(p_lang) then
    raise exception 'only reviewers who read this language' using errcode = '42501';
  end if;
  select * into v_t from public.library_translations
   where project_id = p_project and lang = p_lang for update;
  if not found or v_t.status <> 'draft' then
    raise exception 'there is no draft to publish' using errcode = '22023';
  end if;
  if v_t.version <> (select version from public.library_projects where id = p_project) then
    raise exception 'the maker shared a new version: translate it again' using errcode = '22023';
  end if;
  if v_t.written_by = auth.uid() then
    raise exception 'someone other than the translator reviews it' using errcode = '42501';
  end if;
  select reviewer_name into v_name from public.admin_profiles where user_id = auth.uid();
  if v_name is null then
    raise exception 'choose your public reviewer name first' using errcode = '22023';
  end if;
  update public.library_translations
     set status = 'published', reviewed_by = v_name, published_at = now(), updated_at = now()
   where project_id = p_project and lang = p_lang;
  perform public.write_audit('library.translation', p_project || ':' || p_lang, null,
    jsonb_build_object('status', 'published', 'version', v_t.version), null);
end
$$;

/** Take a translation off the site (back to a draft), e.g. after a mistake is found. */
create function public.library_translation_unpublish(p_project text, p_lang text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.library_can_review_translation(p_lang) then
    raise exception 'only reviewers who read this language' using errcode = '42501';
  end if;
  update public.library_translations
     set status = 'draft', reviewed_by = null, published_at = null, updated_at = now()
   where project_id = p_project and lang = p_lang and status = 'published';
  if not found then
    raise exception 'that translation is not published' using errcode = '22023';
  end if;
  perform public.write_audit('library.translation', p_project || ':' || p_lang, null,
    jsonb_build_object('status', 'draft'), null);
end
$$;

/**
 * Every live translation in one language, for /projects/ and project pages:
 * { "<project id>": { "title": …, "description": … } }. Only public projects and only words of
 * the project's current version.
 */
create function public.library_public_words(p_lang text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(p.id, jsonb_build_object('title', t.title,
           'description', t.description)), '{}'::jsonb)
    from public.library_translations t
    join public.library_projects p on p.id = t.project_id
   where t.lang = p_lang and t.status = 'published' and t.version = p.version
     and public.library_is_public(p)
$$;

revoke all on function public.library_can_translate(text),
  public.library_can_review_translation(text), public.library_translation_queue(text),
  public.library_translation_save(text, text, text, text),
  public.library_translation_publish(text, text),
  public.library_translation_unpublish(text, text), public.library_public_words(text)
  from public, anon;
grant execute on function public.library_can_translate(text),
  public.library_can_review_translation(text), public.library_translation_queue(text),
  public.library_translation_save(text, text, text, text),
  public.library_translation_publish(text, text),
  public.library_translation_unpublish(text, text) to authenticated;
grant execute on function public.library_public_words(text) to anon, authenticated;
