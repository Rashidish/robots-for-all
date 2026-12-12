-- Competitions CPT-8 (competitions spec §4.7, CP-36 to CP-40; event builder EV-32): every kind of
-- competition behind an on/off switch, checked by the server.
--   * The master `competitions` switch, one switch per kind (community and official; simulator
--     challenges, real-robot events and match play; hosted events from event templates
--     other than a format's built-in one), and one
--     per kind of organiser (schools, clubs, families, foundations, event organisers, teachers'
--     class competitions). A competition runs only while every switch it needs is on and its
--     organisation is not switched off on its own (an override with a reason).
--   * Switching off while a competition runs (CP-39): triggers stop new competitions, opening one,
--     entries, teams, judging, scores, matches, heats, awards, appeals and guest registrations.
--     Reads go on (results stay readable, certificates already issued stay valid), nothing is
--     deleted, and switching back on carries on where it stopped. Moderation from the back office,
--     cascades from deleted accounts and guest teams' consent go on while paused.
--   * Every change needs a reason and is in the audit log (CP-40). Everything starts off: the
--     owner switches them on for the live site; the drafts preview can have them on for review.
--   * Sponsors and prizes keep their own switches (CP-32, CP-33); a foundation also needs its
--     licence switch (foundations FO-38, step FO-i).

create table public.competition_switches (
  key text primary key check (key in (
    'competitions', 'community_competitions', 'official_competitions', 'simulator_challenges',
    'real_robot_events', 'match_play', 'hosted_events', 'organiser_school', 'organiser_club',
    'organiser_family', 'organiser_foundation', 'organiser_organiser', 'organiser_classes')),
  is_on boolean not null default false,
  reason text check (char_length(btrim(reason)) between 10 and 300),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.competition_switches enable row level security;
revoke all on public.competition_switches from public, anon, authenticated;
insert into public.competition_switches (key) values
  ('competitions'), ('community_competitions'), ('official_competitions'),
  ('simulator_challenges'), ('real_robot_events'), ('match_play'), ('hosted_events'),
  ('organiser_school'), ('organiser_club'), ('organiser_family'), ('organiser_foundation'),
  ('organiser_organiser'), ('organiser_classes');

/** One organisation switched off on its own (CP-38), with the reason. */
create table public.competition_org_overrides (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 10 and 300),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now()
);
alter table public.competition_org_overrides enable row level security;
revoke all on public.competition_org_overrides from public, anon, authenticated;

/** The switches a competition needs, from what it is and who organises it. */
create function public.competition_needs(p_official boolean, p_format public.competition_format,
  p_template text, p_org uuid, p_class uuid) returns text[]
language sql stable security definer
set search_path = ''
as $$
  select array_remove(array[
    'competitions',
    case when p_official then 'official_competitions' else 'community_competitions' end,
    case when p_format::text in ('sim_challenge', 'season_run', 'maze_day') then 'simulator_challenges'
         when p_format::text in ('robot_timed', 'robot_showcase') then 'real_robot_events'
         when p_format::text = 'robot_match' then 'match_play' end,
    -- Hosted events: a template other than the format's built-in one (every competition links
    -- its format's built-in template, migration 0101).
    case when p_template is not null and p_template is distinct from public.format_template(p_format)
         then 'hosted_events' end,
    case when not p_official and p_org is not null then
      (select 'organiser_' || o.kind::text from public.organisations o where o.id = p_org) end,
    case when not p_official and p_class is not null then 'organiser_classes' end
  ], null)
$$;

/** The first switch that stops a competition, or null when it may run. */
create function public.competition_stopped_by(p_official boolean,
  p_format public.competition_format, p_template text, p_org uuid, p_class uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce(
    (select n from unnest(public.competition_needs(p_official, p_format, p_template, p_org, p_class))
       with ordinality as x (n, i)
      where not coalesce((select s.is_on from public.competition_switches s where s.key = x.n),
                         false)
      order by i limit 1),
    case when not p_official and exists (select 1 from public.competition_org_overrides v
                                          where v.organisation_id = p_org)
         then 'organisation' end)
$$;

/** Is this competition switched on (CP-36 to CP-38)? Anyone may ask, to show a paused notice. */
create function public.competition_running(p_competition uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select public.competition_stopped_by(c.official, c.format, c.template_id,
                     c.organisation_id, c.class_id) is null
                     from public.competitions c where c.id = p_competition), false)
$$;

/** Raises when the competition is switched off (CP-39). */
create function public.competition_switch_check(p_competition uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.competition_running(p_competition) then
    raise exception 'competitions of this kind are switched off for now; results stay readable'
      using errcode = '42501';
  end if;
end
$$;

create function public.competition_switch_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Changes made by a cascade (an account deleted), by the back office (moderation, clearing a
  -- team name) and to guest teams' consent and renewals go on while a competition is paused.
  if tg_op = 'UPDATE' and (pg_trigger_depth() > 1 or public.is_admin()
                           or tg_table_name = 'guest_teams') then
    return new;
  end if;
  perform public.competition_switch_check(new.competition_id);
  return new;
end
$$;

/** New competitions, and opening one, need every switch it needs. */
create function public.competition_switch_guard_competition() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_by text;
begin
  if tg_op = 'UPDATE' and (not (new.status = 'open' and old.status is distinct from 'open')
                           or pg_trigger_depth() > 1) then
    return new;
  end if;
  v_by := public.competition_stopped_by(new.official, new.format, new.template_id,
    new.organisation_id, new.class_id);
  if v_by is not null then
    raise exception 'competitions of this kind are switched off for now (%)', v_by
      using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger competition_switches before insert or update on public.competitions
  for each row execute function public.competition_switch_guard_competition();
do $$
declare
  t text;
begin
  foreach t in array array['competition_entries', 'competition_tickets', 'competition_teams',
    'competition_team_members', 'competition_scores', 'competition_matches',
    'competition_knockout_heats', 'competition_judge_notes', 'competition_interviews',
    'competition_awards', 'competition_special_awards', 'competition_guest_awards',
    'competition_appeals', 'guest_teams']
  loop
    execute format('create trigger competition_switches before insert or update on public.%I '
      'for each row execute function public.competition_switch_guard()', t);
  end loop;
end
$$;

/** Turn one switch on or off, with the reason: owners (CP-40). */
create function public.set_competition_switch(p_key text, p_on boolean, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_was boolean;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner switches competitions' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  select is_on into v_was from public.competition_switches where key = p_key;
  if not found then
    raise exception 'no such switch' using errcode = '22023';
  end if;
  update public.competition_switches
     set is_on = p_on, reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now()
   where key = p_key;
  perform public.write_audit('competitions.switch', 'competition_switch:' || p_key,
    jsonb_build_object('on', v_was), jsonb_build_object('on', p_on), btrim(p_reason));
end
$$;

/** Switch one organisation's competitions off (with a reason) or back on: owners (CP-38). */
create function public.set_competition_org_override(p_org uuid, p_off boolean, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner switches an organisation''s competitions' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organisations where id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  if p_off then
    insert into public.competition_org_overrides (organisation_id, reason, set_by)
    values (p_org, btrim(p_reason), auth.uid())
    on conflict (organisation_id) do update
      set reason = excluded.reason, set_by = excluded.set_by, set_at = now();
  else
    delete from public.competition_org_overrides where organisation_id = p_org;
  end if;
  perform public.write_audit('competitions.organisation_switch', 'organisation:' || p_org, null,
    jsonb_build_object('off', p_off), btrim(p_reason));
end
$$;

/** The switches and the organisations switched off, for the back office (owners). */
create function public.competition_switches_for_back_office()
returns table (key text, is_on boolean, reason text, updated_at timestamptz, running int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees the competition switches' using errcode = '42501';
  end if;
  return query
    select s.key, s.is_on, s.reason, s.updated_at,
           -- Competitions open now that need this switch: what switching it off would pause.
           (select count(*)::int from public.competitions c
             where c.status = 'open' and now() between c.opens_at and c.closes_at
               and s.key = any (public.competition_needs(c.official, c.format, c.template_id,
                 c.organisation_id, c.class_id)))
      from public.competition_switches s
     order by array_position(array['competitions', 'community_competitions',
       'official_competitions', 'simulator_challenges', 'real_robot_events', 'match_play',
       'hosted_events', 'organiser_school', 'organiser_club', 'organiser_family',
       'organiser_foundation', 'organiser_organiser', 'organiser_classes'], s.key);
end
$$;

create function public.competition_org_overrides_for_back_office()
returns table (organisation_id uuid, organisation text, kind text, reason text,
  set_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees the competition switches' using errcode = '42501';
  end if;
  return query
    select v.organisation_id, o.name, o.kind::text, v.reason, v.set_at
      from public.competition_org_overrides v
      join public.organisations o on o.id = v.organisation_id
     order by o.name;
end
$$;

revoke all on function public.competition_needs(boolean, public.competition_format, text, uuid,
    uuid),
  public.competition_stopped_by(boolean, public.competition_format, text, uuid, uuid),
  public.competition_switch_check(uuid), public.competition_switch_guard(),
  public.competition_switch_guard_competition() from public, anon, authenticated;
revoke all on function public.competition_running(uuid),
  public.set_competition_switch(text, boolean, text),
  public.set_competition_org_override(uuid, boolean, text),
  public.competition_switches_for_back_office(),
  public.competition_org_overrides_for_back_office() from public;
grant execute on function public.competition_running(uuid) to anon, authenticated, service_role;
grant execute on function public.set_competition_switch(text, boolean, text),
  public.set_competition_org_override(uuid, boolean, text),
  public.competition_switches_for_back_office(),
  public.competition_org_overrides_for_back_office() to authenticated;
