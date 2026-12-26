-- Growth engine GE-c (docs/specs/growth-engine.md GE-9, GE-10; owner 2026-12-25): the pilot
-- tracker, on top of the pilot interest page (migration 0428).
--   * How you heard about us (GE-9): an optional choice on the /pilot/ form (a talk, an event,
--     LinkedIn, the newsletter, a friend, other). Counts only: no tracking links or URL tags, and
--     nothing about it is read from the request.
--   * Stages (GE-10): each entry moves through new, contacted, setting up, live, first impact
--     report and testimonial, set by an owner in the back office (Pilot interest). Every change is
--     audited (pilot.stage, the stages before and after, no details). A stage change is a contact,
--     so it starts the 12 months again (PI-4); Mark contacted moves a new entry to contacted.
--   * Counts by stage and kind every night (pilot_stage, a snapshot of today), and how people
--     heard by kind (pilot_heard, on the day sent). Stage names in the counts use hyphens
--     (setting-up, first-report), as stats_daily items do.

alter table public.pilot_interest
  add column heard text
    check (heard is null or heard in ('talk', 'event', 'linkedin', 'newsletter', 'friend', 'other')),
  add column stage text not null default 'new'
    check (stage in ('new', 'contacted', 'setting_up', 'live', 'first_report', 'testimonial'));

/** Entries already contacted start at contacted. */
update public.pilot_interest set stage = 'contacted' where contacted_by is not null;

drop function public.submit_pilot_interest(text, text, text, text, text, text, text, text, text,
  text);

/**
 * Sends the pilot form (0428), with the optional How you heard about us (p_heard, null when not
 * chosen). Raises when the switch is off or a limit is hit; a filled honeypot (p_website) returns
 * as if sent and keeps nothing.
 */
create function public.submit_pilot_interest(
  p_name text, p_organisation text, p_role text, p_email text, p_kind text, p_pilot text,
  p_province text, p_country text, p_consent_version text, p_website text default '',
  p_heard text default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_area jsonb := public.request_area();
  v_key text;
  v_hour timestamptz := date_trunc('hour', now());
  v_n int;
begin
  if not public.legal_switch_on('pilot_interest') then
    raise exception 'pilot interest is not open' using errcode = '42501';
  end if;
  if btrim(coalesce(p_website, '')) <> '' then
    return;
  end if;
  if (select count(*) from public.pilot_interest e
      where e.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'too many sent just now: try again later' using errcode = '54000';
  end if;
  if (select count(*) from public.pilot_interest e
      where e.email = v_email and e.created_at > now() - interval '1 day') >= 3 then
    raise exception 'too many sent from this email today' using errcode = '54000';
  end if;
  if v_area is not null then
    v_key := concat_ws('|', v_area ->> 'country', v_area ->> 'region', v_area ->> 'city');
    delete from public.pilot_interest_areas a where a.hour < now() - interval '1 day';
    insert into public.pilot_interest_areas as a (area, hour, n) values (v_key, v_hour, 1)
      on conflict (area, hour) do update set n = a.n + 1
      returning a.n into v_n;
    if v_n > 10 then
      raise exception 'too many sent from this area just now: try again later'
        using errcode = '54000';
    end if;
  end if;
  insert into public.pilot_interest
    (name, organisation, role, email, kind, pilot, province, country, consent_version, heard)
  values (btrim(p_name), btrim(p_organisation), btrim(p_role), v_email, p_kind, p_pilot,
    p_province,
    case when p_province = 'outside' then nullif(btrim(coalesce(p_country, '')), '') end,
    p_consent_version, nullif(btrim(coalesce(p_heard, '')), ''));
end
$$;
revoke all on function public.submit_pilot_interest(text, text, text, text, text, text, text,
  text, text, text, text) from public;
grant execute on function public.submit_pilot_interest(text, text, text, text, text, text, text,
  text, text, text, text) to anon, authenticated;

/** An owner records a contact (0428), which starts the 12 months again; a new entry moves on. */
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

/**
 * An owner moves an entry to a stage (GE-10). Audited with the stages only; a change counts as a
 * contact, so the 12 months start again. Setting the stage it is already at changes nothing.
 */
create function public.set_pilot_interest_stage(p_id uuid, p_stage text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets a pilot stage' using errcode = '42501';
  end if;
  if p_stage is null or p_stage not in
      ('new', 'contacted', 'setting_up', 'live', 'first_report', 'testimonial') then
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

/**
 * Impact reporting (PI-5, GE-9, GE-10): pilot_interest as in 0428; pilot_heard by the day sent,
 * kind (Kind) and how they heard (Item), answered entries only; pilot_stage today by kind (Kind)
 * and stage (Item), a snapshot rebuilt each night. Counts only.
 */
create or replace function public.build_pilot_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_n int;
  v_m int;
  v_s int;
begin
  delete from public.stats_daily where day >= v_from and measure = 'pilot_interest';
  insert into public.stats_daily as s (day, measure, kind, item, province, user_type, value)
  select e.created_at::date, 'pilot_interest', e.kind, e.pilot,
         case e.province
           when 'EC' then 'Eastern Cape' when 'FS' then 'Free State' when 'GP' then 'Gauteng'
           when 'KZN' then 'KwaZulu-Natal' when 'LP' then 'Limpopo' when 'MP' then 'Mpumalanga'
           when 'NC' then 'Northern Cape' when 'NW' then 'North West' when 'WC' then 'Western Cape'
         end,
         'adult', count(*)
    from public.pilot_interest e
   where e.created_at >= v_from
   group by 1, 3, 4, 5
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;

  delete from public.stats_daily where day >= v_from and measure = 'pilot_heard';
  insert into public.stats_daily as s (day, measure, kind, item, user_type, value)
  select e.created_at::date, 'pilot_heard', e.kind, e.heard, 'adult', count(*)
    from public.pilot_interest e
   where e.created_at >= v_from and e.heard is not null
   group by 1, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_m = row_count;

  delete from public.stats_daily where day = current_date and measure = 'pilot_stage';
  insert into public.stats_daily (day, measure, kind, item, user_type, value)
  select current_date, 'pilot_stage', e.kind, replace(e.stage, '_', '-'), 'adult', count(*)
    from public.pilot_interest e
   group by 3, 4;
  get diagnostics v_s = row_count;
  return v_n + v_m + v_s;
end
$$;
revoke all on function public.build_pilot_stats() from public, anon, authenticated;
grant execute on function public.build_pilot_stats() to service_role;
