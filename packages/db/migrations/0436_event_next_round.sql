-- Event builder EV-SF, fourth part (EV-SF-d1; docs/specs/event-builder.md EV-86, EV-90; owner
-- 2026-12-23): levels that feed the next one, a shopping-list block with its own module (EV-50)
-- and price item (EV-47; free until the owner sets a price, never priced on our own or class
-- events, EV-48).
--
-- EV-90: an event is a round of a series (school, then district, then regional). The earlier
--   round's organiser makes a one-time next-round code and gives it to the next round's
--   organiser, who links their event with it; each earlier round feeds one next round, a next
--   round can be fed by many (every school's fair feeds the district's). The next round's
--   organiser chooses who goes through: every project at or above a medal band, or the top N per
--   category, from the earlier round's final marks (EV-88), once its results are published. They
--   invite the chosen projects; each class team's teacher accepts or declines. Accepting enters
--   the same team (the members still in the class, its name) and its project (name and about) in
--   the next round, so nothing is entered twice; the team's category follows its grades, as on
--   every event. The next round's terms and entry rules apply as for any team (save_competition_
--   team). Organisers of different rounds can be different organisations, each verified.
--   The project's documents and guest teams carry forward in EV-SF-d2, with each family's
--   consent (a question for the planning chat in docs/next.md).
-- Threat notes:
--   * Only an event's organiser (confirms_results) makes or uses a code, sets the rule and
--     invites, and only while the module is on in its own event; both events' organisations are
--     verified (or the event is our own). Codes are one-time and can be cancelled; either side
--     can unlink. Every step is audited.
--   * The next round's organiser sees only the projects chosen: the project's name, category,
--     band (and place within its category unless the earlier round shows bands only) and the
--     school's name; never marks, judges' scores or learners. Only the class's own staff answer
--     an invitation, and only for learners still in their class.
--   * No children's data leaves the class: the new team is made by its own teacher, under the
--     next round's terms, as any team is.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_next_round', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_next_round', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_next_round');
insert into public.event_services (id, kind, module)
values ('next_round', 'block', 'event_next_round');

-- The next round's rule: {"by": "band", "band": "gold" | "silver" | "bronze" | "commended"} or
-- {"by": "top", "n": 1 to 20}; null until chosen.
alter table public.competitions add column next_round_rule jsonb;

create table public.event_round_links (
  id uuid primary key default gen_random_uuid(),
  from_competition uuid not null references public.competitions (id) on delete cascade,
  to_competition uuid references public.competitions (id) on delete cascade,
  code text unique check (code ~ '^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$'),
  status text not null default 'invited' check (status in ('invited', 'linked', 'removed')),
  made_by uuid references auth.users (id) on delete set null,
  made_at timestamptz not null default now(),
  linked_by uuid references auth.users (id) on delete set null,
  linked_at timestamptz,
  check ((status = 'invited') = (code is not null)),
  check (status = 'invited' or to_competition is not null),
  check (from_competition is distinct from to_competition)
);
-- Each earlier round feeds one next round (a code waiting, or linked).
create unique index event_round_links_one on public.event_round_links (from_competition)
  where status in ('invited', 'linked');
create index event_round_links_to on public.event_round_links (to_competition)
  where status = 'linked';
alter table public.event_round_links enable row level security;
revoke all on public.event_round_links from public, anon, authenticated;

