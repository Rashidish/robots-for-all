-- A solved Try it challenge handed in (machines spec TI-14, TI-c2c2; submissions spec §3): a
-- learner hands in a challenge a teacher, coach or parent set for one of their classes (migration
-- 0210). The evidence is one small JSON file through the files service: the machine, its slider
-- values, the target, the stars and how many changes it took. The teacher opens it as a drawing
-- of the machine at those settings (the snapshot), with the class's other hand-ins. Nothing
-- else: no photo, no words, no name.

alter type public.submission_context add value if not exists 'challenge';

-- The enum's new value can't be used in this transaction, so the check compares its text.
alter table public.submissions drop constraint submissions_context_ref_check;
alter table public.submissions add constraint submissions_context_ref_check check (
  case when allocation_id is not null then context_ref = allocation_id::text
       when context::text = 'challenge'
         then context_ref ~ '^[a-z]+(_[a-z]+)*$' and length(context_ref) <= 30
       else context_ref ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$' end);

/**
 * Hands in a solved challenge set for one of the learner's classes: the submission now, its one
 * file afterwards through the files service. Idempotent by id; each hand-in of the same
 * challenge is a new version.
 */
create function public.hand_in_challenge(p_id text, p_challenge text, p_recorded_at timestamptz)
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_version int;
begin
  if v_learner is null then raise exception 'Sign in as a learner to hand in work'; end if;
  if not public.has_consent(v_learner, 'record') then
    raise exception 'A parent has not agreed to keep this learner''s work';
  end if;
  select version into v_version from public.submissions where id = p_id;
  if found then return v_version; end if;
  if not exists (select 1 from public.class_challenge_sets s
      join public.class_learners cl on cl.class_id = s.class_id
     where cl.learner_id = v_learner and s.challenge_id = p_challenge) then
    raise exception 'This challenge isn''t set for you';
  end if;
  if p_recorded_at > now() + interval '5 minutes' then
    raise exception 'The phone''s clock is ahead';
  end if;
  select coalesce(max(s.version), 0) + 1 into v_version from public.submissions s
    where s.context::text = 'challenge' and s.context_ref = p_challenge
      and v_learner = any (s.learner_ids);
  insert into public.submissions (id, context, context_ref, learner_ids, submitted_by_learner,
      version, files_expected, recorded_at)
    values (p_id, 'challenge', p_challenge, array[v_learner], v_learner, v_version, 1,
      p_recorded_at);
  return v_version;
end;
$$;
revoke all on function public.hand_in_challenge(text, text, timestamptz) from public, anon;
grant execute on function public.hand_in_challenge(text, text, timestamptz) to authenticated;

-- The project library shares lesson work only: a challenge hand-in has no photos or program.
create or replace function public.my_library_handins()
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
     and s.context::text <> 'challenge'
   order by s.handed_in_at desc
   limit 30
$$;
