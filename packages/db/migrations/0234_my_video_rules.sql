-- Video hand-ins on the phone (submissions §3.3, SUB-6b2a): before the learner records, the phone
-- asks whether a clip may be handed in here and whether sound must stay off. The same checks as
-- begin_video_upload, worked out from the learner's classes (and the school task's) because the
-- hand-in doesn't exist yet. The files service still checks every clip.

create function public.my_video_rules(p_allocation uuid default null)
returns table (allowed boolean, sound_locked boolean, label_test boolean, max_clips int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  a public.task_allocations;
  e jsonb;
  v_orgs uuid[];
begin
  if v_learner is null then raise exception 'Sign in as a learner' using errcode = '42501'; end if;
  select array_agg(distinct c.organisation_id) into v_orgs
    from public.class_learners cl join public.classes c on c.id = cl.class_id
   where cl.learner_id = v_learner;
  if p_allocation is not null then
    select * into a from public.task_allocations where id = p_allocation;
    if a.id is null or not public.allocation_has(a, v_learner) then
      raise exception 'This task isn''t yours' using errcode = '42501';
    end if;
    e := public.allocation_evidence(a, v_learner);
    v_orgs := array_append(coalesce(v_orgs, '{}'), public.allocation_org(a.id));
  end if;
  return query select
    public.legal_switch_on('video')
      and (select v.enabled from public.video_settings v)
      and not exists (select 1 from public.video_org_settings o
                       where not o.enabled and o.organisation_id = any (coalesce(v_orgs, '{}')))
      and public.has_video_consent(v_learner)
      and (p_allocation is null or e ? 'video'),
    (select v.force_sound_off from public.video_settings v)
      or exists (select 1 from public.video_org_settings o
                  where o.force_sound_off and o.organisation_id = any (coalesce(v_orgs, '{}')))
      or coalesce(e->'video'->>'sound', '') = 'off',
    (select v.label_test from public.video_settings v),
    case when p_allocation is null then 1
         else least(greatest(coalesce((e->'video'->>'max')::int, 1), 1), 2) end;
end
$$;
revoke all on function public.my_video_rules(uuid) from public, anon, authenticated;
grant execute on function public.my_video_rules(uuid) to authenticated;
