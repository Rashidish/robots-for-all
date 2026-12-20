-- Sample events, part 2 (event builder EVENTS-VIDEO; owner, 2026-12-19): paid tickets for the
-- sample event through the payment provider's test mode, on the drafts preview only, and a second
-- sample in the matches format for the knockout shots.
--
-- The drafts preview has its own copy of the shop service (robots-for-all-shop-drafts, route
-- drafts.robotsforall.org.za/shop/*) that takes only the test provider and sends the drafts marker
-- (migration 0292) to the database. Here the database makes sure that:
--   * a sample event's tickets are ordered and paid only with the drafts marker, and card payments
--     on them only through the test provider; the legal switch event_payments doesn't apply to
--     them because no money moves;
--   * a real event's card payment is never started with the drafts marker, so the drafts shop
--     can't take one;
--   * each shop sees only its own refunds (the drafts shop the sample's, the live shop the rest).
-- Real events are unchanged: their paid tickets still wait for event_payments and the lawyer.

/** Why an event can't sell paid tickets now, or null when it can. */
create or replace function public.ticket_charge_block(p_comp uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_kind text := public.ticket_organiser(p_comp);
begin
  select * into c from public.competitions where id = p_comp;
  if c.id is null then return 'no such event'; end if;
  -- A sample event charges in the provider's test mode on the drafts preview only.
  if c.sample then
    if public.is_drafts_site() then return null; end if;
    return 'sample events take test payments on the drafts preview only';
  end if;
  if c.class_id is not null then return 'class events stay free'; end if;
  if not public.legal_switch_on('event_payments') then return 'paid tickets are not open yet'; end if;
  if c.official then
    if not c.charges_allowed then return 'our own events are free unless the back office lets this one charge'; end if;
    return null;
  end if;
  if v_kind not in ('organiser', 'foundation') then
    return 'events of schools, clubs and families stay free';
  end if;
  if not public.legal_switch_on('event_payments_external') then
    return 'outside organisers can''t sell paid tickets yet';
  end if;
  if not exists (select 1 from public.organiser_pay_accounts a
                  where a.organisation_id = c.organisation_id) then
    return 'link your payment account first';
  end if;
  return null;
end
$$;

/** A sample event's orders are made only on the drafts preview (any way they are made). */
create function public.sample_ticket_order_check() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if (select c.sample from public.competitions c where c.id = new.competition_id)
     and not public.is_drafts_site() then
    raise exception 'these tickets are not on sale' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger ticket_orders_sample before insert on public.ticket_orders
  for each row execute function public.sample_ticket_order_check();

/**
 * A card payment on a sample event goes only through the test provider on the drafts preview; a
 * real event's payment never starts on the drafts preview.
 */
create function public.sample_ticket_payment_check() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_sample boolean;
begin
  select c.sample into v_sample
    from public.ticket_orders o join public.competitions c on c.id = o.competition_id
   where o.id = new.order_id;
  if v_sample then
    if not public.is_drafts_site() or new.provider <> 'test' then
      raise exception 'sample events take test payments on the drafts preview only'
        using errcode = '42501';
    end if;
  elsif public.is_drafts_site() then
    raise exception 'the drafts preview takes no payments for real events' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger ticket_payments_sample before insert on public.ticket_payments
  for each row execute function public.sample_ticket_payment_check();

/** Card refunds waiting for the provider (service role): the drafts shop sees only the samples'. */
create or replace function public.ticket_refunds_due() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'reference', o.reference,
           'amount_cents', r.amount_cents, 'provider', p.provider,
           'payment_ref', p.provider_ref, 'payee', o.payee_org) order by r.created_at), '[]')
    from public.ticket_refunds r
    join public.ticket_orders o on o.id = r.order_id
    join public.competitions c on c.id = o.competition_id
    join lateral (select x.* from public.ticket_payments x
                   where x.order_id = o.id and x.status = 'succeeded'
                   order by x.updated_at desc limit 1) p on true
   where r.status = 'pending' and r.method = 'provider'
     and c.sample = public.is_drafts_site()
$$;

-- --- Two samples: timed runs, and matches for the knockout ---------------------------------------

