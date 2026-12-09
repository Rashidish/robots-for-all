-- Community project library PL-a4 (docs/specs/project-library.md PL-9): a moderator (or an
-- owner) hides a published project at once from Content → Community projects. It leaves public
-- view as "removed", with the stricter rules kept on it, and the maker is asked to share a new
-- version. Every hide is in the audit log with the reason; the maker sees only "moderator".

create function public.library_moderator_hide(p_project text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('moderator')) then
    raise exception 'only a moderator or an owner hides a project' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'say why it is hidden' using errcode = '22023';
  end if;
  update public.library_projects set status = 'removed', strict_rules = true,
    reasons = array['moderator'], decided_at = now()
   where id = p_project and status in ('published', 'judging');
  if not found then
    raise exception 'only a published or waiting project can be hidden' using errcode = '22023';
  end if;
  perform public.write_audit('library.hide', p_project, null,
    jsonb_build_object('reason', btrim(p_reason)), null);
end
$$;
revoke all on function public.library_moderator_hide(text, text) from public, anon;
grant execute on function public.library_moderator_hide(text, text) to authenticated;
