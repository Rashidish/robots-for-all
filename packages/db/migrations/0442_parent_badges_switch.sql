-- Modules MOD-g4aa (docs/specs/modules.md §5.8): parent badges (parent engagement PE-18, PE-18a;
-- migrations 0067 and 0216) are a sub-switch of the parent engagement module in the module
-- register's mirror (migration 0187), site switch parent_badges, on (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same). Read for the platform, since a parent's badges
-- belong to the parent, not to one school.
--
-- Off, no new parent badge is awarded and so no badge note reaches the parent's inbox; the account
-- page shows only the badges already earned. Nothing is deleted: earned badges stay on the
-- parent's account and the child's page, can still be printed, and shares follow badge_sharing.
-- What the parent does meanwhile (We did it, Home builder ticks, Showcase answers) is still kept,
-- so the next award run after the switch is on again gives any badge earned while it was off.

insert into public.module_subs (id, module, feature) values
  ('parent_engagement.parent_badges', 'parent_engagement', 'parent_badges');

/** Skips a new award while parent badges are off (award_parent_badges then sends no note). */
create function public.parent_badges_award_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.module_sub_on('parent_engagement.parent_badges') then
    return null;
  end if;
  return new;
end
$$;
create trigger parent_badge_awards_switch before insert on public.parent_badge_awards
  for each row execute function public.parent_badges_award_guard();
revoke all on function public.parent_badges_award_guard() from public, anon, authenticated;
