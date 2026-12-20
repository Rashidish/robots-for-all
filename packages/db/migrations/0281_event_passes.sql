-- Event builder EV-h part 1 (docs/specs/event-builder.md §4.4, EV-33 to EV-35, EV-37): event
-- passes and QR check-in.
--
-- Everyone who takes part has an event pass: a team pass for each event-day team (held by the
-- team's teachers and coaches, or a guest team's coach, so learners never need their own phone)
-- and a staff pass for each organiser and volunteer. A pass holds only a random ID and a secret,
-- never a name. The holder's phone shows a QR code that changes every 10 seconds:
--   rfa-pass:<pass id>.<window>.<mac>   window = whole 10-second steps since 1970
-- and the printed backup (from the confirmation message) a fixed one:
--   rfa-pass:<pass id>.p.<mac>
-- where mac is the first 12 bytes of HMAC-SHA256(secret, '<pass id>.<window or p>'), base64url.
--
-- The desk phone (a volunteer with the scorekeeper role, who checks teams in) downloads the
-- event's pass secrets while it has signal, checks codes without signal (EV-37) and sends its
-- scans when back online; the database checks every code again. A pass is good once a day: a
-- second arrival the same day is recorded and flagged, also when two offline desks' scans meet.
-- A team pass checks the team in (EV-35), with the members ticked present; a guest team only once
-- every member's consents are recorded (EV-30).
--
-- Self check-in (EV-34): the desk screen shows a code that changes every 30 seconds:
--   rfa-desk:<competition id>.<window30>.<mac>
-- The holder scans it with their own phone, which needs a connection, so a photographed code
-- is useless half a minute later.
--
-- Threat notes: the desk phone holds the event's pass secrets for the day (in its browser
-- storage), so a desk phone could make passes; only scorekeepers and organisers get them, every
-- download is in the audit log, and the organiser can cancel a pass (a new one is made). Passes
-- hold no names. Scans hold who scanned and when, and are deleted with the competition.

/** HMAC-SHA256 (RFC 2104), as WebCrypto computes it on the phones. */
create function public.hmac_sha256(p_key bytea, p_msg bytea) returns bytea
language plpgsql immutable strict
set search_path = ''
as $$
declare
  k bytea := case when length(p_key) > 64 then sha256(p_key) else p_key end;
  i bytea;
  o bytea;
begin
  k := k || decode(repeat('00', 64 - length(k)), 'hex');
  i := k;
  o := k;
  for n in 0..63 loop
    i := set_byte(i, n, get_byte(k, n) # 54);
    o := set_byte(o, n, get_byte(k, n) # 92);
  end loop;
  return sha256(o || sha256(i || p_msg));
end
$$;

/** A code's mac: the first 12 bytes of the HMAC, base64url without padding (16 characters). */
create function public.pass_mac(p_secret bytea, p_text text) returns text
language sql immutable strict
set search_path = ''
as $$
  select translate(encode(substring(public.hmac_sha256(p_secret, convert_to(p_text, 'UTF8'))
                                    from 1 for 12), 'base64'), '+/', '-_')
$$;

create function public.random_secret() returns bytea
language sql volatile
set search_path = ''
as $$ select decode(public.random_token() || public.random_token(), 'hex') $$;

/** The venue's day for "good once a day". */
create function public.venue_day(p_at timestamptz) returns date
language sql immutable
set search_path = ''
as $$ select (p_at at time zone 'Africa/Johannesburg')::date $$;

create table public.event_passes (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  kind text not null check (kind in ('team', 'staff')),
  team_id uuid references public.competition_teams (id) on delete cascade,
  user_id uuid references auth.users (id) on delete cascade,
  secret bytea not null default public.random_secret(),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'team') = (team_id is not null)),
  check ((kind = 'staff') = (user_id is not null))
);
create unique index event_passes_team on public.event_passes (team_id) where cancelled_at is null;
create unique index event_passes_staff on public.event_passes (competition_id, user_id)
  where cancelled_at is null;
create index event_passes_competition on public.event_passes (competition_id);
alter table public.event_passes enable row level security;
revoke all on public.event_passes from public, anon, authenticated;