create table public.event_round_invites (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references public.event_round_links (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  from_stand uuid references public.event_stands (id) on delete set null,
  class_id uuid not null references public.classes (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  category text not null default '',
  band text check (band in ('gold', 'silver', 'bronze', 'commended')),
  place integer,
  status text not null default 'invited' check (status in ('invited', 'accepted', 'declined')),
  team_id uuid references public.competition_teams (id) on delete set null,
  stand_id uuid references public.event_stands (id) on delete set null,
  invited_by uuid references auth.users (id) on delete set null,
  invited_at timestamptz not null default now(),
  answered_by uuid references auth.users (id) on delete set null,
  answered_at timestamptz
);
create unique index event_round_invites_once on public.event_round_invites
  (competition_id, from_stand);
create index event_round_invites_class on public.event_round_invites (class_id)
  where status = 'invited';
alter table public.event_round_invites enable row level security;
revoke all on public.event_round_invites from public, anon, authenticated;

/** The event's organisation is verified, or the event is our own. Internal. */
create function public.event_org_verified(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.competitions c
                  left join public.organisations o on o.id = c.organisation_id
                 where c.id = p_comp
                   and (c.official or (o.id is not null and o.verified_at is not null)))
$$;

/** Only the event's organiser works on its next round, while the module is on and verified. */
create function public.next_round_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser works on its rounds' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_next_round') then
    raise exception 'event next round is switched off for this event' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_exhibition') then
    raise exception 'rounds need the exhibition on this event' using errcode = '22023';
  end if;
  if not public.event_org_verified(p_comp) then
    raise exception 'the event''s organisation is verified first' using errcode = '42501';
  end if;
end
$$;

/** A band's order, gold first (1). Internal. */
create function public.band_order(p_band text) returns integer
language sql immutable
set search_path = ''
as $$
  select array_position(array['gold', 'silver', 'bronze', 'commended'], p_band)
$$;

/**
 * The earlier round's projects chosen by the next round's rule: class teams' projects with a
 * final mark, their category and place within it, and band. Internal.
 */
create function public.round_choices(p_from uuid, p_rule jsonb)
returns table (stand_id uuid, class_id uuid, name text, category text, band text, place integer)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return query
  select r.id, r.class_id, r.name, r.category, r.band, r.place
    from (
      select s.id, t.class_id, s.name,
             coalesce(public.team_bracket(t.id), '') as category,
             public.medal_band(p_from, f.final) as band,
             (rank() over (partition by coalesce(public.team_bracket(t.id), '')
                           order by f.final desc))::int as place
        from public.event_stands s
        join public.competition_teams t on t.id = s.team_id
        join public.stand_final(p_from) f on f.stand_id = s.id
       where s.competition_id = p_from and t.class_id is not null and f.final is not null
    ) r
   where (p_rule ->> 'by' = 'band' and r.band is not null
          and public.band_order(r.band) <= public.band_order(p_rule ->> 'band'))
      or (p_rule ->> 'by' = 'top' and r.place <= (p_rule ->> 'n')::int);
end
$$;

/**
 * The event's rounds for its organiser: the code waiting or the next round it feeds, the earlier
 * rounds that feed it (with whether their results are published), the rule and the invitations.
 * Null for anyone else.
 */
create function public.event_rounds(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null or not public.confirms_results(p_comp) then return null; end if;
  return jsonb_build_object(
    'on', public.event_module_on(p_comp, 'event_next_round')
          and public.event_module_on(p_comp, 'event_exhibition'),
    'verified', public.event_org_verified(p_comp),
    'rule', c.next_round_rule,
    'code', (select l.code from public.event_round_links l
              where l.from_competition = p_comp and l.status = 'invited'),
    'next', (select jsonb_build_object('link', l.id, 'name', n.name,
                     'organisation', (select o.name from public.organisations o
                                       where o.id = n.organisation_id))
               from public.event_round_links l
               join public.competitions n on n.id = l.to_competition
              where l.from_competition = p_comp and l.status = 'linked'),
    'from', coalesce((select jsonb_agg(jsonb_build_object('link', l.id, 'name', e.name,
                       'organisation', (select o.name from public.organisations o
                                         where o.id = e.organisation_id),
                       'published', e.stand_results_at is not null)
                       order by l.linked_at)
                       from public.event_round_links l
                       join public.competitions e on e.id = l.from_competition
                      where l.to_competition = p_comp and l.status = 'linked'), '[]'),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name,
                          'category', i.category, 'band', i.band, 'place', i.place,
                          'status', i.status,
                          'from', (select e.name from public.competitions e
                                    where e.id = l.from_competition),
                          'school', (select o.name from public.classes k
                                       join public.organisations o on o.id = k.organisation_id
                                      where k.id = i.class_id))
                          order by i.category, i.place nulls last, lower(i.name))
                          from public.event_round_invites i
                          join public.event_round_links l on l.id = i.link_id
                         where i.competition_id = p_comp), '[]'));
