-- Modules MOD-g3 (spec docs/specs/modules.md §5.7, MOD-29): the emergency stop. An owner stops a
-- module everywhere in one step, with a reason: its platform switch goes off at once (MOD-8), the
-- stop is shown on the back-office home until it is lifted, and the switch can't be put back on
-- around it. Lifting the stop puts the switch back as it was before. Both are in the audit log.
-- Sub-switches get their stop with MOD-g4, once services read them per level.

create table public.module_emergency_stops (
  module text primary key references public.modules (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 10 and 300),
  was_on boolean not null,
  stopped_at timestamptz not null default now(),
  stopped_by uuid references auth.users (id) on delete set null
);
alter table public.module_emergency_stops enable row level security;
revoke all on public.module_emergency_stops from public, anon, authenticated;

-- set_module_switch again (from 0179): it can't switch a stopped module back on.
create or replace function public.set_module_switch(p_module text, p_on boolean, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.modules;
  v_before boolean;
begin
  perform public.module_owner_check(p_reason);
  select * into v from public.modules where id = p_module;
  if v.id is null then raise exception 'no such module' using errcode = '22023'; end if;
  v_before := public.module_platform_on(v.id);
  -- A stopped module stays off until its stop is lifted (MOD-29).
  if p_on and exists (select 1 from public.module_emergency_stops s where s.module = v.id) then
    raise exception 'lift the emergency stop first' using errcode = '22023';
  end if;
  if v.competition_switch is not null then
    update public.competition_switches
       set is_on = p_on, reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now()
     where key = v.competition_switch;
  else
    update public.module_switches
       set is_on = p_on, reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now()
     where module = v.id;
  end if;
  perform public.write_audit('modules.platform', 'module:' || v.id,
    jsonb_build_object('on', v_before), jsonb_build_object('on', p_on), btrim(p_reason));
end
$$;

/** Stop a module everywhere at once (MOD-29). */
create function public.emergency_stop_module(p_module text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_on boolean;
begin
  perform public.module_owner_check(p_reason);
  if not exists (select 1 from public.modules where id = p_module) then
    raise exception 'no such module' using errcode = '22023';
  end if;
  if exists (select 1 from public.module_emergency_stops where module = p_module) then
    raise exception 'this module is already stopped' using errcode = '22023';
  end if;
  v_on := public.module_platform_on(p_module);
  insert into public.module_emergency_stops (module, reason, was_on, stopped_by)
    values (p_module, btrim(p_reason), v_on, auth.uid());
  if v_on then
    perform public.set_module_switch(p_module, false, left('Emergency stop: ' || btrim(p_reason), 300));
  end if;
  perform public.write_audit('modules.emergency_stop', 'module:' || p_module,
    jsonb_build_object('on', v_on), jsonb_build_object('on', false), btrim(p_reason));
end
$$;

/** Lift the stop: the platform switch goes back to what it was before (MOD-29). */
create function public.lift_emergency_stop(p_module text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare s public.module_emergency_stops;
begin
  perform public.module_owner_check(p_reason);
  delete from public.module_emergency_stops where module = p_module returning * into s;
  if s.module is null then
    raise exception 'this module isn''t stopped' using errcode = '22023';
  end if;
  if s.was_on then
    perform public.set_module_switch(p_module, true, left('Emergency stop lifted: ' || btrim(p_reason), 300));
  end if;
  perform public.write_audit('modules.emergency_lift', 'module:' || p_module,
    jsonb_build_object('on', false), jsonb_build_object('on', s.was_on), btrim(p_reason));
end
$$;

/** The stops in force, for the back-office home and Modules (owners). */
create function public.module_emergency_stops_list()
returns table (module text, reason text, stopped_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  return query select s.module, s.reason, s.stopped_at from public.module_emergency_stops s
                order by s.stopped_at;
end
$$;

revoke all on function public.emergency_stop_module(text, text), public.lift_emergency_stop(text, text),
  public.module_emergency_stops_list() from public, anon;
grant execute on function public.emergency_stop_module(text, text), public.lift_emergency_stop(text, text),
  public.module_emergency_stops_list() to authenticated;