drop function public.make_sample_event();

/**
 * Makes a sample event (super admin): 'timed' is the Rhino Patrol Challenge (timed runs), 'matches'
 * the Rhino Patrol Sumo (round robin then a knockout). Both belong to the sample Rhino Patrol Club,
 * made once with the caller as its admin, and have eight made-up walk-in teams not yet checked in,
 * free spectator tickets and a paid supporter ticket (R50, test payments on the drafts preview
 * only). One of each at a time. Returns the event's id.
 */
create function public.make_sample_event(p_format text default 'timed') returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_comp uuid;
  v_name text;
  v_matches boolean;
begin
  if not public.has_role('super_admin') then
    raise exception 'only a super admin makes the sample event' using errcode = '42501';
  end if;
  if p_format is null or p_format not in ('timed', 'matches') then
    raise exception 'a sample is timed or matches' using errcode = '22023';
  end if;
  v_matches := p_format = 'matches';
  if exists (select 1 from public.competitions c where c.sample
              and (c.format::text = 'robot_match') = v_matches) then
    raise exception 'that sample event is there already; remove it first' using errcode = '22023';
  end if;
  select o.id into v_org from public.organisations o where o.sample limit 1;
  if v_org is null then
    insert into public.organisations (kind, name, province, verified_at, verified_route, sample)
    values ('club', 'Rhino Patrol Club (sample)', 'Gauteng', now(), 'official_email', true)
    returning id into v_org;
  end if;
  insert into public.organisation_staff (organisation_id, user_id, role)
  values (v_org, auth.uid(), 'admin')
  on conflict do nothing;
  insert into public.competitions (organisation_id, name, description, format, brackets,
    opens_at, closes_at, invite_code, status, visibility, template_id, template_version, sample)
  values (v_org,
    case when v_matches then 'Rhino Patrol Sumo' else 'Rhino Patrol Challenge' end,
    case when v_matches
      then 'A sample event for filming: made-up teams in rhino patrol robot matches.'
      else 'A sample event for filming: made-up teams racing rhino patrol robots.' end,
    (case when v_matches then 'robot_match' else 'robot_timed' end)::public.competition_format,
    array['4-6'], now() - interval '1 hour', now() + interval '30 days',
    public.new_invite_code(), 'open', 'public',
    case when v_matches then 'robot-matches' else 'timed-run' end, 1, true)
  returning id into v_comp;
  foreach v_name in array array['Rhino Rangers', 'Thunder Hooves', 'Bush Patrol', 'Dust Devils',
    'Horn Heroes', 'Savanna Sprinters', 'Mud Movers', 'Night Watch'] loop
    insert into public.competition_teams (competition_id, class_id, name, created_by, walk_in)
    values (v_comp, null, v_name, auth.uid(), true);
  end loop;
  perform public.save_ticket_type(v_comp, null,
    jsonb_build_object('name', 'Spectator', 'kind', 'free', 'capacity', 200));
  -- Straight in: the back office has no drafts marker, and only the drafts preview sells it.
  insert into public.ticket_types (competition_id, name, kind, price_cents, capacity)
  values (v_comp, 'Supporter', 'paid', 5000, 100);
  perform public.write_audit('events.sample_made', 'competition:' || v_comp, null,
    jsonb_build_object('format', p_format), null);
  return v_comp;
end
$$;

/** The sample events and the drafts key, for the back office. */
create or replace function public.sample_event_back_office() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('super_admin') then
    raise exception 'only a super admin sees the sample event' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'drafts_key_set_at', (select k.set_at from public.drafts_site_key k),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name,
                       'status', c.status,
                       'format', case when c.format::text = 'robot_match' then 'matches'
                                      else 'timed' end,
                       'teams', (select count(*) from public.competition_teams t
                                  where t.competition_id = c.id)) order by c.name), '[]')
                 from public.competitions c where c.sample));
end
$$;

revoke all on function public.sample_ticket_order_check(), public.sample_ticket_payment_check(),
  public.make_sample_event(text) from public, anon, authenticated;
grant execute on function public.make_sample_event(text) to authenticated;
