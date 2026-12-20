-- Community project library PL-a3b (docs/specs/project-library.md PL-2): when a child's share
-- waits for a parent, each parent or guardian gets a message: in the in-app inbox, and on their
-- first chosen channel through notify (WhatsApp as a buttons-only template, *Yes, share it* /
-- *Not yet*, once Meta approves the `library_share` template). A WhatsApp button calls the same
-- decision as the account page, and only from the parent's own number.

alter type public.parent_message_kind add value if not exists 'library_share';

-- The project a library_share message is about (no other kind has one).
alter table public.parent_messages
  add column project_id text references public.library_projects (id) on delete cascade;

/** The decision for a given adult (internal): the account page and the WhatsApp buttons. */
create function public.library_parent_decision(p_user uuid, p_project text, p_approve boolean)
returns public.library_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.library_projects;
  v_gate text[];
begin
  select * into v from public.library_projects where id = p_project for update;
  if not found or v.owner_learner is null or p_user is null or not exists (
       select 1 from public.learner_guardians g
        where g.learner_id = v.owner_learner and g.user_id = p_user) then
    raise exception 'not your child''s project' using errcode = '42501';
  end if;
  if v.status <> 'awaiting_parent' then
    raise exception 'this project isn''t waiting for you' using errcode = '22023';
  end if;
  if not coalesce(p_approve, false) then
    perform public.library_close(p_project, 'parent', 'changes_requested', array['parent'], null,
      null, null, null, null);
    return 'changes_requested';
  end if;
  update public.library_projects set parent_approved_at = now(), status = 'judging'
   where id = p_project;
  v_gate := public.library_gate(p_project);
  if cardinality(v_gate) > 0 then
    perform public.library_close(p_project, 'gate', 'changes_requested', v_gate, null, null, null,
      null, null);
    return 'changes_requested';
  end if;
  return 'judging';
end
$$;
revoke all on function public.library_parent_decision(uuid, text, boolean)
  from public, anon, authenticated;

/** A parent approves (sent on to the judge, after the gate checks) or says no. */
create or replace function public.library_parent_decide(p_project text, p_approve boolean)
returns public.library_status
language sql security definer
set search_path = ''
as $$
  select public.library_parent_decision(public.current_adult(), p_project, p_approve)
$$;

/** Each parent of the maker hears that a share waits for them (PL-a3b). */
create function public.library_tell_parents() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.owner_learner is null then return null; end if;
  insert into public.parent_messages (user_id, kind, learner_id, project_id, body, language)
  select g.user_id, 'library_share'::text::public.parent_message_kind, g.learner_id, new.id,
         new.title, 'en'
    from public.learner_guardians g
   where g.learner_id = new.owner_learner;
  return null;
end
$$;
revoke all on function public.library_tell_parents() from public, anon, authenticated;
create trigger library_tell_parents_new
  after insert on public.library_projects
  for each row when (new.status = 'awaiting_parent')
  execute function public.library_tell_parents();
create trigger library_tell_parents_again
  after update of status on public.library_projects
  for each row when (new.status = 'awaiting_parent' and old.status is distinct from 'awaiting_parent')
  execute function public.library_tell_parents();

/**
 * A WhatsApp button on a library_share message (notify only): from the parent's own number, on a
 * project still waiting. Returns 'shared' (sent to the judge), 'not_yet', or 'stale' (already
 * answered, withdrawn or not this number's message), never raising, so notify can say so.
 */
create function public.notify_library_reply(p_message uuid, p_phone text, p_yes boolean)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.parent_messages;
  v_status public.library_status;
begin
  select m.* into v from public.parent_messages m
    join public.parent_settings s on s.user_id = m.user_id
   where m.id = p_message and m.kind = 'library_share' and s.phone = p_phone;
  if v.id is null or v.project_id is null or p_yes is null then return 'stale'; end if;
  if not exists (select 1 from public.library_projects p
                  where p.id = v.project_id and p.status = 'awaiting_parent') then
    return 'stale';
  end if;
  v_status := public.library_parent_decision(v.user_id, v.project_id, p_yes);
  perform public.write_audit('library.parent_whatsapp', v.project_id, null,
    jsonb_build_object('approve', p_yes, 'status', v_status, 'parent', v.user_id), null);
  return case when p_yes then 'shared' else 'not_yet' end;
exception when others then
  return 'stale';
end
$$;
revoke all on function public.notify_library_reply(uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.notify_library_reply(uuid, text, boolean) to service_role;
