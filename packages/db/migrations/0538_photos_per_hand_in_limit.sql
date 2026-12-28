-- Modules MOD-g4bj (docs/specs/modules.md §5.8, Submissions): photo count. A lesson asks for up
-- to 5 photos (its evidence block, ADR-0004). Photos per hand-in is now a limit in the register,
-- submissions.photos_per_hand_in, a size set from Modules → Limits for the platform, a kind of
-- organisation or one school or club, between 1 and 5, default 5, so nothing changes today.
--   * A learner's own lesson hand-ins only. A school's formal task sets its own photos (1 to 5,
--     task_evidence_ok) and its teacher's Collect mode is the teacher's camera, so neither is
--     counted here, as formal work also goes past a full storage quota (FR-S12).
--   * The tightest value of the platform and every school or club of the hand-in (or of the
--     learner, for the phone) applies.
--   * my_photo_rules gives it as max_photos; the phone offers no more photo slots than that and
--     asks for at most that many; the server refuses one more photo in plain words (MOD-26).
--   * Photos already handed in stay; nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('submissions.photos_per_hand_in', 'submissions', null, 'size', 'count', 'organisation', null,
     'max', 5, 1, 5, false, array['platform', 'kind', 'organisation'],
     'lesson evidence photos.max (ADR-0004)');

/** The photos a hand-in may have (MOD-g4bj): the tightest of the platform and these organisations. */
create function public.photos_per_hand_in_for(p_orgs uuid[]) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(5, greatest(1, coalesce(
    (select min(public.module_limit_value('submissions.photos_per_hand_in', o.id))
       from unnest(coalesce(p_orgs, '{}')) o(id) where o.id is not null),
    public.module_limit_value('submissions.photos_per_hand_in'))))::int
$$;
revoke all on function public.photos_per_hand_in_for(uuid[]) from public, anon, authenticated;

/** One more photo past the limit is refused when its upload is asked for (MOD-g4bj). */
create function public.upload_tickets_photo_count_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sub public.submissions;
  v_max int;
begin
  if new.type <> 'photo' or coalesce(new.meta->>'source', '') = 'collect' then return new; end if;
  select * into v_sub from public.submissions s where s.id = new.submission_id;
  if v_sub.id is null or v_sub.context <> 'lesson' then return new; end if;
  v_max := public.photos_per_hand_in_for(array(select public.submission_orgs(new.submission_id)));
  -- A photo sent again to the same place is the same photo, never one more.
  if (select count(distinct t.position) from public.upload_tickets t
       where t.submission_id = new.submission_id and t.type = 'photo'
         and t.position <> new.position) >= v_max then
    raise exception 'photos: at most % in one hand-in', v_max using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function public.upload_tickets_photo_count_guard() from public, anon, authenticated;
create trigger upload_tickets_photo_count_guard before insert on public.upload_tickets
  for each row execute function public.upload_tickets_photo_count_guard();

/** For the phone (MOD-g4bj): the most photos this learner's own lesson hand-ins may have. */
create function public.my_photo_rules()
returns table (max_photos int)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
begin
  if v_learner is null then raise exception 'Sign in as a learner' using errcode = '42501'; end if;
  return query select public.photos_per_hand_in_for(array(
    select distinct c.organisation_id
      from public.class_learners cl join public.classes c on c.id = cl.class_id
     where cl.learner_id = v_learner));
end
$$;
revoke all on function public.my_photo_rules() from public, anon, authenticated;
grant execute on function public.my_photo_rules() to authenticated;
