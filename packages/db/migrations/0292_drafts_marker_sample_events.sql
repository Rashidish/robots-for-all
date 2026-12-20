-- The drafts marker and sample events (owner, 2026-12-19: the Rhino Patrol Challenge for the
-- events video, on the drafts preview only). The drafts preview and the live site share one
-- database, so the drafts site's /db/ function adds a secret marker (DRAFTS_SITE_KEY, set only
-- on the drafts deployment) to each request; browsers can't add it, because the function passes
-- on only its own short list of headers. The database keeps only the key's SHA-256.
--
-- A sample event (made-up teams and nicknames, no real people's data) is seen only through the
-- drafts site: every check of who may see an event says no to it anywhere else, even by link.

create table public.drafts_site_key (
  id boolean primary key default true check (id),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  set_by uuid references auth.users (id) on delete set null,
  set_at timestamptz not null default now()
);
alter table public.drafts_site_key enable row level security;
revoke all on public.drafts_site_key from public, anon, authenticated;

/** Is this request from the drafts site (its /db/ function sent the marker)? */
create function public.is_drafts_site() returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_key text;
  v_hash text;
begin
  begin
    v_key := nullif(current_setting('request.headers', true), '')::json ->> 'x-rfa-drafts';
  exception when others then
    return false;
  end;
  if v_key is null or char_length(v_key) < 32 then return false; end if;
  select k.key_hash into v_hash from public.drafts_site_key k;
  return v_hash is not null and v_hash = encode(sha256(convert_to(v_key, 'UTF8')), 'hex');
end
$$;

/** A super admin sets the drafts key (the same value as DRAFTS_SITE_KEY on the drafts site). */
create function public.set_drafts_site_key(p_key text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.has_role('super_admin') then
    raise exception 'only a super admin sets the drafts key' using errcode = '42501';
  end if;
  if p_key is null or char_length(p_key) not between 32 and 200 then
    raise exception 'the drafts key is 32 to 200 characters' using errcode = '22023';
  end if;
  insert into public.drafts_site_key (key_hash, set_by)
  values (encode(sha256(convert_to(p_key, 'UTF8')), 'hex'), auth.uid())
  on conflict (id) do update set key_hash = excluded.key_hash, set_by = excluded.set_by,
    set_at = now();
  perform public.write_audit('site.drafts_key_set', 'site:drafts', null, '{}'::jsonb, null);
end
$$;

alter table public.competitions add column sample boolean not null default false;
alter table public.organisations add column sample boolean not null default false;

-- Who may see an event: as before, and a sample event only through the drafts site.
alter function public.can_see_competition(uuid) rename to can_see_competition_rules;
create function public.can_see_competition(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.can_see_competition_rules(p_id)
     and (not coalesce((select c.sample from public.competitions c where c.id = p_id), false)
          or public.is_drafts_site())
$$;

-- The public ticket list checks the event itself (0284): a sample's tickets only on drafts.
create or replace function public.event_tickets(p_comp uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(public.ticket_type_json(t) - 'offer_hours' - 'open'
                            order by t.price_cents, t.created_at), '[]')
    from public.ticket_types t
    join public.competitions c on c.id = t.competition_id
   where t.competition_id = p_comp and t.open and t.kind <> 'complimentary'
     and c.status = 'open' and c.hidden_at is null and c.visibility = 'public'
     and (not c.sample or public.is_drafts_site())
     and (t.kind <> 'paid' or public.ticket_charge_block(p_comp) is null)
$$;

/**
 * Makes the sample event for filming (super admin): the Rhino Patrol Club (a sample club, with
 * the caller as its admin) and its Rhino Patrol Challenge, a timed-run event open now, with eight
 * made-up walk-in teams not yet checked in and free spectator tickets. Returns the event's id.
 */
create function public.make_sample_event() returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_comp uuid;
  v_name text;
begin
  if not public.has_role('super_admin') then
    raise exception 'only a super admin makes the sample event' using errcode = '42501';
  end if;
  if exists (select 1 from public.competitions c where c.sample) then
    raise exception 'the sample event is there already; remove it first' using errcode = '22023';
  end if;
  insert into public.organisations (kind, name, province, verified_at, verified_route, sample)
  values ('club', 'Rhino Patrol Club (sample)', 'Gauteng', now(), 'official_email', true)
  returning id into v_org;
  insert into public.organisation_staff (organisation_id, user_id, role)
  values (v_org, auth.uid(), 'admin');
  insert into public.competitions (organisation_id, name, description, format, brackets,
    opens_at, closes_at, invite_code, status, visibility, template_id, template_version, sample)
  values (v_org, 'Rhino Patrol Challenge',
    'A sample event for filming: made-up teams racing rhino patrol robots.',
    'robot_timed', array['4-6'], now() - interval '1 hour', now() + interval '30 days',
    public.new_invite_code(), 'open', 'public', 'timed-run', 1, true)
  returning id into v_comp;
  foreach v_name in array array['Rhino Rangers', 'Thunder Hooves', 'Bush Patrol', 'Dust Devils',
    'Horn Heroes', 'Savanna Sprinters', 'Mud Movers', 'Night Watch'] loop
    insert into public.competition_teams (competition_id, class_id, name, created_by, walk_in)
    values (v_comp, null, v_name, auth.uid(), true);
  end loop;
  perform public.save_ticket_type(v_comp, null,
    jsonb_build_object('name', 'Spectator', 'kind', 'free', 'capacity', 200));
  perform public.write_audit('events.sample_made', 'competition:' || v_comp, null, '{}'::jsonb,
    null);
  return v_comp;
end
$$;

/** Removes the sample event and its sample club, with everything recorded for it. */
create function public.remove_sample_event() returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_comp uuid;
begin
  if not public.has_role('super_admin') then
    raise exception 'only a super admin removes the sample event' using errcode = '42501';
  end if;
  for v_comp in select c.id from public.competitions c where c.sample loop
    perform public.write_audit('events.sample_removed', 'competition:' || v_comp, null,
      '{}'::jsonb, null);
  end loop;
  delete from public.competitions c where c.sample;
  delete from public.organisations o where o.sample
     and not exists (select 1 from public.competitions c where c.organisation_id = o.id);
end
$$;

/** The sample event and the drafts key, for the back office. */
create function public.sample_event_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('super_admin') then
    raise exception 'only a super admin sees the sample event' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'drafts_key_set_at', (select k.set_at from public.drafts_site_key k),
    'event', (select jsonb_build_object('id', c.id, 'name', c.name, 'status', c.status,
                       'teams', (select count(*) from public.competition_teams t
                                  where t.competition_id = c.id))
                from public.competitions c where c.sample limit 1));
end
$$;

revoke all on function public.is_drafts_site(), public.set_drafts_site_key(text),
  public.can_see_competition(uuid), public.can_see_competition_rules(uuid), public.make_sample_event(),
  public.remove_sample_event(), public.sample_event_back_office()
  from public, anon, authenticated;
grant execute on function public.set_drafts_site_key(text), public.make_sample_event(),
  public.remove_sample_event(), public.sample_event_back_office() to authenticated;
