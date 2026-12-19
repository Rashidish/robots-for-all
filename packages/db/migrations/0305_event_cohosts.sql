-- Event builder EV-l2a (docs/specs/event-builder.md EV-62): co-hosted events. The lead host (the
-- event's school, club, foundation or event organiser) makes a one-time co-host code and gives it
-- to a partner organisation; an organiser of that organisation joins with it. Each co-host sees its
-- own people (the teams from its own classes) in its own report, never the other hosts' people.
-- The lead host chooses whose branding leads (EV-26): its own, or a co-host's. Money between
-- co-hosts is not split here (owner question in docs/next.md): tickets and sales still go to the
-- lead host. Official events (Robots For All's own) and class events have no co-hosts.

create table public.event_cohosts (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  organisation_id uuid references public.organisations (id) on delete cascade,
  code text unique check (code ~ '^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$'),
  status text not null default 'invited' check (status in ('invited', 'joined', 'left', 'removed')),
  invited_by uuid references auth.users (id) on delete set null,
  invited_at timestamptz not null default now(),
  joined_by uuid references auth.users (id) on delete set null,
  joined_at timestamptz,
  check ((status = 'invited') = (code is not null)),
  check (status = 'invited' or organisation_id is not null)
);
create unique index event_cohosts_once on public.event_cohosts (competition_id, organisation_id)
  where status = 'joined';
create index event_cohosts_org on public.event_cohosts (organisation_id) where status = 'joined';
alter table public.event_cohosts enable row level security;
revoke all on public.event_cohosts from public, anon, authenticated;

-- Whose branding leads (EV-62): null is the lead host; otherwise a joined co-host.
alter table public.competitions
  add column brand_lead uuid references public.organisations (id) on delete set null;

/** The organisation co-hosts the event (joined). Internal. */
create function public.is_cohost(p_comp uuid, p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.event_cohosts h
                  where h.competition_id = p_comp and h.organisation_id = p_org
                    and h.status = 'joined')
$$;

/** The lead host may have co-hosts on this event: a school's, club's or organiser's own event. */
create function public.cohosts_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null or not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser changes its co-hosts' using errcode = '42501';
  end if;
  if c.official or c.organisation_id is null then
    raise exception 'only a school''s, club''s or organiser''s own event has co-hosts'
      using errcode = '22023';
  end if;
end
$$;

/**
 * The event's hosts, for its organiser or a co-host's organiser: the lead host, each co-host (with
 * the code while it waits), and whose branding leads. Null for anyone else.
 */
create function public.event_cohosts(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_lead boolean := public.confirms_results(p_comp);
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null then return null; end if;
  if not v_lead and not exists (
      select 1 from public.event_cohosts h
       where h.competition_id = p_comp and h.status = 'joined'
         and public.can_organise(h.organisation_id)) then
    return null;
  end if;
  return jsonb_build_object(
    'can_edit', v_lead and not c.official and c.organisation_id is not null,
    'lead', (select o.name from public.organisations o where o.id = c.organisation_id),
    'brand_lead', c.brand_lead,
    'mine', (select coalesce(jsonb_agg(h.organisation_id), '[]') from public.event_cohosts h
              where h.competition_id = p_comp and h.status = 'joined'
                and public.can_organise(h.organisation_id)),
    'cohosts', coalesce((select jsonb_agg(jsonb_build_object('id', h.id,
                 'organisation', h.organisation_id, 'name', o.name, 'kind', o.kind,
                 'status', h.status, 'code', case when v_lead then h.code end)
                 order by h.invited_at)
                 from public.event_cohosts h
                 left join public.organisations o on o.id = h.organisation_id
                where h.competition_id = p_comp
                  and (h.status = 'joined' or (v_lead and h.status = 'invited'))), '[]'));
end
$$;

/** A one-time code for a partner organisation to join as a co-host (at most 5 hosts waiting or joined). */
create function public.invite_cohost(p_comp uuid) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  perform public.cohosts_guard(p_comp);
  if (select count(*) from public.event_cohosts h
       where h.competition_id = p_comp and h.status in ('invited', 'joined')) >= 5 then
    raise exception 'an event has at most 5 co-hosts' using errcode = '22023';
  end if;
  loop
    v_code := public.new_invite_code();
    exit when not exists (select 1 from public.event_cohosts h where h.code = v_code);
  end loop;
  insert into public.event_cohosts (competition_id, code, invited_by)
    values (p_comp, v_code, public.current_adult());
  perform public.write_audit('events.cohost_invited', 'competition:' || p_comp, null, null, null);
  return v_code;
end
$$;

/** The lead host cancels a code or removes a co-host at once. */
create function public.remove_cohost(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  h public.event_cohosts;
begin
  perform public.cohosts_guard(p_comp);
  update public.event_cohosts x set status = 'removed', code = null
   where x.id = p_id and x.competition_id = p_comp and x.status in ('invited', 'joined')
   returning * into h;
  if h.id is null then raise exception 'no such co-host' using errcode = '22023'; end if;
  if h.organisation_id is not null then
    update public.competitions set brand_lead = null
     where id = p_comp and brand_lead = h.organisation_id;
  end if;
  -- A cancelled code that nobody used is deleted, so the list stays short.
  delete from public.event_cohosts x where x.id = p_id and x.organisation_id is null;
  perform public.write_audit('events.cohost_removed', 'competition:' || p_comp, null,
    jsonb_build_object('organisation', h.organisation_id), null);
end
$$;

/**
 * An organiser of a school, club, foundation or event organiser joins an event as co-host with its
 * code. Returns the event's id.
 */
create function public.join_as_cohost(p_code text, p_org uuid) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  h public.event_cohosts;
  c public.competitions;
begin
  if not public.can_organise(p_org) then
    raise exception 'only an organiser of this organisation can join as co-host'
      using errcode = '42501';
  end if;
  select * into h from public.event_cohosts x
   where x.code = upper(btrim(coalesce(p_code, ''))) and x.status = 'invited';
  if h.id is null then raise exception 'no such co-host code' using errcode = '22023'; end if;
  select * into c from public.competitions where id = h.competition_id;
  if c.organisation_id = p_org then
    raise exception 'the lead host is already a host' using errcode = '22023';
  end if;
  if public.is_cohost(c.id, p_org) then
    raise exception 'this organisation already co-hosts the event' using errcode = '22023';
  end if;
  update public.event_cohosts
     set status = 'joined', code = null, organisation_id = p_org,
         joined_by = public.current_adult(), joined_at = now()
   where id = h.id;
  perform public.write_audit('events.cohost_joined', 'competition:' || c.id, null,
    jsonb_build_object('organisation', p_org), null);
  return c.id;
end
$$;

/** A co-host's organiser leaves the event for their organisation. */
create function public.leave_cohost(p_comp uuid, p_org uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.can_organise(p_org) or not public.is_cohost(p_comp, p_org) then
    raise exception 'this organisation doesn''t co-host the event' using errcode = '42501';
  end if;
  update public.event_cohosts set status = 'left'
   where competition_id = p_comp and organisation_id = p_org and status = 'joined';
  update public.competitions set brand_lead = null where id = p_comp and brand_lead = p_org;
  perform public.write_audit('events.cohost_left', 'competition:' || p_comp, null,
    jsonb_build_object('organisation', p_org), null);
end
$$;

/** The lead host chooses whose branding leads: its own (null) or a joined co-host's. */
create function public.set_brand_lead(p_comp uuid, p_org uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public.cohosts_guard(p_comp);
  if p_org is not null and not public.is_cohost(p_comp, p_org) then
    raise exception 'only a co-host''s branding can lead' using errcode = '22023';
  end if;
  update public.competitions set brand_lead = p_org where id = p_comp;
  perform public.write_audit('events.brand_lead', 'competition:' || p_comp, null,
    jsonb_build_object('organisation', p_org), null);
end
$$;

/** Events the signed-in adult's organisations co-host, newest first. */
create function public.my_cohosted_events() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
           'organisation', h.organisation_id, 'as', o.name, 'lead', lo.name,
           'opens_at', c.opens_at) order by c.opens_at desc), '[]')
    from public.event_cohosts h
    join public.competitions c on c.id = h.competition_id
    join public.organisations o on o.id = h.organisation_id
    left join public.organisations lo on lo.id = c.organisation_id
   where h.status = 'joined' and public.can_organise(h.organisation_id)
$$;

/**
 * One host's own people at the event (EV-62): the teams from its own classes, with how many
 * members and entries each has. The lead host may ask for its own organisation or any co-host's
 * figures; a co-host only for its own.
 */
create function public.cohost_report(p_comp uuid, p_org uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null then raise exception 'no such event' using errcode = '22023'; end if;
  if not ((public.can_organise(p_org) and (public.is_cohost(p_comp, p_org)
                                            or c.organisation_id = p_org))
          or (public.confirms_results(p_comp) and c.organisation_id = p_org)) then
    raise exception 'a host sees only its own people' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'organisation', (select o.name from public.organisations o where o.id = p_org),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('name', t.name,
               'members', (select count(*) from public.competition_team_members m
                            where m.team_id = t.id),
               'entries', (select count(*) from public.competition_entries e
                            join public.competition_team_members m
                              on m.learner_id = e.learner_id and m.team_id = t.id
                           where e.competition_id = p_comp)) order by lower(t.name))
               from public.competition_teams t
               join public.classes k on k.id = t.class_id
              where t.competition_id = p_comp and k.organisation_id = p_org), '[]'));
