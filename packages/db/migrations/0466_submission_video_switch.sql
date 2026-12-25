-- Modules MOD-g4al (docs/specs/modules.md §5.8, Submissions): short video hand-ins (submissions
-- §3.3, SUB-6a, migrations 0233 to 0235) are a sub-switch of the submissions module in the module
-- register's mirror (migration 0187), with its site switch submission_video, on (packages/modules/
-- src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform, a kind and every school or club the hand-in belongs to (the same
--     schools video_org_settings is read for), so a whole kind of organisation can go without
--     video in one step.
--   * On top of what was there: the `video` legal switch, the platform's video settings, a
--     school's own video setting and the parent's consent all still apply. Switching this on never
--     skips any of them.
--   * Off, the phone is told video isn't allowed (my_video_rules, video_rules), so the record
--     button goes and photos are asked for instead (spec §3.3), and begin_video_upload refuses a
--     new clip ("video: not on"). Clips already handed in stay, and nothing is deleted.
--   * The bodies below are migration 0233's video_on and 0234's my_video_rules with the check
--     added; signatures and grants unchanged.

insert into public.module_subs (id, module, feature) values
  ('submissions.video', 'submissions', 'submission_video');

/** May videos be handed in here: the legal switch, the platform switch and every school's own. */
create or replace function public.video_on(p_submission text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.legal_switch_on('video')
    and (select v.enabled from public.video_settings v)
    and not exists (select 1 from public.video_org_settings o
                     where not o.enabled
                       and o.organisation_id in (select public.submission_orgs(p_submission)))
    -- MOD-g4al: the sub-switch, for the platform and for every school or club of the hand-in.
    and coalesce(public.module_sub_on('submissions.video'), false)
    and not exists (select 1 from public.submission_orgs(p_submission) so(id)
                     where so.id is not null
                       and not coalesce(public.module_sub_on('submissions.video', so.id), false))
$$;

create or replace function public.my_video_rules(p_allocation uuid default null)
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
      -- MOD-g4al: the sub-switch, for the platform and for each of the learner's schools.
      and coalesce(public.module_sub_on('submissions.video'), false)
      and not exists (select 1 from unnest(coalesce(v_orgs, '{}')) o(id)
                       where o.id is not null
                         and not coalesce(public.module_sub_on('submissions.video', o.id), false))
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