end
$$;

/** The earlier round's organiser makes a one-time code for the next round's organiser. */
create function public.make_next_round_code(p_comp uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  perform public.next_round_guard(p_comp);
  if exists (select 1 from public.event_round_links l
              where l.from_competition = p_comp and l.status in ('invited', 'linked')) then
    raise exception 'this event already feeds a next round: unlink it first'
      using errcode = '22023';
  end if;
  loop
    v_code := public.new_invite_code();
    exit when not exists (select 1 from public.event_round_links l where l.code = v_code);
  end loop;
  insert into public.event_round_links (from_competition, code, made_by)
  values (p_comp, v_code, public.current_adult());
  perform public.write_audit('events.next_round_code', 'competition:' || p_comp, null, null, null);
  return v_code;
end
$$;

/** The next round's organiser links their event with the earlier round's code. */
create function public.link_next_round(p_comp uuid, p_code text) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  l public.event_round_links;
begin
  perform public.next_round_guard(p_comp);
  select * into l from public.event_round_links x
   where x.code = upper(btrim(coalesce(p_code, ''))) and x.status = 'invited';
  if l.id is null then raise exception 'no such next-round code' using errcode = '22023'; end if;
  if l.from_competition = p_comp then
    raise exception 'an event can''t be its own next round' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_round_links x
              where x.from_competition = p_comp and x.to_competition = l.from_competition
                and x.status = 'linked') then
    raise exception 'this event already feeds that one' using errcode = '22023';
  end if;
  if (select count(*) from public.event_round_links x
       where x.to_competition = p_comp and x.status = 'linked') >= 100 then
    raise exception 'a next round is fed by at most 100 events' using errcode = '22023';
  end if;
  update public.event_round_links
     set status = 'linked', code = null, to_competition = p_comp,
         linked_by = public.current_adult(), linked_at = now()
   where id = l.id;
  perform public.write_audit('events.next_round_linked', 'competition:' || p_comp, null,
    jsonb_build_object('from', l.from_competition), null);
  return l.from_competition;
end
$$;

/**
 * Either round's organiser cancels a code or unlinks. Invitations not yet answered go; teams
 * already entered in the next round stay.
 */
