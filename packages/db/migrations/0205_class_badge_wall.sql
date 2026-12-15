-- Badge wall BW-c1 (spec docs/specs/badge-wall.md BW-5, BW-11): the class wall in the teacher's
-- console can be switched off for one class by its teachers and coaches or the organisation's
-- admin. The wall itself is worked out on the teacher's phone from the class's badge awards, which
-- staff can already read; it shows counts per badge, never who has not earned one (BW-8). The
-- learners' own walls are not affected.

alter table public.classes add column badge_wall_off boolean not null default false;

/** Switches the class badge wall off or on for one class (BW-11). */
create function public.set_class_badge_wall(p_class uuid, p_off boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  perform public.require_adult();
  select organisation_id into v_org from public.classes where id = p_class;
  if v_org is null or not (public.is_class_staff(p_class) or public.is_org_staff(v_org, true)) then
    raise exception 'only the class''s teachers and coaches or the organisation''s admin can change that'
      using errcode = '42501';
  end if;
  update public.classes set badge_wall_off = p_off where id = p_class;
end
$$;

revoke all on function public.set_class_badge_wall(uuid, boolean) from public, anon;
grant execute on function public.set_class_badge_wall(uuid, boolean) to authenticated;
