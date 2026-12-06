-- Event builder EV-c (docs/specs/event-builder.md EV-10 to EV-12, §7): registration for events
-- run from templates. An event keeps the settings it was made with (event_settings: the
-- template's blocks registration, categories and consents, with the organiser's changes), and
-- may take **guest teams**: teams of up to 8 without learner accounts, registered by a signed-in
-- adult coach. Guest members' names and the coach's name arrive already encrypted by the
-- certificate service (ADR-0015); no app role can read them, and the organiser sees them only
-- through that service. Birth years are kept for categories (the oldest member decides) and never
-- shown publicly. Everything about a guest team is deleted 12 months after the event (the
-- organiser can renew once, for another 12 months).
--
-- Legal switch (CLAUDE.md §7): guest-team registration waits for the lawyer
-- (docs/legal/lawyer-review.md §3.2, "Event builder: guest teams and external organisers"). While
-- `guest_teams` is off, no event can take guest teams, no team can register, and no consent or
-- name can be recorded or opened; data already held is still deleted on time.

insert into public.legal_switches (key, about, review_ref) values
  ('guest_teams',
   'Event builder: guest teams without accounts (children''s full names and birth years, school, province, coach name), consents per participant, and external organisers running events from templates (EV-10 to EV-12, EV-30).',
   'Event builder: guest teams and external organisers');

alter table public.competitions
  add column event_settings jsonb not null default '{}'::jsonb
    check (jsonb_typeof(event_settings) = 'object'),
  add column event_year smallint check (event_year between 2020 and 2100),
  add column guest_code text unique check (guest_code ~ '^[A-Z2-9]{10}$');

create table public.guest_teams (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 30),
  category text check (category ~ '^[a-z_]{2,20}$'),
  school text check (char_length(btrim(school)) between 2 and 80),
  province text check (province in ('EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC')),
  robot_name text check (char_length(btrim(robot_name)) between 2 and 30),
  coach_user_id uuid not null references auth.users (id) on delete cascade,
  coach_name_enc bytea,
  key_version smallint not null,
  status text not null default 'waiting'
    check (status in ('waiting', 'approved', 'refused', 'withdrawn')),
  refused_reason text check (char_length(refused_reason) between 3 and 300),
  needs_check boolean not null default false,
  registered_at timestamptz not null default now(),
  delete_after date not null,
  renewed boolean not null default false
);
create unique index guest_teams_name on public.guest_teams (competition_id, lower(btrim(name)));
create index guest_teams_coach on public.guest_teams (coach_user_id);
create index guest_teams_delete on public.guest_teams (delete_after);

create table public.guest_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.guest_teams (id) on delete cascade,
  seat smallint not null check (seat between 1 and 8),
  name_enc bytea,
  birth_year smallint check (birth_year between 1900 and 2100),
  unique (team_id, seat)
);

create table public.guest_consents (
  member_id uuid not null references public.guest_members (id) on delete cascade,
  kind text not null check (kind in
    ('take_part', 'media_organiser', 'media_outside_body', 'results_public', 'names_to_outside_body')),
  version smallint not null check (version between 1 and 999),
  given_by text not null check (given_by in ('participant', 'parent')),
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  primary key (member_id, kind, version)
);

alter table public.guest_teams enable row level security;
alter table public.guest_members enable row level security;
alter table public.guest_consents enable row level security;
revoke all on public.guest_teams, public.guest_members, public.guest_consents
  from public, anon, authenticated;

