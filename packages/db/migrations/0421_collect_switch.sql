-- Modules MOD-g4k (docs/specs/modules.md §5.8): Collect mode (submissions §4.2, FR-S8, migrations
-- 0077 and 0086) is a sub-switch of the submissions module in the module register's mirror
-- (migration 0187), with its site switch collect (packages/modules/src/limits.ts SUB_SWITCHES; a
-- test keeps the two the same).
--   * Off for the platform, the school's kind, the school or the class (or the submissions module
--     stopped), a teacher's new Collect hand-ins (collect_hand_in, collect_task) are refused with
--     plain words. Learners still hand in their own work, and paper still counts.
--   * Hand-ins already collected stay, and the same hand-in sent again from the teacher's outbox
--     still answers with its version (the functions return before inserting), so nothing is
--     deleted or lost twice. Files for a hand-in already in go up as before.

insert into public.module_subs (id, module, feature) values
  ('submissions.collect', 'submissions', 'collect');

/** Refuses a new Collect hand-in (one recorded by an adult for a class) while Collect is off. */
create function public.submissions_collect_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if new.submitted_by_adult is null or new.class_id is null then return new; end if;
  select c.organisation_id into v_org from public.classes c where c.id = new.class_id;
  if not public.module_sub_on('submissions.collect', v_org, 'class', new.class_id) then
    raise exception 'Collect mode is switched off for this class' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger submissions_collect_guard before insert on public.submissions
  for each row execute function public.submissions_collect_guard();

revoke all on function public.submissions_collect_guard() from public, anon, authenticated;
