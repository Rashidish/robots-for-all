-- Foundations FO-i (spec docs/specs/foundations.md §6.9, FO-38 to FO-42): competitions and events
-- for foundations.
--   * Two licence switches, set by an owner from the licence (FO-21) and off by default:
--     `competitions` (community competitions for its own centres and classes, FO-38) and `events`
--     (off, members_only or open: events from published templates, FO-39). An open-event fee can
--     be recorded for the add-on (FO-42); the funding model is parked, so nothing is charged.
--   * The server checks them on every competition a foundation makes or opens, with the
--     `foundations` legal switch and the competition switches (migration 0176, which already asks
--     for `organiser_foundation` and, for events, `hosted_events`). A verified foundation runs
--     events without registering again as an event organiser; members-only competitions and events
--     take entries from its own centres and classes only.
--   * Its branding (FO-4) on its competition and event pages, big screen, sheets, badges and
--     certificates (FO-40), unless an event sets its own.
--   * Competition figures in its impact and performance reports, counts only (FO-41).

alter table public.foundation_licences
  add column competitions boolean not null default false,
  add column events text not null default 'off' check (events in ('off', 'members_only', 'open')),
  add column open_event_fee_zar integer check (open_event_fee_zar between 0 and 1000000);

create or replace function public.foundation_switch_on(p_org uuid, p_switch text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((
    select case p_switch
             when 'private_lessons' then l.private_lessons
             when 'ai_drafting' then l.ai_drafting
             when 'competitions' then l.competitions
             when 'events' then l.events <> 'off'
             when 'open_events' then l.events = 'open'
             else false
           end
      from public.foundation_licences l
     where l.organisation_id = p_org
       and l.starts_on <= current_date
       and (l.ends_on is null or l.ends_on >= current_date)), false)
$$;

/** Set the competition and event switches the licence allows: owners only (FO-38, FO-39, FO-42). */
create function public.set_foundation_event_switches(p_org uuid, p_competitions boolean,
  p_events text, p_open_event_fee_zar integer, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v public.foundation_licences;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets a foundation''s switches' using errcode = '42501';
  end if;
  select * into v from public.foundation_licences where organisation_id = p_org for update;
  if not found then
    raise exception 'record the signed licence first' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'say what in the licence allows this' using errcode = '22023';
  end if;
  if p_events is null or p_events not in ('off', 'members_only', 'open') then
    raise exception 'events are off, members only or open' using errcode = '22023';
  end if;
  update public.foundation_licences
     set competitions = coalesce(p_competitions, false), events = p_events,
         open_event_fee_zar = case when p_events = 'open' then p_open_event_fee_zar end,
         updated_at = now()
   where organisation_id = p_org;
  perform public.write_audit('foundation.event_switches', 'foundation:' || p_org,
    jsonb_build_object('competitions', v.competitions, 'events', v.events,
      'open_event_fee_zar', v.open_event_fee_zar),
    jsonb_build_object('competitions', coalesce(p_competitions, false), 'events', p_events,
      'open_event_fee_zar', case when p_events = 'open' then p_open_event_fee_zar end),
    btrim(p_reason));
end
$$;

/** The back office's list of the competition and event switches per foundation. */
create function public.foundation_event_switches_for_back_office()
returns table (organisation_id uuid, competitions boolean, events text,
  open_event_fee_zar integer)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees foundations'' licences' using errcode = '42501';
  end if;
  return query
    select l.organisation_id, l.competitions, l.events, l.open_event_fee_zar
      from public.foundation_licences l;
end
$$;

-- --- The server's checks ----------------------------------------------------------------------

/**
 * A foundation's competitions and events (FO-38, FO-39): when one is made or opened, or its
 * template or who may enter changes. Members only: its own centres and classes enter.
 */
create function public.foundation_guard_competition() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_events text;
  -- An event: a template other than the format's built-in one (EV-32, migration 0101).
  v_hosted boolean := new.template_id is not null
    and new.template_id is distinct from public.format_template(new.format);
begin
  if new.official or not public.is_foundation_org(new.organisation_id) then
    return new;
  end if;
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    return new;
  end if;
  if tg_op = 'UPDATE'
     and not (new.status = 'open' and old.status is distinct from 'open')
     and (new.template_id, new.template_version, new.entry)
         is not distinct from (old.template_id, old.template_version, old.entry) then
    return new;
  end if;
  if not public.legal_switch_on('foundations') then
    raise exception 'foundation workspaces are not switched on' using errcode = '42501';
  end if;
  if not v_hosted then
    if not public.foundation_switch_on(new.organisation_id, 'competitions') then
      raise exception 'this foundation''s licence doesn''t include competitions'
        using errcode = '42501';
    end if;
    v_events := 'members_only';
  else
    if not public.foundation_switch_on(new.organisation_id, 'events') then
      raise exception 'this foundation''s licence doesn''t include events' using errcode = '42501';
    end if;
    if not exists (select 1 from public.organisations
                    where id = new.organisation_id and verified_at is not null) then
      raise exception 'a foundation runs events once Robots For All has verified it'
        using errcode = '42501';
    end if;
    if (tg_op = 'INSERT' or (new.template_id, new.template_version)
          is distinct from (old.template_id, old.template_version))
       and not exists (select 1 from public.event_templates t
                        where t.id = new.template_id and t.version = new.template_version
                          and t.available) then
      raise exception 'a foundation runs events from a published template' using errcode = '22023';
    end if;
    v_events := case when public.foundation_switch_on(new.organisation_id, 'open_events')
                     then 'open' else 'members_only' end;
  end if;
  if v_events = 'members_only' and new.entry <> 'own' then
    raise exception 'only the foundation''s own centres and classes can enter'
      using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger foundation_guard before insert or update on public.competitions
  for each row execute function public.foundation_guard_competition();

-- --- Branding (FO-40) -------------------------------------------------------------------------

/** The foundation's logo and colour for one of its competitions, or null. */
create function public.foundation_branding_of_competition(p_id uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('logo', b.logo, 'colour', b.colour)
    from public.competitions c
    join public.organisations o on o.id = c.organisation_id and o.kind::text = 'foundation'
    join public.foundation_branding b on b.organisation_id = o.id
   where c.id = p_id and not c.official
     and (b.logo is not null or b.colour is not null)
$$;

create or replace function public.competition_branding_of(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rules jsonb;
  v_found jsonb := public.foundation_branding_of_competition(p_id);
begin
  if not public.can_see_competition(p_id) then
    raise exception 'this competition isn''t shown to you' using errcode = '42501';
  end if;
  v_rules := public.competition_scoring_of(p_id) -> 'branding';
  if v_rules is null and v_found is not null then
    -- A foundation's own branding shows everywhere, with Robots For All smaller (FO-4, FO-40).
    v_rules := jsonb_build_object('on', jsonb_build_array('event_page', 'big_screen', 'badges',
      'sheets', 'certificates'), 'runs_on', true);
  end if;
  if v_rules is null then
    return null;
  end if;
  return jsonb_build_object(
    'on', v_rules -> 'on',
    'runs_on', coalesce((v_rules ->> 'runs_on')::boolean, true),
    'organiser', (select o.name from public.competitions c
                    join public.organisations o on o.id = c.organisation_id where c.id = p_id),
    'organiser_logo', coalesce(b.organiser_logo, v_found ->> 'logo'),
    'outside_name', b.outside_name,
    'outside_logo', b.outside_logo,
    'colour', coalesce(b.colour, v_found ->> 'colour'),
    'can_edit', public.organises_competition(p_id)
      and public.competition_scoring_of(p_id) -> 'branding' is not null
  ) from (select 1) one
    left join public.competition_branding b on b.competition_id = p_id;
end
$$;

create or replace function public.competition_certificate_design(p_award uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_rules jsonb;
  v_design text;
  v_found jsonb;
begin
  select competition_id into v_comp from public.competition_awards where id = p_award;
  if v_comp is null then
    return null;
  end if;
  v_rules := public.competition_scoring_of(v_comp);
  v_found := public.foundation_branding_of_competition(v_comp);
  v_design := coalesce(v_rules -> 'certificates' ->> 'design', 'ours');
  if v_rules -> 'branding' is null and v_found is not null and v_design = 'ours' then
    -- A foundation's certificates carry its branding (FO-4, FO-40).
    v_design := 'branding';
  elsif v_design = 'branding'
     and not coalesce(v_rules -> 'branding' -> 'on' ? 'certificates', false) then
    -- The pack's design needs the pack on certificates; otherwise our design.
    v_design := 'ours';
  end if;
  return jsonb_build_object(
    'design', v_design,
    'taking_part', coalesce((v_rules -> 'certificates' ->> 'taking_part')::boolean, true),
    'places', coalesce((v_rules -> 'certificates' ->> 'places')::boolean, true),
    'awards', coalesce((v_rules -> 'certificates' ->> 'awards')::boolean, true),
    'branding', case when v_design = 'branding' then (
      select jsonb_build_object(
        'organiser', o.name,
        'organiser_logo', coalesce(b.organiser_logo, v_found ->> 'logo'),
        'outside_name', b.outside_name,
        'outside_logo', b.outside_logo,
        'colour', coalesce(b.colour, v_found ->> 'colour'),
        'runs_on', coalesce((v_rules -> 'branding' ->> 'runs_on')::boolean, true))
        from public.competitions c
        left join public.organisations o on o.id = c.organisation_id
        left join public.competition_branding b on b.competition_id = c.id
       where c.id = v_comp)
    end
  );
end
$$;

-- --- Figures in its reports (FO-41) -----------------------------------------------------------

create or replace function public.foundation_report_measures() returns text[]
language sql immutable as $$
  select array['learners_enrolled', 'active_learners', 'badges_awarded', 'learning_gain',
               'submissions', 'teacher_observations', 'work_on_paper', 'work_on_screen',
               'competition_entrants']
$$;

alter function public.foundation_performance_for(uuid, date, date, uuid, uuid)
  rename to foundation_performance_core;

/** The performance report's numbers, with its competitions and events (FO-41), counts only. */
create function public.foundation_performance_for(p_org uuid, p_from date, p_to date,
  p_centre uuid default null, p_programme uuid default null)
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v jsonb := public.foundation_performance_core(p_org, p_from, p_to, p_centre, p_programme);
  v_from timestamptz := p_from::timestamptz;
  v_to timestamptz := (p_to + 1)::timestamptz;
begin
  -- fp_classes and fp_learners are the core's temporary tables, for this report's classes.
  drop table if exists fp_competitions;
  create temporary table fp_competitions on commit drop as
    select c.id, c.template_id is not null
             and c.template_id is distinct from public.format_template(c.format) as hosted
      from public.competitions c
     where c.organisation_id = p_org and not c.official and c.status = 'open'
       and c.opens_at < v_to and c.closes_at >= v_from
       and (p_centre is null and p_programme is null
            or c.class_id in (select k.id from fp_classes k));
  return v || jsonb_build_object('competitions', jsonb_build_object(
    'competitions', (select count(*) from fp_competitions where not hosted),
    'events', (select count(*) from fp_competitions where hosted),
    'entrants', public.foundation_small((select count(distinct l.learner_id)
       from public.competition_learners l
       join fp_learners f on f.learner_id = l.learner_id
      where l.day between p_from and p_to)),
    'certificates', public.foundation_small((select count(*) from public.competition_awards a
       join fp_learners f on f.learner_id = a.learner_id
      where a.revoked_at is null and a.awarded_at >= v_from and a.awarded_at < v_to))));
end
$$;

revoke all on function public.foundation_performance_core(uuid, date, date, uuid, uuid),
  public.foundation_performance_for(uuid, date, date, uuid, uuid),
  public.foundation_guard_competition(),
  public.foundation_branding_of_competition(uuid) from public, anon, authenticated;
revoke all on function public.set_foundation_event_switches(uuid, boolean, text, integer, text),
  public.foundation_event_switches_for_back_office() from public, anon;
grant execute on function public.set_foundation_event_switches(uuid, boolean, text, integer, text),
  public.foundation_event_switches_for_back_office() to authenticated;