/** Who runs a competition's event: its organisers, or competition managers for official ones. */
create function public.runs_competition(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.organises_competition(p_id)
      or (public.has_role('competition_manager')
          and exists (select 1 from public.competitions c where c.id = p_id and c.official))
$$;

create function public.guest_switch_check() returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if not public.legal_switch_on('guest_teams') then
    raise exception 'guest teams are not open yet (waiting for the lawyer)' using errcode = '42501';
  end if;
end
$$;

/** A registration code: 10 letters and digits that can't be mistaken for each other. */
create function public.new_guest_code() returns text
language sql volatile
set search_path = ''
as $$
  select string_agg(substr('BCDFGHJKLMNPQRSTVWXZ23456789', 1 + floor(random() * 28)::int, 1), '')
    from generate_series(1, 10)
$$;

/**
 * The organiser stores the event's settings from its template (checked by the site against the
 * block schemas) while it is a draft. Taking guest teams needs the legal switch, and makes a
 * registration code for the coaches' link.
 */
create function public.set_event_settings(p_id uuid, p_settings jsonb, p_year int)
returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_guest boolean := coalesce((p_settings #>> '{registration,guest_teams}')::boolean, false);
  v_code text;
begin
  select * into c from public.competitions where id = p_id;
  if c.id is null or not public.runs_competition(p_id) then
    raise exception 'only this competition''s organisers can change its settings' using errcode = '42501';
  end if;
  if c.status <> 'draft' then
    raise exception 'settings change only while the competition is a draft' using errcode = '22023';
  end if;
  if jsonb_typeof(p_settings) <> 'object' then
    raise exception 'settings are an object of blocks' using errcode = '22023';
  end if;
  if v_guest then
    perform public.guest_switch_check();
    if c.template_id is null then
      raise exception 'guest teams need an event made from a template' using errcode = '22023';
    end if;
    if p_year is null then
      raise exception 'guest teams need the event''s year (for categories)' using errcode = '22023';
    end if;
  end if;
  v_code := case when v_guest then coalesce(c.guest_code, public.new_guest_code()) end;
  update public.competitions
     set event_settings = p_settings, event_year = p_year, guest_code = v_code
   where id = p_id;
  perform public.write_audit('events.settings', 'competition:' || p_id, null,
    jsonb_build_object('guest_teams', v_guest, 'year', p_year), null);
  return v_code;
end
$$;

/**
 * What a coach sees before registering, from the code: the event, its dates, what it asks and
 * its consents. Only while guest teams are open and the event is open for registration.
 */
create function public.guest_event(p_code text)
returns table (id uuid, name text, closes_at timestamptz, event_year smallint, settings jsonb,
  teams int, max_teams int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.guest_switch_check();
  return query
    select c.id, c.name, c.closes_at, c.event_year,
           jsonb_build_object('registration', c.event_settings -> 'registration',
             'categories', c.event_settings -> 'categories',
             'consents', c.event_settings -> 'consents'),
           (select count(*)::int from public.guest_teams g
             where g.competition_id = c.id and g.status in ('waiting', 'approved')),
           (c.event_settings #>> '{registration,max_teams}')::int
      from public.competitions c
     where c.guest_code = upper(btrim(p_code)) and c.status = 'open' and c.hidden_at is null;
end
$$;

/** The category a team falls in: the oldest member's birth year (or age), or null (EV-11). */
create function public.guest_category(p_settings jsonb, p_year int, p_birth_years int[])
returns text
language sql immutable
set search_path = ''
as $$
  select r ->> 'id'
    from jsonb_array_elements(coalesce(p_settings #> '{categories,ranges}', '[]'::jsonb)) r,
         (select min(y) as oldest from unnest(p_birth_years) y) o
   where o.oldest is not null
     and (case when p_settings #>> '{categories,by}' = 'age' then p_year - o.oldest
               else o.oldest end)
         between (r ->> 'from')::int and (r ->> 'to')::int
   limit 1
$$;

/**
 * Registers a guest team (the certificate service only, after encrypting the names; the coach is
 * the signed-in adult it checked). p_team: {name, school?, province?, robot_name?};
 * p_members: [{name_enc?, birth_year?}] in order; names as hex bytea. Returns the team's id.
 */
create function public.register_guest_team(p_coach uuid, p_code text, p_team jsonb,
  p_members jsonb, p_coach_name_enc bytea, p_key_version int)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_reg jsonb;
  v_fields text[];
  v_n int := jsonb_array_length(coalesce(p_members, '[]'::jsonb));
  v_years int[];
  v_category text;
  v_team uuid;
  v_status text;
  m jsonb;
  i int := 0;
begin
  perform public.guest_switch_check();
  select * into c from public.competitions
   where guest_code = upper(btrim(p_code)) and status = 'open' and hidden_at is null;
  if c.id is null then
    raise exception 'this registration link is not open' using errcode = '22023';
  end if;
  v_reg := c.event_settings -> 'registration';
  if not coalesce((v_reg ->> 'guest_teams')::boolean, false) then
    raise exception 'this event doesn''t take guest teams' using errcode = '22023';
  end if;
  if now() > c.closes_at - make_interval(days => coalesce((v_reg ->> 'deadline_days')::int, 0)) then
    raise exception 'registration has closed' using errcode = '22023';
  end if;
  select array_agg(f) into v_fields from jsonb_array_elements_text(v_reg -> 'fields') f;
  if v_n < (v_reg ->> 'team_min')::int or v_n > least((v_reg ->> 'team_max')::int, 8) then
    raise exception 'a team here has % to % members', v_reg ->> 'team_min', v_reg ->> 'team_max'
      using errcode = '22023';
  end if;
  if (select count(*) from public.guest_teams g
       where g.competition_id = c.id and g.status in ('waiting', 'approved'))
     >= (v_reg ->> 'max_teams')::int then
    raise exception 'this event is full' using errcode = '22023';
  end if;
  -- Only the fields the template asks (EV-10): anything else is refused, not ignored.
  for m in select * from jsonb_array_elements(p_members) loop
    if (m ? 'name_enc') <> ('member_names' = any(v_fields))
       or (m ? 'birth_year') <> ('birth_year' = any(v_fields)) then
      raise exception 'each member gives exactly the fields this event asks' using errcode = '22023';
    end if;
  end loop;
  if (p_team ? 'school') <> ('school' = any(v_fields))
     or (p_team ? 'province') <> ('province' = any(v_fields))
     or (p_team ? 'robot_name') <> ('robot_name' = any(v_fields))
     or (p_coach_name_enc is not null) <> ('coach_name' = any(v_fields)) then
    raise exception 'the team gives exactly the fields this event asks' using errcode = '22023';
  end if;
  select array_agg((x ->> 'birth_year')::int) into v_years from jsonb_array_elements(p_members) x;
  if c.event_settings ? 'categories' then
    v_category := public.guest_category(c.event_settings, c.event_year, v_years);
    if v_category is null then
      raise exception 'no category fits this team (its oldest member decides)' using errcode = '22023';
    end if;
  end if;
  v_status := case when coalesce((v_reg ->> 'approval')::boolean, true) then 'waiting' else 'approved' end;
  insert into public.guest_teams (competition_id, name, category, school, province, robot_name,
      coach_user_id, coach_name_enc, key_version, status, needs_check, delete_after)
    values (c.id, btrim(p_team ->> 'name'), v_category, nullif(btrim(p_team ->> 'school'), ''),
      p_team ->> 'province', nullif(btrim(p_team ->> 'robot_name'), ''), p_coach,
      p_coach_name_enc, p_key_version, v_status,
      public.words_flagged(p_team ->> 'name') or public.words_flagged(p_team ->> 'robot_name'),
      (greatest(c.closes_at, now()) + interval '12 months')::date)
    returning id into v_team;
  for m in select * from jsonb_array_elements(p_members) loop
    i := i + 1;
    insert into public.guest_members (team_id, seat, name_enc, birth_year)
      values (v_team, i, decode(m ->> 'name_enc', 'hex'), (m ->> 'birth_year')::int);
  end loop;
  insert into public.audit_log (action, target, after, user_id)
    values ('events.guest_registered', 'competition:' || c.id,
      jsonb_build_object('team', v_team, 'members', v_n), p_coach);
  return v_team;
end
$$;

/** How many (member, consent) pairs a team still needs at the event's wording version. */
create function public.guest_consents_missing(p_team uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int
    from public.guest_teams g
    join public.competitions c on c.id = g.competition_id
    join public.guest_members m on m.team_id = g.id
    cross join lateral jsonb_array_elements_text(
      coalesce(c.event_settings #> '{consents,kinds}', '[]'::jsonb)) k(kind)
   where g.id = p_team and not exists (
     select 1 from public.guest_consents x
      where x.member_id = m.id and x.kind = k.kind
        and x.version = (c.event_settings #>> '{consents,wording_version}')::int)
$$;

/** The coach's own guest teams, with what each still needs (no names: they're encrypted). */
create function public.my_guest_teams()
returns table (id uuid, competition_id uuid, competition text, name text, category text,
  status text, refused_reason text, members int, consents_missing int, delete_after date)
language sql stable security definer
set search_path = ''
as $$
  select g.id, c.id, c.name, g.name, g.category, g.status, g.refused_reason,
         (select count(*)::int from public.guest_members m where m.team_id = g.id),
         public.guest_consents_missing(g.id), g.delete_after
    from public.guest_teams g join public.competitions c on c.id = g.competition_id
   where g.coach_user_id = auth.uid()
   order by g.registered_at desc
$$;

/**
 * The coach records a consent for one member (EV-12): from the participant when they're 18 or
 * over in the event's year, otherwise from a parent. The wording version is the event's.
 */
create function public.record_guest_consent(p_member uuid, p_kind text, p_given_by text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  g public.guest_teams;
  c public.competitions;
  v_year smallint;
  v_version int;
begin
  perform public.guest_switch_check();
  select t.* into g from public.guest_teams t
    join public.guest_members m on m.team_id = t.id where m.id = p_member;
  if g.id is null or g.coach_user_id <> auth.uid() then
    raise exception 'only the team''s coach records its consents' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = g.competition_id;
  if not coalesce((c.event_settings #> '{consents,kinds}') ? p_kind, false) then
    raise exception 'this event doesn''t ask that consent' using errcode = '22023';
  end if;
  select birth_year into v_year from public.guest_members where id = p_member;
  if p_given_by = 'participant' and (v_year is null or c.event_year - v_year < 18) then
    raise exception 'a parent consents for a child' using errcode = '22023';
  end if;
  if p_given_by not in ('participant', 'parent') then
    raise exception 'consent is given by the participant or a parent' using errcode = '22023';
  end if;
  v_version := (c.event_settings #>> '{consents,wording_version}')::int;
  insert into public.guest_consents (member_id, kind, version, given_by, recorded_by)
    values (p_member, p_kind, v_version, p_given_by, auth.uid())
    on conflict (member_id, kind, version) do update
      set given_by = excluded.given_by, recorded_by = excluded.recorded_by, recorded_at = now();
end
$$;

/** The organiser's team list (no names: those come through the certificate service). */
create function public.guest_teams_for(p_competition uuid)
returns table (id uuid, name text, category text, school text, province text, robot_name text,
  status text, needs_check boolean, members int, birth_years smallint[], consents_missing int,
  registered_at timestamptz, delete_after date, renewed boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_competition(p_competition) then
    raise exception 'only this competition''s organisers see its guest teams' using errcode = '42501';
  end if;
  return query
    select g.id, g.name, g.category, g.school, g.province, g.robot_name, g.status, g.needs_check,
           (select count(*)::int from public.guest_members m where m.team_id = g.id),
           (select array_agg(m.birth_year order by m.seat) from public.guest_members m
             where m.team_id = g.id),
           public.guest_consents_missing(g.id), g.registered_at, g.delete_after, g.renewed
      from public.guest_teams g
     where g.competition_id = p_competition
     order by g.category nulls first, g.registered_at;
end
$$;

/** The organiser approves or refuses a waiting team (EV-10: list approval), or the coach withdraws. */
create function public.decide_guest_team(p_team uuid, p_status text, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  g public.guest_teams;
begin
  select * into g from public.guest_teams where id = p_team;
  if g.id is null then
    raise exception 'no such team' using errcode = '22023';
  end if;
  if p_status = 'withdrawn' then
    if g.coach_user_id <> auth.uid() then
      raise exception 'only the team''s coach withdraws it' using errcode = '42501';
    end if;
  elsif p_status in ('approved', 'refused') then
    if not public.runs_competition(g.competition_id) then
      raise exception 'only this competition''s organisers decide on teams' using errcode = '42501';
    end if;
    if p_status = 'refused' and char_length(btrim(coalesce(p_reason, ''))) < 3 then
      raise exception 'say why the team is refused' using errcode = '22023';
    end if;
    if p_status = 'approved' and g.needs_check then
      raise exception 'a moderator checks this team''s name first' using errcode = '22023';
    end if;
  else
    raise exception 'a team is approved, refused or withdrawn' using errcode = '22023';
  end if;
  update public.guest_teams
     set status = p_status,
         refused_reason = case when p_status = 'refused' then btrim(p_reason) end
   where id = p_team;
  perform public.write_audit('events.guest_' || p_status, 'competition:' || g.competition_id,
    jsonb_build_object('status', g.status), jsonb_build_object('team', p_team, 'status', p_status),
    null);
end
$$;

/**
 * The encrypted names for the certificate service to open for the organiser (its screens,
 * badges, certificates and exports; never public). Asked as the organiser; logged every time.
 */
create function public.guest_names(p_competition uuid)
returns table (team_id uuid, member_id uuid, seat smallint, name_enc bytea,
  coach_name_enc bytea, key_version smallint)
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.guest_switch_check();
  if not public.runs_competition(p_competition) then
    raise exception 'only this competition''s organisers see its guest names' using errcode = '42501';
  end if;
  perform public.write_audit('events.guest_names_opened', 'competition:' || p_competition, null,
    null, null);
  return query
    select g.id, m.id, m.seat, m.name_enc, g.coach_name_enc, g.key_version
      from public.guest_teams g join public.guest_members m on m.team_id = g.id
     where g.competition_id = p_competition and g.status <> 'withdrawn'
     order by g.registered_at, m.seat;
end
$$;

/** The organiser keeps the guest teams another 12 months, once (§7: "unless the organiser renews"). */
create function public.renew_guest_teams(p_competition uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  if not public.runs_competition(p_competition) then
    raise exception 'only this competition''s organisers keep its guest teams' using errcode = '42501';
  end if;
  update public.guest_teams
     set delete_after = (delete_after + interval '12 months')::date, renewed = true
   where competition_id = p_competition and not renewed;
  get diagnostics v_n = row_count;
  perform public.write_audit('events.guest_renewed', 'competition:' || p_competition, null,
    jsonb_build_object('teams', v_n), null);
  return v_n;
end
$$;

/** The daily job deletes guest teams (members, names, consents) past their date. A count only. */
create function public.delete_expired_guest_teams() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  delete from public.guest_teams where delete_after < current_date;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

revoke all on function public.runs_competition(uuid), public.guest_switch_check(),
  public.new_guest_code(), public.set_event_settings(uuid, jsonb, int), public.guest_event(text),
  public.guest_category(jsonb, int, int[]),
  public.register_guest_team(uuid, text, jsonb, jsonb, bytea, int), public.my_guest_teams(),
  public.guest_consents_missing(uuid), public.record_guest_consent(uuid, text, text),
  public.guest_teams_for(uuid), public.decide_guest_team(uuid, text, text),
  public.guest_names(uuid), public.renew_guest_teams(uuid), public.delete_expired_guest_teams()
  from public, anon;
grant execute on function public.runs_competition(uuid), public.set_event_settings(uuid, jsonb, int),
  public.guest_event(text), public.my_guest_teams(), public.record_guest_consent(uuid, text, text),
  public.guest_teams_for(uuid), public.decide_guest_team(uuid, text, text),
  public.guest_names(uuid), public.renew_guest_teams(uuid)
  to authenticated;
revoke all on function public.register_guest_team(uuid, text, jsonb, jsonb, bytea, int),
  public.delete_expired_guest_teams(), public.guest_consents_missing(uuid)
  from authenticated;
grant execute on function public.register_guest_team(uuid, text, jsonb, jsonb, bytea, int),
  public.delete_expired_guest_teams() to service_role;