end
$$;

/** The event's hosts for its pages: the lead host and the joined co-hosts' names. */
create function public.event_hosts(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  return jsonb_build_object(
    'lead', (select o.name from public.competitions c
               join public.organisations o on o.id = c.organisation_id where c.id = p_comp),
    'cohosts', coalesce((select jsonb_agg(o.name order by h.joined_at)
                 from public.event_cohosts h
                 join public.organisations o on o.id = h.organisation_id
                where h.competition_id = p_comp and h.status = 'joined'), '[]'));
end
$$;

-- The branding pack (EV-26) follows the brand lead: its name, and a foundation's own logo and
-- colours when the brand lead is a foundation.
create or replace function public.competition_branding_of(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rules jsonb;
  v_lead uuid := (select c.brand_lead from public.competitions c where c.id = p_id);
  v_found jsonb;
begin
  if not public.can_see_competition(p_id) then
    raise exception 'this competition isn''t shown to you' using errcode = '42501';
  end if;
  v_found := case when v_lead is null then public.foundation_branding_of_competition(p_id)
    else (select jsonb_build_object('logo', b.logo, 'colour', b.colour)
            from public.organisations o
            join public.foundation_branding b on b.organisation_id = o.id
           where o.id = v_lead and o.kind::text = 'foundation'
             and (b.logo is not null or b.colour is not null)) end;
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
                    join public.organisations o on o.id = coalesce(c.brand_lead, c.organisation_id)
                   where c.id = p_id),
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

revoke all on function public.is_cohost(uuid, uuid), public.cohosts_guard(uuid),
  public.event_cohosts(uuid), public.invite_cohost(uuid), public.remove_cohost(uuid, uuid),
  public.join_as_cohost(text, uuid), public.leave_cohost(uuid, uuid),
  public.set_brand_lead(uuid, uuid), public.my_cohosted_events(),
  public.cohost_report(uuid, uuid), public.event_hosts(uuid) from public;
grant execute on function public.event_cohosts(uuid), public.invite_cohost(uuid),
  public.remove_cohost(uuid, uuid), public.join_as_cohost(text, uuid),
  public.leave_cohost(uuid, uuid), public.set_brand_lead(uuid, uuid),
  public.my_cohosted_events(), public.cohost_report(uuid, uuid) to authenticated;
grant execute on function public.event_hosts(uuid) to anon, authenticated;
