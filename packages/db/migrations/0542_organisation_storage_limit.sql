-- Modules MOD-g4bi (docs/specs/modules.md §5.8, Submissions): storage per organisation. Each
-- learner already has 50 MB for hand-ins (learner_quota, FR-S12, migration 0072). A school or
-- club's storage is now also a limit in the register, set from Modules → Limits for the platform,
-- a kind of organisation or one organisation:
--   * submissions.storage_per_organisation, in bytes (a size: what is stored, with no window), 0 to 1 TB, default 1 TB, so nothing changes
--     today.
--   * Counted as the bytes stored for the learners of the school or club (learner_quota.used_bytes
--     of every learner in one of its classes), so a file deleted frees its space again.
--   * The learner's school or club is learner_school (migration 0049). A learner with none (a
--     family's or a personal learner) is never limited here (CLAUDE.md §2.6: learners and families
--     on their own are never limited); their own 50 MB stays.
--   * Formal work (a school task, allocation_id set) always goes through, as with the learner's own
--     quota (FR-S12), so assessment evidence is never refused.
--   * Past it, a new upload or video ticket is refused with a quota message, which the files
--     service already answers as storage full (507); the phone says the school's storage is full.
--     Files already stored stay, and nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('submissions.storage_per_organisation', 'submissions', null, 'size', 'bytes',
     'organisation', null, 'max', 1099511627776, 0, 1099511627776, false,
     array['platform', 'kind', 'organisation'], 'begin_upload (0084), begin_video_upload (0541)');

/** Bytes stored for the learners of one school or club (MOD-g4bi). */
create function public.organisation_stored_bytes(p_org uuid) returns bigint
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum(q.used_bytes), 0)::bigint
    from public.learner_quota q
   where exists (select 1 from public.class_learners cl
                   join public.classes k on k.id = cl.class_id
                  where cl.learner_id = q.learner_id and k.organisation_id = p_org)
$$;
revoke all on function public.organisation_stored_bytes(uuid) from public, anon, authenticated;

/** Refuses a new file past the school or club's storage, except formal work (MOD-g4bi). */
create function public.organisation_storage_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_limit bigint;
begin
  if exists (select 1 from public.submissions s
              where s.id = new.submission_id and s.allocation_id is not null) then
    return new;
  end if;
  select ls.organisation_id into v_org from public.learner_school(new.learner_id) ls;
  if v_org is null then return new; end if;
  v_limit := least(1099511627776, greatest(0,
    public.module_limit_value('submissions.storage_per_organisation', v_org)));
  if public.organisation_stored_bytes(v_org) + new.bytes > v_limit then
    raise exception 'quota: the school''s storage is full' using errcode = 'P0001';
  end if;
  return new;
end
$$;
revoke all on function public.organisation_storage_guard() from public, anon, authenticated;

create trigger organisation_storage_guard before insert on public.upload_tickets
  for each row execute function public.organisation_storage_guard();
create trigger organisation_storage_guard before insert on public.video_tickets
  for each row execute function public.organisation_storage_guard();