create function public.unlink_next_round(p_link uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  l public.event_round_links;
begin
  select * into l from public.event_round_links x
   where x.id = p_link and x.status in ('invited', 'linked');
  if l.id is null then raise exception 'no such round link' using errcode = '22023'; end if;
  if not public.confirms_results(l.from_competition)
     and not (l.to_competition is not null and public.confirms_results(l.to_competition)) then
    raise exception 'only an organiser of either round unlinks it' using errcode = '42501';
  end if;
  delete from public.event_round_invites i where i.link_id = l.id and i.status = 'invited';
  if l.status = 'invited' then
    delete from public.event_round_links where id = l.id;
  else
    update public.event_round_links set status = 'removed' where id = l.id;
  end if;
  perform public.write_audit('events.next_round_unlinked',
    'competition:' || coalesce(l.to_competition, l.from_competition), null,
    jsonb_build_object('from', l.from_competition), null);
end
$$;

/** The next round's organiser chooses who goes through (null for not yet chosen). */
create function public.save_next_round_rule(p_comp uuid, p_rule jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_by text := p_rule ->> 'by';
  v_n int;
begin
  perform public.next_round_guard(p_comp);
  if p_rule is not null and jsonb_typeof(p_rule) = 'null' then p_rule := null; end if;
  if p_rule is not null then
    if v_by = 'band' then
      if public.band_order(p_rule ->> 'band') is null then
        raise exception 'a band is gold, silver, bronze or commended' using errcode = '22023';
      end if;
      p_rule := jsonb_build_object('by', 'band', 'band', p_rule ->> 'band');
    elsif v_by = 'top' then
      begin
        v_n := (p_rule ->> 'n')::int;
      exception when others then
        v_n := null;
      end;
      if v_n is null or v_n not between 1 and 20 then
        raise exception 'the top 1 to 20 per category' using errcode = '22023';
      end if;
      p_rule := jsonb_build_object('by', 'top', 'n', v_n);
    else
      raise exception 'a rule is by band or the top per category' using errcode = '22023';
    end if;
  end if;
  update public.competitions set next_round_rule = p_rule where id = p_comp;
  perform public.write_audit('events.next_round_rule', 'competition:' || p_comp, null,
    jsonb_build_object('rule', p_rule), null);
end
$$;

/**
 * The next round's organiser invites the projects its rule chooses from every earlier round whose
 * results are published. Projects already invited are left as they are. Returns how many were
 * invited now.
 */
create function public.invite_next_round(p_comp uuid) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  c public.competitions;
  l public.event_round_links;
  v_bands_only boolean;
  v_n int := 0;
  v_added int;
begin
  perform public.next_round_guard(p_comp);
  select * into c from public.competitions where id = p_comp;
  if c.status not in ('draft', 'open') or c.hidden_at is not null or now() > c.closes_at then
    raise exception 'invite projects while the next round is open' using errcode = '22023';
  end if;
  if c.next_round_rule is null then
    raise exception 'choose who goes through first' using errcode = '22023';
  end if;
  for l in select * from public.event_round_links x
            where x.to_competition = p_comp and x.status = 'linked'
            order by x.linked_at loop
    if (select e.stand_results_at from public.competitions e where e.id = l.from_competition)
       is null then
      continue;
    end if;
    select e.bands_only into v_bands_only from public.competitions e
     where e.id = l.from_competition;
    insert into public.event_round_invites (link_id, competition_id, from_stand, class_id, name,
      category, band, place, invited_by)
    select l.id, p_comp, r.stand_id, r.class_id, r.name, r.category, r.band,
           case when v_bands_only then null else r.place end, public.current_adult()
      from public.round_choices(l.from_competition, c.next_round_rule) r
    on conflict (competition_id, from_stand) do nothing;
    get diagnostics v_added = row_count;
    v_n := v_n + v_added;
  end loop;
  perform public.write_audit('events.next_round_invited', 'competition:' || p_comp, null,
    jsonb_build_object('invited', v_n), null);
  return v_n;
end
$$;

/** The invitations to a next round for the signed-in adult's classes, newest first. */
create function public.my_next_round_invites() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name,
           'category', i.category, 'band', i.band, 'place', i.place, 'status', i.status,
           'class', k.name,
           'from', (select e.name from public.competitions e where e.id = l.from_competition),
           'event', n.id, 'event_name', n.name, 'closes_at', n.closes_at,
           'organisation', (select o.name from public.organisations o
                             where o.id = n.organisation_id),
           'team', (select t.name from public.event_stands s
                      join public.competition_teams t on t.id = s.team_id
                     where s.id = i.from_stand),
           'members', (select count(*)::int from public.event_stands s
                         join public.competition_team_members m on m.team_id = s.team_id
                         join public.class_learners cl
                           on cl.class_id = i.class_id and cl.learner_id = m.learner_id
                        where s.id = i.from_stand))
           order by i.invited_at desc), '[]')
    from public.event_round_invites i
    join public.event_round_links l on l.id = i.link_id
    join public.competitions n on n.id = i.competition_id
    join public.classes k on k.id = i.class_id
   where public.current_adult() is not null and public.is_class_staff(i.class_id)
     and (i.status = 'invited' or i.answered_at > now() - interval '30 days')
$$;

/**
 * The class's teacher answers: yes enters the same team (its members still in the class) and its
 * project in the next round, under the next round's terms and entry rules; no declines. Returns
 * the new team's id, or null.
 */
