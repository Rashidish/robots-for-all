-- Modules MOD-g4aj (docs/specs/modules.md §5.8): photos in a learner's own hand-ins (submissions
-- §3.2, migrations 0072, 0076 and 0084) are a sub-switch of the submissions module in the module
-- register's mirror (migration 0187), with its site switch submission_photos, on (packages/modules/
-- src/limits.ts SUB_SWITCHES; a test keeps the two the same).
--   * Read for the platform, a kind and the learner's school or club (learner_school, migration
--     0049), so a school may take hand-ins without photos.
--   * Off, the hand-in screens of a lesson and a school task ask for no photos (the pages are
--     static), and here a new photo in a lesson's or a school task's hand-in is refused when the
--     files service records it (finish_upload), so its file is removed again by the service.
--   * Only those hand-ins: Collect's photos (source collect, its own sub-switch, migration 0422),
--     remote builds, challenges and event documents keep their photos. Photos already handed in
--     stay, and nothing is deleted.

insert into public.module_subs (id, module, feature) values
  ('submissions.photos', 'submissions', 'submission_photos');

/** Refuses a new photo in a learner's own lesson or school task hand-in while photos are off. */
create function public.submission_photos_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sub public.submissions;
begin
  if new.type <> 'photo' or new.source = 'collect' then return new; end if;
  select * into v_sub from public.submissions s where s.id = new.submission_id;
  if v_sub.context not in ('lesson', 'assignment') then return new; end if;
  if not public.module_sub_on('submissions.photos',
      (select ls.organisation_id from public.learner_school(v_sub.learner_ids[1]) ls)) then
    raise exception 'Photos in hand-ins are switched off' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger submission_photos_guard before insert on public.submission_items
  for each row execute function public.submission_photos_guard();

revoke all on function public.submission_photos_guard() from public, anon, authenticated;
