-- Growth engine GE-10 (docs/specs/growth-engine.md §3.4): the pilot tracker. Each pilot interest
-- entry (migration 0428) moves through stages: new, contacted, setting up, live, first impact
-- report, testimonial. Owners only, in the back office (Pilot interest).
--   * A stage change is audited (pilot.stage, the stage before and after, no details of the
--     person) and counts as a contact, so the 12 months (PI-4) start again; the daily job still
--     deletes an entry 12 months after its last contact, whatever its stage.
--   * Mark contacted moves a new entry to contacted (and leaves a later stage as it is).
--   * Counts by stage, kind of organisation and how they heard about us (GE-9, migration 0482):
--     counts only, for the back office.
--   * Public class, like migration 0428: it changes 0428's set_pilot_interest_contacted, and it
--     holds nothing that must stay private (docs/split-classes.json).

alter table public.pilot_interest
  add column stage text not null default 'new'
    check (stage in ('new', 'contacted', 'setting_up', 'live', 'first_report', 'testimonial'));

/** An owner moves an entry to a stage (GE-10). */
create function public.set_pilot_interest_stage(p_id uuid, p_stage text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner moves a pilot along' using errcode = '42501';
  end if;
  if p_stage is null or p_stage not in ('new', 'contacted', 'setting_up', 'live', 'first_report',
      'testimonial') then
    raise exception 'no such stage' using errcode = '22023';
  end if;
  select e.stage into v_before from public.pilot_interest e where e.id = p_id for update;
  if not found then
    raise exception 'no such entry' using errcode = 'P0002';
  end if;
  if v_before = p_stage then
    return;
  end if;
  update public.pilot_interest e
    set stage = p_stage, last_contact_at = now(), contacted_by = auth.uid()
    where e.id = p_id;
  perform public.write_audit('pilot.stage', 'pilot_interest:' || p_id,
    jsonb_build_object('stage', v_before), jsonb_build_object('stage', p_stage), null);
end
$$;
revoke all on function public.set_pilot_interest_stage(uuid, text) from public, anon;
grant execute on function public.set_pilot_interest_stage(uuid, text) to authenticated;

/** An owner records a contact (0428), which also moves a new entry to contacted (GE-10). */
create or replace function public.set_pilot_interest_contacted(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner records a contact' using errcode = '42501';
  end if;
  select e.stage into v_before from public.pilot_interest e where e.id = p_id for update;
  if not found then
    raise exception 'no such entry' using errcode = 'P0002';
  end if;
  update public.pilot_interest e
    set last_contact_at = now(), contacted_by = auth.uid(),
        stage = case when e.stage = 'new' then 'contacted' else e.stage end
    where e.id = p_id;
  perform public.write_audit('pilot.contacted', 'pilot_interest:' || p_id, null, null,
    null);
  if v_before = 'new' then
    perform public.write_audit('pilot.stage', 'pilot_interest:' || p_id,
      jsonb_build_object('stage', 'new'), jsonb_build_object('stage', 'contacted'), null);
  end if;
end
$$;

/** Counts by stage, kind and how they heard about us, for owners (GE-9, GE-10). */
create function public.pilot_interest_counts()
returns table (stage text, kind text, heard text, n int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner reads pilot interest' using errcode = '42501';
  end if;
  return query
    select e.stage, e.kind, e.heard, count(*)::int
      from public.pilot_interest e
     group by e.stage, e.kind, e.heard
     order by 1, 2, 3;
end
$$;
revoke all on function public.pilot_interest_counts() from public, anon;
grant execute on function public.pilot_interest_counts() to authenticated;
