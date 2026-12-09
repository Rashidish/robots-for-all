-- Community project library PL-a3 (docs/specs/project-library.md §3, PL-1, PL-2, PL-9): what the
-- share screens read. A learner picks one of their hand-ins and its checked photos and program;
-- a maker opens a project again to change it after changes were asked for; the page asks whether
-- sharing is open. Parents approve on Your account (library_awaiting_approval, 0143); the message
-- that tells them, in the inbox and as a buttons-only WhatsApp message, comes with PL-a3b.

/**
 * Whether the signed-in person may share now: learners only while the legal switch is on, and
 * nobody while sharing is paused for them (3 declines in 30 days).
 */
create function public.library_can_share()
returns table (open boolean, learner boolean, paused_until timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_paused timestamptz;
begin
  if v_learner is null and v_adult is null then
    return query select false, false, null::timestamptz;
    return;
  end if;
  v_paused := public.library_paused_until(v_learner, v_adult);
  return query select
    v_paused is null and (v_learner is null or public.legal_switch_on('community_projects_children')),
    v_learner is not null, v_paused;
end
$$;

/**
 * The learner's hand-ins they can share from, newest first: the lesson, the photos whose face
 * check passed (or that were blurred) and the program, when it ran in the simulator.
 */
create function public.my_library_handins()
returns table (id text, lesson text, handed_in_at timestamptz, photos jsonb, code_item uuid)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.context_ref, s.handed_in_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'description', i.description,
                     'shot', i.shot) order by i.position)
                     from public.submission_items i
                    where i.submission_id = s.id and i.type = 'photo' and i.hidden_at is null
                      and i.face_check in ('passed', 'blurred')), '[]'::jsonb),
         (select i.id from public.submission_items i
           where i.submission_id = s.id and i.type = 'code' and i.hidden_at is null and i.runs
           order by i.position limit 1)
    from public.submissions s
   where public.current_learner() is not null and public.current_learner() = any (s.learner_ids)
   order by s.handed_in_at desc
   limit 30
$$;

/** One of the maker's own projects, as the share form needs it to change and share again. */
create function public.my_library_project(p_id text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'submission_id', p.submission_id, 'status', p.status,
           'title', p.title, 'description', p.description, 'difficulty', p.difficulty,
           'phase', p.phase, 'grades', to_jsonb(p.grades), 'machines', to_jsonb(p.machines),
           'electronics', to_jsonb(p.electronics), 'parts', p.parts,
           'safety_notes', to_jsonb(p.safety_notes), 'adult_help', p.adult_help,
           'photo_items', to_jsonb(p.photo_items), 'code_item', p.code_item,
           'credit_name', case when p.owner_adult is not null then p.credit_name end,
           'show_org', p.show_org, 'reasons', to_jsonb(p.reasons),
           'steps', coalesce((select jsonb_agg(jsonb_build_object('body', s.body,
                      'photo_item', s.photo_item) order by s.position)
                      from public.library_steps s where s.project_id = p.id), '[]'::jsonb))
    from public.library_projects p
   where p.id = p_id
     and (p.owner_learner = public.current_learner() or p.owner_adult = public.current_adult())
$$;

revoke all on function public.library_can_share(), public.my_library_handins(),
  public.my_library_project(text) from public, anon;
grant execute on function public.library_can_share(), public.my_library_handins(),
  public.my_library_project(text) to authenticated;
