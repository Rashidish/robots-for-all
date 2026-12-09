-- Community project library PL-a2 (spec docs/specs/project-library.md PL-19): the files the AI
-- judge may read. The helper service gets a share's photos and program from the files service
-- (the only holder of the evidence bucket) for one run only: the files service asks here which
-- files belong to a run taken in the last 15 minutes, and serves nothing else.

/** The photo and program files of a run still being judged (the files service, service role). */
create function public.library_run_keys(p_run uuid) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select si.object_key
    from public.library_runs r
    join public.library_projects p on p.id = r.project_id and p.version = r.version
                                  and p.status = 'judging'
    join public.submission_items si on si.submission_id = p.submission_id
                                   and (si.id = any (p.photo_items) or si.id = p.code_item)
   where r.id = p_run and r.taken_at > now() - interval '15 minutes'
     and si.object_key is not null and si.hidden_at is null
$$;
revoke all on function public.library_run_keys(uuid) from public, anon, authenticated;
grant execute on function public.library_run_keys(uuid) to service_role;
