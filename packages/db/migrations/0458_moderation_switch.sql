-- Modules MOD-g4ai (docs/specs/modules.md §5.8, Formal assessment): moderation by people (assessment
-- ASM-6c1, migration 0094, and ASM-6c2, migration 0095) is a sub-switch of the formal assessment
-- module in the module register's mirror (migration 0187), with its site switch school_moderation,
-- on (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform, the school's kind of organisation and the school (module_sub_on), like
--     the SA-SAMS sheet (migration 0426).
--   * Off, start_moderation refuses a new school moderation and create_moderator_link refuses a
--     new link for cluster, district or province moderators, in plain words.
--   * Moderations already open can still be marked and signed (so a sign-off waiting on one is not
--     stuck), links already given work until they end or are revoked, teachers still sign off
--     tasks, and nothing is deleted. The AI first moderator is its own module (ai_moderator).
--   * The bodies below are migrations 0094's and 0095's, with the check added; signatures and
--     grants unchanged.

insert into public.module_subs (id, module, feature) values
  ('formal_assessment.moderation', 'formal_assessment', 'school_moderation');

/** The moderator starts a school moderation with the sample they chose (FR-Q2). */
create or replace function public.start_moderation(p_allocation uuid, p_sample uuid[]) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_sample uuid[] := (select array_agg(distinct x) from unnest(p_sample) x);
begin
  if not public.may_moderate(p_allocation) then
    raise exception 'a DH or the principal who doesn''t teach the class moderates it'
      using errcode = '42501';
  end if;
  -- MOD-g4ai: moderation by people, off for this school.
  if not coalesce(public.module_sub_on('formal_assessment.moderation',
      public.allocation_org(p_allocation)), false) then
    raise exception 'starting a new moderation is switched off for now' using errcode = '42501';
  end if;
  if exists (select 1 from public.task_signoffs s where s.allocation_id = p_allocation) then
    raise exception 'already signed off' using errcode = '22023';
  end if;
  if coalesce(cardinality(v_sample), 0) = 0 or exists (select 1 from unnest(v_sample) x
      where not exists (select 1 from public.task_marks m
        where m.allocation_id = p_allocation and m.learner_id = x and m.status is not null)) then
    raise exception 'choose marked learners for the sample' using errcode = '22023';
  end if;
  insert into public.moderations (allocation_id, sample, started_by)
    values (p_allocation, v_sample, public.current_adult())
    returning id into v_id;
  perform public.write_audit('moderation.start', v_id::text, null,
    jsonb_build_object('allocation', p_allocation, 'sample', cardinality(v_sample)), null);
  return v_id;
exception when unique_violation then
  raise exception 'a moderation of this task is already open' using errcode = '22023';
end;
$$;
revoke all on function public.start_moderation(uuid, uuid[]) from public, anon;
grant execute on function public.start_moderation(uuid, uuid[]) to authenticated;

/**
 * The school's DH or principal makes a link for tasks it has moderated and signed off. Returns
 * the secret once; only its hash is kept.
 */
create or replace function public.create_moderator_link(p_org uuid, p_layer text,
  p_allocations uuid[], p_days int, p_note text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_token text := public.random_token() || public.random_token();
  v_staff text := public.my_staff_code();
  v_allocs uuid[] := (select array_agg(distinct x) from unnest(p_allocations) x);
  v_id uuid;
begin
  if not public.legal_switch_on('moderator_links') then
    raise exception 'moderator links are switched off' using errcode = '42501';
  end if;
  if not public.is_smt(p_org) then
    raise exception 'only a DH or the principal gives moderators a link' using errcode = '42501';
  end if;
  -- MOD-g4ai: moderation by people, off for this school.
  if not coalesce(public.module_sub_on('formal_assessment.moderation', p_org), false) then
    raise exception 'making new moderator links is switched off for now' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed' using errcode = '42501'; end if;
  if not public.formal_active(p_org) then
    raise exception 'formal mode is off' using errcode = '22023';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'a link lasts 1 to 30 days' using errcode = '22023';
  end if;
  if coalesce(cardinality(v_allocs), 0) = 0 or exists (select 1 from unnest(v_allocs) x
      where public.allocation_org(x) is distinct from p_org
         or not exists (select 1 from public.task_signoffs s where s.allocation_id = x)) then
    raise exception 'choose tasks of this school that are signed off' using errcode = '22023';
  end if;
  insert into public.moderator_links (organisation_id, layer, allocations, token_hash, note,
      created_by, staff_code, expires_at)
    values (p_org, p_layer, v_allocs, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
      nullif(btrim(coalesce(p_note, '')), ''), public.current_adult(), v_staff,
      now() + make_interval(days => p_days))
    returning id into v_id;
  perform public.write_audit('moderation.link', v_id::text, null,
    jsonb_build_object('layer', p_layer, 'tasks', cardinality(v_allocs), 'days', p_days), null);
  return v_token;
end
$$;
revoke all on function public.create_moderator_link(uuid, text, uuid[], int, text) from public, anon;
grant execute on function public.create_moderator_link(uuid, text, uuid[], int, text)
  to authenticated;