create table public.event_pass_scans (
  id uuid primary key default gen_random_uuid(),
  pass_id uuid not null references public.event_passes (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  day date not null,
  at timestamptz not null,
  direction text not null check (direction in ('in', 'out')),
  method text not null check (method in ('scan', 'print', 'self')),
  by_user uuid references auth.users (id) on delete set null,
  -- A team pass: the members ticked present (class teams) or how many came (guest teams).
  present uuid[],
  present_count smallint check (present_count between 0 and 8),
  flagged boolean not null default false,
  synced_at timestamptz not null default now()
);
create index event_pass_scans_pass on public.event_pass_scans (pass_id, day);
create index event_pass_scans_competition on public.event_pass_scans (competition_id, day);
alter table public.event_pass_scans enable row level security;
revoke all on public.event_pass_scans from public, anon, authenticated;

create table public.event_desks (
  competition_id uuid primary key references public.competitions (id) on delete cascade,
  secret bytea not null default public.random_secret()
);
alter table public.event_desks enable row level security;
revoke all on public.event_desks from public, anon, authenticated;

/** May the signed-in adult hold this team's pass (its teachers and coaches, or a guest coach)? */
create function public.holds_team_pass(p_team uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.competition_teams t
      left join public.guest_teams g on g.id = t.guest_team_id
     where t.id = p_team
       and ((t.class_id is not null and public.is_class_staff(t.class_id))
            or (g.id is not null and g.status = 'approved'
                and g.coach_user_id = public.current_adult()))
  )
$$;

/** May the signed-in adult run the check-in desk (EV-34: the scorekeeper role, or an organiser)? */
create function public.runs_check_in(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.runs_event_day(p_id) and public.current_adult() is not null
     and (public.confirms_results(p_id) or public.volunteer_may(p_id, 'scorekeeper'))
$$;

/** Makes the passes an event needs: one per team, one per organiser seen and per volunteer. */
create function public.ensure_event_passes(p_id uuid) returns void
language sql volatile security definer
set search_path = ''
as $$
  insert into public.event_passes (competition_id, kind, team_id)
  select t.competition_id, 'team', t.id from public.competition_teams t
   where t.competition_id = p_id
     and not exists (select 1 from public.event_passes p
                      where p.team_id = t.id and p.cancelled_at is null)
  on conflict do nothing;
  insert into public.event_passes (competition_id, kind, user_id)
  select j.competition_id, 'staff', j.user_id from public.competition_judges j
   where j.competition_id = p_id
     and not exists (select 1 from public.event_passes p
                      where p.competition_id = p_id and p.user_id = j.user_id
                        and p.cancelled_at is null)
  on conflict do nothing;
$$;

create function public.pass_json(p public.event_passes) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'pass', p.id, 'competition', p.competition_id, 'kind', p.kind,
    'team', p.team_id,
    'team_name', (select t.name from public.competition_teams t where t.id = p.team_id),
    'roles', case when p.kind = 'staff' then
      coalesce((select to_jsonb(j.roles) from public.competition_judges j
                 where j.competition_id = p.competition_id and j.user_id = p.user_id),
               '["organiser"]'::jsonb) end,
    'secret', translate(encode(p.secret, 'base64'), '+/', '-_'))
$$;

/**
 * The signed-in adult's event passes (EV-33): a staff pass for each open event-day event they
 * organise or volunteer at, and the pass of each team they teach or coach there. Made when first
 * asked for. The secret lets the phone show the changing code without signal.
 */
create function public.my_event_passes() returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  c record;
  v_out jsonb := '[]';
  p public.event_passes;
begin
  for c in select x.id, x.name from public.competitions x
            where x.event_day and x.status = 'open' and x.hidden_at is null
            order by x.name loop
    if public.can_judge(c.id) or public.confirms_results(c.id) then
      select * into p from public.event_passes
       where competition_id = c.id and user_id = v_user and cancelled_at is null;
      if p.id is null then
        insert into public.event_passes (competition_id, kind, user_id)
        values (c.id, 'staff', v_user) returning * into p;
      end if;
      v_out := v_out || jsonb_build_array(public.pass_json(p) || jsonb_build_object('title', c.name));
    end if;
    perform public.ensure_event_passes(c.id);
    for p in select e.* from public.event_passes e
               join public.competition_teams t on t.id = e.team_id
              where e.competition_id = c.id and e.cancelled_at is null
                and public.holds_team_pass(t.id)
              order by lower(t.name) loop
      v_out := v_out || jsonb_build_array(public.pass_json(p) || jsonb_build_object('title', c.name));
    end loop;
  end loop;
  return v_out;
end
$$;

/**
 * The check-in desk's keys (EV-37): every live pass of the event with its secret and whether it
 * has arrived today, so the desk checks codes without signal. Audited.
 */
create function public.event_pass_keys(p_id uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_out jsonb;
begin
  if not public.runs_check_in(p_id) then
    raise exception 'only the check-in desk gets the event''s passes' using errcode = '42501';
  end if;
  perform public.ensure_event_passes(p_id);
  select coalesce(jsonb_agg(public.pass_json(p) || jsonb_build_object(
           'arrived', exists (select 1 from public.event_pass_scans s
                               where s.pass_id = p.id and s.direction = 'in'
                                 and s.day = public.venue_day(now())))
           order by p.kind, p.created_at), '[]')
    into v_out
    from public.event_passes p
   where p.competition_id = p_id and p.cancelled_at is null;
  perform public.write_audit('passes.keys', 'competition:' || p_id, null,
    jsonb_build_object('passes', jsonb_array_length(v_out)), null);
  return v_out;
end
$$;

/** Which pass does a code name, and is it genuine? Null when not (or not near p_at). */
create function public.pass_from_code(p_code text, p_at timestamptz) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  m text[] := regexp_match(coalesce(p_code, ''),
    '^rfa-pass:([0-9a-f-]{36})\.(p|[0-9]{1,12})\.([A-Za-z0-9_-]{16})$');
  p public.event_passes;
begin
  if m is null then return null; end if;
  select * into p from public.event_passes where id = m[1]::uuid;
  if p.id is null or p.cancelled_at is not null then return null; end if;
  if public.pass_mac(p.secret, m[1] || '.' || m[2]) <> m[3] then return null; end if;
  if m[2] <> 'p' and abs(m[2]::bigint * 10 - extract(epoch from p_at)) > 60 then return null; end if;
  return jsonb_build_object('pass', p.id, 'competition', p.competition_id, 'kind', p.kind,
    'team', p.team_id, 'method', case when m[2] = 'p' then 'print' else 'scan' end);
end
$$;

/**
 * Volunteer checks (0056): a team arriving by its own pass at self check-in (EV-34) is checked
 * in by the pass, not by a volunteer, so the scorekeeper check steps aside for that one update.
 */
create or replace function public.volunteer_check() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_role text := tg_argv[0];
  v_comp uuid;
begin
  if tg_table_name = 'competition_teams' then
    v_comp := new.competition_id;
    if v_role = 'scorekeeper' and (new.checked_in is not distinct from old.checked_in
                                   or current_setting('rfa.pass_arrival', true) = 'on') then
      return new;
    end if;
    if v_role = 'inspector' and new.inspection is not distinct from old.inspection
       and new.inspection_checks is not distinct from old.inspection_checks then
      return new;
    end if;
  elsif tg_table_name = 'competition_matches' then
    v_comp := new.competition_id;
    if new.scored_at is not distinct from old.scored_at then
      return new; -- the draw moving a winner on, not a referee's result
    end if;
  else
    v_comp := new.competition_id;
  end if;
  if tg_table_name = 'competition_scores' then
    -- A timed run may be entered by a judge or a scorekeeper; a showcase only by a judge.
    if public.volunteer_may(v_comp, 'judge')
       or (new.rubric is null and public.volunteer_may(v_comp, 'scorekeeper')) then
      return new;
    end if;
  elsif public.volunteer_may(v_comp, v_role) then
    return new;
  end if;
  raise exception 'finish the % training for this role first (or ask the organiser for the role)',
    v_role using errcode = '42501';
end
$$;

/** A team arrives by its pass: checked in, a guest team only with every consent recorded. */
create function public.pass_arrive_team(p_team uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare t public.competition_teams;
begin
  select * into t from public.competition_teams where id = p_team;
  if t.guest_team_id is not null and public.guest_consents_missing(t.guest_team_id) > 0 then
    return 'consents';
  end if;
  if t.checked_in is null or t.checked_in = 'absent' then
    perform set_config('rfa.pass_arrival', 'on', true);
    update public.competition_teams set checked_in = 'here', checked_in_at = now() where id = p_team;
    perform set_config('rfa.pass_arrival', '', true);
  end if;
  return null;
end
$$;

/** Records one arrival or leaving; returns whether it was flagged (a second arrival today). */
create function public.record_pass_scan(p_pass uuid, p_at timestamptz, p_direction text,
  p_method text, p_present uuid[], p_present_count int) returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  p public.event_passes;
  v_day date := public.venue_day(p_at);
  v_flag boolean;
begin
  select * into p from public.event_passes where id = p_pass;
  v_flag := p_direction = 'in' and exists (
    select 1 from public.event_pass_scans s
     where s.pass_id = p_pass and s.direction = 'in' and s.day = v_day);
  insert into public.event_pass_scans (pass_id, competition_id, day, at, direction, method,
    by_user, present, present_count, flagged)
  values (p_pass, p.competition_id, v_day, p_at, p_direction, p_method, public.current_adult(),
    p_present, p_present_count, v_flag);
  return v_flag;
end
$$;

/**
 * The desk sends its scans (EV-34, EV-37): each { code, at, direction ('in' or 'out'),
 * present (learner ids ticked, team passes), present_count (guest teams) }. Every code is checked
 * again; at most 200 at a time. Returns one result per scan, in order: { ok, pass, flagged,
 * reason } with reason 'code' (not genuine, cancelled, too old or another event's) or 'consents'.
 */
create function public.record_pass_scans(p_id uuid, p_scans jsonb) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s jsonb;
  v_at timestamptz;
  v_dir text;
  v jsonb;
  v_present uuid[];
  v_reason text;
  v_out jsonb := '[]';
begin
  if not public.runs_check_in(p_id) then
    raise exception 'only the check-in desk records scans' using errcode = '42501';
  end if;
  if jsonb_typeof(p_scans) <> 'array' or jsonb_array_length(p_scans) > 200 then
    raise exception 'send at most 200 scans at a time' using errcode = '22023';
  end if;
  for s in select * from jsonb_array_elements(p_scans) loop
    begin
      v_at := (s ->> 'at')::timestamptz;
    exception when others then
      v_at := null;
    end;
    v_dir := coalesce(s ->> 'direction', 'in');
    v := case when v_at is null or v_at > now() + interval '5 minutes'
                or v_at < now() - interval '2 days' or v_dir not in ('in', 'out') then null
              else public.pass_from_code(s ->> 'code', v_at) end;
    if v is null or (v ->> 'competition')::uuid <> p_id then
      v_out := v_out || jsonb_build_array(jsonb_build_object('ok', false, 'reason', 'code'));
      continue;
    end if;
    v_reason := null;
    v_present := null;
    if v ->> 'kind' = 'team' then
      select array_agg(m.learner_id) into v_present
        from public.competition_team_members m
       where m.team_id = (v ->> 'team')::uuid
         and m.learner_id::text in (select jsonb_array_elements_text(
                                      coalesce(s -> 'present', '[]'::jsonb)));
      if v_dir = 'in' then v_reason := public.pass_arrive_team((v ->> 'team')::uuid); end if;
    end if;
    if v_reason is not null then
      v_out := v_out || jsonb_build_array(jsonb_build_object('ok', false, 'pass', v -> 'pass',
        'reason', v_reason));
      continue;
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('ok', true, 'pass', v -> 'pass',
      'flagged', public.record_pass_scan((v ->> 'pass')::uuid, v_at, v_dir, v ->> 'method',
        v_present, case when v ->> 'kind' = 'team' and s ? 'present_count'
          then least(greatest((s ->> 'present_count')::int, 0), 8) end)));
  end loop;
  return v_out;
end
$$;

/** The desk screen's secret for self check-in (EV-34); the screen makes the changing code. */
create function public.event_desk_key(p_id uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare v bytea;
begin
  if not public.runs_check_in(p_id) then
    raise exception 'only the check-in desk shows the self check-in code' using errcode = '42501';
  end if;
  insert into public.event_desks (competition_id) values (p_id) on conflict do nothing;
  select secret into v from public.event_desks where competition_id = p_id;
  return translate(encode(v, 'base64'), '+/', '-_');
end
$$;

/**
 * Self check-in (EV-34): the holder of a pass scans the desk screen's code with their phone. The
 * code must be this half-minute's or the one before. Returns { flagged } or raises.
 */
create function public.self_check_in(p_pass uuid, p_desk_code text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  p public.event_passes;
  m text[] := regexp_match(coalesce(p_desk_code, ''),
    '^rfa-desk:([0-9a-f-]{36})\.([0-9]{1,12})\.([A-Za-z0-9_-]{16})$');
  v_secret bytea;
  v_reason text;
begin
  perform public.require_adult();
  select * into p from public.event_passes where id = p_pass and cancelled_at is null;
  if p.id is null or not (case when p.kind = 'staff' then p.user_id = public.current_adult()
                               else public.holds_team_pass(p.team_id) end) then
    raise exception 'this isn''t your pass' using errcode = '42501';
  end if;
  select secret into v_secret from public.event_desks where competition_id = p.competition_id;
  if m is null or m[1]::uuid <> p.competition_id or v_secret is null
     or public.pass_mac(v_secret, m[1] || '.' || m[2]) <> m[3]
     or floor(extract(epoch from now()) / 30) - m[2]::bigint not between 0 and 1 then
    raise exception 'scan the code on the desk screen again' using errcode = '22023';
  end if;
  if not exists (select 1 from public.competitions c
                  where c.id = p.competition_id and c.event_day and c.status = 'open') then
    raise exception 'check-in isn''t open for this event' using errcode = '22023';
  end if;
  if p.kind = 'team' then
    v_reason := public.pass_arrive_team(p.team_id);
    if v_reason = 'consents' then
      raise exception 'every member''s consents are recorded before the team takes part'
        using errcode = '22023';
    end if;
  end if;
  return jsonb_build_object('flagged',
    public.record_pass_scan(p.id, now(), 'in', 'self', null, null));
end
$$;

/** The organiser cancels a pass (lost phone, a pass shared); a new one is made when next asked. */
create function public.cancel_event_pass(p_pass uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  select competition_id into v_comp from public.event_passes where id = p_pass;
  if v_comp is null or not public.confirms_results(v_comp) then
    raise exception 'only the organiser cancels passes' using errcode = '42501';
  end if;
  update public.event_passes set cancelled_at = now() where id = p_pass and cancelled_at is null;
  perform public.write_audit('passes.cancel', 'event_pass:' || p_pass, null, null, null);
end
$$;

revoke all on function public.hmac_sha256(bytea, bytea), public.pass_mac(bytea, text),
  public.random_secret(), public.venue_day(timestamptz), public.holds_team_pass(uuid),
  public.runs_check_in(uuid), public.ensure_event_passes(uuid),
  public.pass_json(public.event_passes), public.my_event_passes(), public.event_pass_keys(uuid),
  public.pass_from_code(text, timestamptz), public.pass_arrive_team(uuid),
  public.record_pass_scan(uuid, timestamptz, text, text, uuid[], int),
  public.record_pass_scans(uuid, jsonb), public.event_desk_key(uuid),
  public.self_check_in(uuid, text), public.cancel_event_pass(uuid)
  from public, anon;
grant execute on function public.my_event_passes(), public.event_pass_keys(uuid),
  public.record_pass_scans(uuid, jsonb), public.event_desk_key(uuid),
  public.self_check_in(uuid, text), public.cancel_event_pass(uuid), public.runs_check_in(uuid)
  to authenticated;
