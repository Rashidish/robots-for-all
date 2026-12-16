-- AI first moderation of marking, the screens (assessment ASM-8b2; spec §6.3). The markbook asks
-- whether AI moderation is open for this task and whether it was asked for; the teacher answers
-- each flagged or sampled learner in a short response before the DH moderates ("the teacher
-- responds, then the DH moderates"). The report gains the response. Still behind the
-- `ai_moderation` legal switch and opt-in B; the teacher's marks are never changed here.

alter table public.mark_ai_reviews
  add column response text check (char_length(response) <= 300),
  add column responded_at timestamptz;

/** Whether AI moderation of marking is open for an allocation, and whether it was asked for. */
create function public.marking_ai_state(p_allocation uuid)
returns table (open boolean, can_ask boolean, requested_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not (public.is_class_staff(a.class_id)
                          or public.is_smt(public.allocation_org(a.id))) then
    raise exception 'only the class''s teacher and the SMT see this' using errcode = '42501';
  end if;
  return query
    select public.ai_moderation_on(public.allocation_org(a.id)),
        public.ai_moderation_on(public.allocation_org(a.id)) and public.is_class_staff(a.class_id),
        (select q.requested_at from public.mark_ai_requests q where q.allocation_id = a.id);
end
$$;

/** The class teacher's response to one learner's first moderation (empty clears it). */
create function public.respond_ai_marking(p_allocation uuid, p_learner uuid, p_response text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  v text := nullif(btrim(coalesce(p_response, '')), '');
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not public.is_class_staff(a.class_id) then
    raise exception 'only the class''s teacher responds' using errcode = '42501';
  end if;
  if not public.ai_moderation_on(public.allocation_org(a.id)) then
    raise exception 'AI moderation is not on for this school' using errcode = '22023';
  end if;
  if char_length(v) > 300 then
    raise exception 'at most 300 characters' using errcode = '22023';
  end if;
  update public.mark_ai_reviews
     set response = v, responded_at = case when v is null then null else now() end
   where allocation_id = a.id and learner_id = p_learner;
  if not found then
    raise exception 'nothing to respond to' using errcode = '22023';
  end if;
  perform public.write_audit('assessment.ai_marking_response', a.id::text, null,
    jsonb_build_object('learner', p_learner, 'cleared', v is null), null);
end
$$;

drop function public.marking_ai_report(uuid);
/** As in migration 0228, with the teacher's response. */
create function public.marking_ai_report(p_allocation uuid)
returns table (learner_id uuid, status public.mark_status, percent double precision,
  flags text[], for_ai boolean, view public.ai_mark_view, ai_percent double precision,
  confidence double precision, note text, reviewed_at timestamptz, in_sample boolean,
  requested_at timestamptz, response text, responded_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  a public.task_allocations;
  q public.mark_ai_requests;
begin
  select * into a from public.task_allocations where id = p_allocation;
  if a.id is null or not (public.is_class_staff(a.class_id)
                          or public.is_smt(public.allocation_org(a.id))) then
    raise exception 'only the class''s teacher and the SMT see this' using errcode = '42501';
  end if;
  if not public.ai_moderation_on(public.allocation_org(a.id)) then return; end if;
  select * into q from public.mark_ai_requests where allocation_id = a.id;
  if q.allocation_id is null then return; end if;
  return query
    with rows as (
      select r.*, m.status as m_status, m.percent as m_percent,
          (cardinality(r.flags) > 0 or r.view = 'unsure'
            or (r.view is not null and r.confidence < 0.6)) as must
        from public.mark_ai_reviews r
        join public.task_marks m on m.allocation_id = r.allocation_id
                                and m.learner_id = r.learner_id
       where r.allocation_id = a.id
    ), banded as (
      select x.*, ntile(3) over (order by x.m_percent nulls first) as band,
          row_number() over (partition by x.must order by md5(x.learner_id::text || a.id::text))
            as rnd
        from rows x
    ), picked as (
      select b.*, row_number() over (partition by b.band order by b.rnd) as in_band,
          count(*) over (partition by b.band) as band_size
        from banded b where not b.must
    )
    select x.learner_id, x.m_status, x.m_percent::double precision, x.flags, x.for_ai, x.view,
        x.ai_percent::double precision, x.confidence::double precision, x.note, x.reviewed_at,
        x.must or exists (select 1 from picked p where p.learner_id = x.learner_id
                            and p.in_band <= greatest(1, ceil(p.band_size / 5.0))),
        q.requested_at, x.response, x.responded_at
      from rows x
     order by x.m_percent nulls first, x.learner_id;
end
$$;

revoke all on function public.marking_ai_state(uuid), public.respond_ai_marking(uuid, uuid, text),
  public.marking_ai_report(uuid) from public, anon;
grant execute on function public.marking_ai_state(uuid), public.respond_ai_marking(uuid, uuid, text),
  public.marking_ai_report(uuid) to authenticated;
