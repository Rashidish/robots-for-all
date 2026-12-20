-- Event builder EV-k3h (docs/specs/event-builder.md EV-58): the sponsor packages block, with its
-- own module (EV-50) and price item (EV-47), behind the sponsors switch (CPT-7).
--
-- An official event's organiser groups sponsors into packages (say Gold, Silver, Friend): each
-- package has a name, what the sponsor gets, how many sponsors it takes and an optional asking
-- price, which only the organiser sees (sponsorships are agreed and invoiced outside the app: no
-- money moves here). The sponsors themselves come from the back office's sponsor list (migration
-- 0057): a competition manager added each one and confirmed the sponsor rules (no alcohol,
-- gambling, tobacco, weapons, political parties, or products aimed at children's data), so an
-- organiser only picks from that list. Sponsors never see who entered.
-- The event's pages show each package with its sponsors' names, messages, links and logos, to
-- whoever may see the event. The module depends on `sponsors`, so its switch (and the official
-- competitions it needs) turns this block off too.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_sponsor_packages', 'competitions', 'addon', null, '{sponsors}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select 'event_sponsor_packages', k, true
  from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_sponsor_packages');
insert into public.event_services (id, kind, module) values
  ('sponsor_packages', 'block', 'event_sponsor_packages');

create table public.event_sponsor_packages (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 40),
  -- What a sponsor in this package gets, one line each (logo on the big screen, a stand, ...).
  benefits text[] not null default '{}' check (cardinality(benefits) <= 6),
  places smallint not null default 1 check (places between 1 and 20),
  -- The asking price, for the organiser's own record; null when none is set.
  price_cents integer check (price_cents between 0 and 100000000),
  -- 1 shows first.
  rank smallint not null default 1 check (rank between 1 and 10),
  created_at timestamptz not null default now()
);
create index event_sponsor_packages_competition on public.event_sponsor_packages (competition_id);
alter table public.event_sponsor_packages enable row level security;
revoke all on public.event_sponsor_packages from public, anon, authenticated;

create table public.event_package_sponsors (
  package_id uuid not null references public.event_sponsor_packages (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  sponsor_id uuid not null references public.sponsors (id) on delete cascade,
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (package_id, sponsor_id),
  -- A sponsor is in one package of an event at most.
  unique (competition_id, sponsor_id)
);
alter table public.event_package_sponsors enable row level security;
revoke all on public.event_package_sponsors from public, anon, authenticated;

/** Only an official event's organiser sets up its sponsor packages, and only while the block is on. */
create function public.sponsor_packages_guard(p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser sets up its sponsor packages' using errcode = '42501';
  end if;
  if not exists (select 1 from public.competitions c where c.id = p_comp and c.official) then
    raise exception 'only official events have sponsors' using errcode = '22023';
  end if;
  if not public.event_module_on(p_comp, 'event_sponsor_packages') then
    raise exception 'this block is switched off for this event' using errcode = '42501';
  end if;
end
$$;

/**
 * An event's sponsor packages with their sponsors, for whoever may see the event (signed out too).
 * The organiser also gets places, asking prices and the sponsors they can add. Null when the block
 * is off or the event can't be seen.
 */
create function public.event_sponsor_packages(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_edit boolean := public.confirms_results(p_comp);
begin
  select * into c from public.competitions where id = p_comp;
  if not found or not c.official or not public.event_module_on(p_comp, 'event_sponsor_packages')
     or not (v_edit or public.can_see_competition(p_comp)) then
    return null;
  end if;
  return jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'can_edit', v_edit,
    'packages', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'benefits', to_jsonb(p.benefits), 'rank', p.rank,
        'places', case when v_edit then p.places end,
        'price_cents', case when v_edit then p.price_cents end,
        'sponsors', (select coalesce(jsonb_agg(jsonb_build_object(
            'id', case when v_edit then s.id end, 'name', s.name, 'message', s.message,
            'link', s.link, 'logo', s.logo) order by lower(s.name)), '[]')
            from public.event_package_sponsors ps join public.sponsors s on s.id = ps.sponsor_id
           where ps.package_id = p.id and s.retired_at is null))
        order by p.rank, p.created_at), '[]')
        from public.event_sponsor_packages p
       where p.competition_id = p_comp
         and (v_edit or exists (select 1 from public.event_package_sponsors ps
                                  join public.sponsors s on s.id = ps.sponsor_id
                                 where ps.package_id = p.id and s.retired_at is null))),
    'sponsors', case when v_edit then (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name) order by lower(s.name)), '[]')
        from public.sponsors s where s.retired_at is null) end);
end
$$;

/** The events whose sponsor packages have a sponsor to show (for card links). */
create function public.events_with_sponsor_packages() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct c.id), '{}')
    from public.competitions c
    join public.event_package_sponsors ps on ps.competition_id = c.id
    join public.sponsors s on s.id = ps.sponsor_id and s.retired_at is null
   where c.official and c.hidden_at is null
     and public.event_module_on(c.id, 'event_sponsor_packages')
     and (public.confirms_results(c.id) or public.can_see_competition(c.id))