create function public.answer_next_round(p_invite uuid, p_yes boolean, p_name text default null)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  i public.event_round_invites;
  s public.event_stands;
  v_team uuid;
  v_name text;
  v_members uuid[];
  v_stand uuid;
begin
  select * into i from public.event_round_invites x where x.id = p_invite for update;
  if i.id is null or not public.is_class_staff(i.class_id) then
    raise exception 'only the class''s teacher answers this invitation' using errcode = '42501';
  end if;
  if i.status <> 'invited' then
    raise exception 'this invitation is already answered' using errcode = '22023';
  end if;
  if not coalesce(p_yes, false) then
    update public.event_round_invites
       set status = 'declined', answered_by = public.current_adult(), answered_at = now()
     where id = i.id;
    perform public.write_audit('events.next_round_declined', 'competition:' || i.competition_id,
      null, null, null);
    return null;
  end if;
  if not public.event_module_on(i.competition_id, 'event_next_round')
     or not public.event_module_on(i.competition_id, 'event_exhibition') then
    raise exception 'event next round is switched off for this event' using errcode = '42501';
  end if;
  select * into s from public.event_stands x where x.id = i.from_stand;
  if s.id is null or s.team_id is null then
    raise exception 'the project is no longer in the earlier round' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_stands x
              where x.competition_id = i.competition_id and lower(x.name) = lower(i.name)) then
    raise exception 'a project with this name is already in the next round'
      using errcode = '22023';
  end if;
  select coalesce(array_agg(m.learner_id order by m.learner_id), '{}') into v_members
    from public.competition_team_members m
    join public.class_learners cl on cl.class_id = i.class_id and cl.learner_id = m.learner_id
   where m.team_id = s.team_id;
  v_name := coalesce(nullif(btrim(coalesce(p_name, '')), ''),
                     (select t.name from public.competition_teams t where t.id = s.team_id));
  -- An event that takes invited entries takes the invited class (the invitation is the
  -- organiser's own); an open event takes it anyway, and one for its own organisation's classes
  -- only takes it if the class is theirs.
  if (select c.entry from public.competitions c where c.id = i.competition_id) = 'invited'
     and not public.class_may_enter(i.competition_id, i.class_id) then
    insert into public.competition_groups (competition_id, organisation_id, class_id, accepted_by)
    select i.competition_id, k.organisation_id, k.id, public.current_adult()
      from public.classes k where k.id = i.class_id;
  end if;
  -- The next round's own checks: open, its terms accepted, the class may enter, team size,
  -- members in the class, one team per learner, the name's words.
  v_team := public.save_competition_team(null, i.competition_id, i.class_id, v_name, v_members);
  insert into public.event_stands (competition_id, name, about, team_id)
  values (i.competition_id, i.name, s.about, v_team)
  returning id into v_stand;
  update public.event_round_invites
     set status = 'accepted', team_id = v_team, stand_id = v_stand,
         answered_by = public.current_adult(), answered_at = now()
   where id = i.id;
  perform public.write_audit('events.next_round_accepted', 'competition:' || i.competition_id,
    null, jsonb_build_object('team', v_team), null);
  return v_team;
end
$$;

revoke all on function public.event_org_verified(uuid), public.next_round_guard(uuid),
  public.band_order(text), public.round_choices(uuid, jsonb), public.event_rounds(uuid),
  public.make_next_round_code(uuid), public.link_next_round(uuid, text),
  public.unlink_next_round(uuid), public.save_next_round_rule(uuid, jsonb),
  public.invite_next_round(uuid), public.my_next_round_invites(),
  public.answer_next_round(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.event_rounds(uuid), public.make_next_round_code(uuid),
  public.link_next_round(uuid, text), public.unlink_next_round(uuid),
  public.save_next_round_rule(uuid, jsonb), public.invite_next_round(uuid),
  public.my_next_round_invites(), public.answer_next_round(uuid, boolean, text)
  to authenticated;