$$;

/** Adds (p_id null) or changes a package. Returns its id. */
create function public.save_sponsor_package(p_comp uuid, p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p->>'name', ''));
  v_benefits text[] := coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(
                         coalesce(p->'benefits', '[]')) x where btrim(x) <> ''), '{}');
  v_places int := coalesce((p->>'places')::int, 1);
  v_price int := nullif(p->>'price_cents', '')::int;
  v_rank int := coalesce((p->>'rank')::int, 1);
  v_id uuid := p_id;
begin
  perform public.sponsor_packages_guard(p_comp);
  if char_length(v_name) not between 2 and 40 or public.words_flagged(v_name) then
    raise exception 'check the package''s name' using errcode = '22023';
  end if;
  if cardinality(v_benefits) > 6 or exists (select 1 from unnest(v_benefits) b
       where char_length(b) > 80 or public.words_flagged(b)) then
    raise exception 'at most 6 lines of what the sponsor gets, 80 letters each' using errcode = '22023';
  end if;
  if v_places not between 1 and 20 then
    raise exception 'a package takes 1 to 20 sponsors' using errcode = '22023';
  end if;
  if v_price is not null and v_price not between 0 and 100000000 then
    raise exception 'an asking price is R0 to R1 000 000' using errcode = '22023';
  end if;
  if v_rank not between 1 and 10 then
    raise exception 'the order is 1 to 10' using errcode = '22023';
  end if;
  if v_id is null then
    if (select count(*) from public.event_sponsor_packages x where x.competition_id = p_comp) >= 10 then
      raise exception 'an event has at most 10 packages' using errcode = '22023';
    end if;
    insert into public.event_sponsor_packages (competition_id, name, benefits, places, price_cents, rank)
    values (p_comp, v_name, v_benefits, v_places, v_price, v_rank) returning id into v_id;
  else
    if v_places < (select count(*) from public.event_package_sponsors ps where ps.package_id = v_id) then
      raise exception 'take a sponsor out first: the package is fuller than that' using errcode = '22023';
    end if;
    update public.event_sponsor_packages
       set name = v_name, benefits = v_benefits, places = v_places, price_cents = v_price,
           rank = v_rank
     where id = v_id and competition_id = p_comp;
    if not found then raise exception 'no such package' using errcode = '22023'; end if;
  end if;
  return v_id;
end
$$;

/** Deletes a package (its sponsors leave the event's packages). */
create function public.delete_sponsor_package(p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  select competition_id into v_comp from public.event_sponsor_packages where id = p_id;
  if v_comp is null then raise exception 'no such package' using errcode = '22023'; end if;
  perform public.sponsor_packages_guard(v_comp);
  delete from public.event_sponsor_packages where id = p_id;
end
$$;

/** Puts a sponsor from the back office's list in a package, or takes it out. Audited. */
create function public.set_package_sponsor(p_package uuid, p_sponsor uuid, p_on boolean)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare pk public.event_sponsor_packages;
begin
  select * into pk from public.event_sponsor_packages where id = p_package;
  if pk.id is null then raise exception 'no such package' using errcode = '22023'; end if;
  perform public.sponsor_packages_guard(pk.competition_id);
  if coalesce(p_on, true) then
    if not exists (select 1 from public.sponsors s where s.id = p_sponsor and s.retired_at is null) then
      raise exception 'no such sponsor' using errcode = '22023';
    end if;
    if exists (select 1 from public.event_package_sponsors ps
                where ps.competition_id = pk.competition_id and ps.sponsor_id = p_sponsor) then
      raise exception 'this sponsor is already in a package of this event' using errcode = '22023';
    end if;
    if (select count(*) from public.event_package_sponsors ps where ps.package_id = pk.id) >= pk.places then
      raise exception 'this package is full' using errcode = '22023';
    end if;
    insert into public.event_package_sponsors (package_id, competition_id, sponsor_id, added_by)
    values (pk.id, pk.competition_id, p_sponsor, auth.uid());
  else
    delete from public.event_package_sponsors where package_id = pk.id and sponsor_id = p_sponsor;
    if not found then raise exception 'this sponsor is not in the package' using errcode = '22023'; end if;
  end if;
  perform public.write_audit('events.sponsor_package', 'competition:' || pk.competition_id, null,
    jsonb_build_object('package', pk.id, 'sponsor', p_sponsor, 'on', coalesce(p_on, true)), null);
end
$$;

revoke all on function public.sponsor_packages_guard(uuid), public.event_sponsor_packages(uuid),
  public.events_with_sponsor_packages(), public.save_sponsor_package(uuid, uuid, jsonb),
  public.delete_sponsor_package(uuid), public.set_package_sponsor(uuid, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.event_sponsor_packages(uuid),
  public.events_with_sponsor_packages() to anon, authenticated;
grant execute on function public.save_sponsor_package(uuid, uuid, jsonb),
  public.delete_sponsor_package(uuid), public.set_package_sponsor(uuid, uuid, boolean)
  to authenticated;
