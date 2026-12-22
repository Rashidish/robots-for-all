-- Event builder EV-FO-b3c (docs/specs/event-builder.md EV-71, EV-39; owner 2026-12-20): per event,
-- the organiser chooses whether following is free or needs a Follow ticket.
--
-- * A Follow ticket is a ticket type marked follow (set_follow_ticket): for following from home,
--   never entry at the venue. It is bought like any other ticket (free, or paid behind the
--   event_payments legal switch, which save_ticket_type already checks); its pass can't be
--   scanned or used for self check-in at the desk.
-- * competitions.follow_ticket (set_event_follow_access): when on, the Follow page's own parts
--   (the organiser's announcements and Follow a team) are for the organiser and for adults
--   holding a paid Follow ticket for the event, matched by their account or the email address
--   they bought it with. It can be switched on only once an open Follow ticket is on sale. The
--   event's leaderboard and results stay wherever the event already shows them (its card, the
--   big screen): the ticket is for the Follow page, not for the results themselves.
-- * Free by default, as before: nothing changes for an event until its organiser switches it on.

alter table public.ticket_types add column follow boolean not null default false;
alter table public.competitions add column follow_ticket boolean not null default false;

/** Does the signed-in adult hold a paid Follow ticket for this event (account or email)? */
create function public.has_follow_ticket(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
      from public.tickets k
      join public.ticket_orders o on o.id = k.order_id
      join public.ticket_types y on y.id = o.ticket_type_id
      join public.event_passes p on p.id = k.pass_id
     where k.competition_id = p_comp and y.follow and o.status = 'paid'
       and k.cancelled_at is null and p.cancelled_at is null
       and (o.buyer_user = auth.uid() or p.user_id = auth.uid()
            or lower(o.buyer_email) = (select lower(u.email) from auth.users u
                                        where u.id = auth.uid())))
$$;

/** May the caller use the Follow page's own parts: free following, the organiser, or a ticket. */
create function public.may_follow(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select not c.follow_ticket
                          or (auth.uid() is not null and public.confirms_results(c.id))
                          or public.has_follow_ticket(c.id)
                     from public.competitions c where c.id = p_comp), false)
$$;

/**
 * Following an event remotely (0356, 0357), now saying whether it needs a Follow ticket
 * ('ticket') and whether the caller may follow ('may_follow'). Without a ticket, no
 * announcements. Null when the event can't be seen.
 */
create or replace function public.event_follow(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_on boolean;
  v_may boolean;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  v_on := public.event_module_on(p_comp, 'event_follow');
  v_may := public.may_follow(p_comp);
  return (select jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'on', v_on,
      'ticket', c.follow_ticket,
      'may_follow', v_may,
      'stream_url', case when public.event_module_on(c.id, 'event_stream') then c.stream_url end,
      'announcements', case when v_on and v_may then coalesce((
          select jsonb_agg(jsonb_build_object('id', a.id, 'body', a.body, 'at', a.created_at)
                           order by a.created_at desc)
            from (select * from public.event_announcements x where x.competition_id = c.id
                   order by x.created_at desc limit 10) a), '[]'::jsonb)
        else '[]'::jsonb end,
      'can_post', v_on and auth.uid() is not null and public.confirms_results(c.id))
    from public.competitions c where c.id = p_comp);
end
$$;

/** Follow a team (0379) needs a Follow ticket when the event asks for one. */
create function public.event_team_follows_ticket() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.may_follow(new.competition_id) then
    raise exception 'following this event needs a Follow ticket' using errcode = '42501';
  end if;
  return new;
end
$$;
create trigger event_team_follows_ticket before insert on public.event_team_follows
  for each row execute function public.event_team_follows_ticket();

/** A Follow ticket's pass is not for the venue: no scan, print scan or self check-in. */
create function public.follow_pass_scan_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.tickets k
               join public.ticket_orders o on o.id = k.order_id
               join public.ticket_types y on y.id = o.ticket_type_id
              where k.pass_id = new.pass_id and y.follow) then
    raise exception 'a Follow ticket is for following from home, not entry at the venue'
      using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger event_pass_scans_follow before insert on public.event_pass_scans
  for each row execute function public.follow_pass_scan_guard();

/** The organiser marks a ticket type as a Follow ticket, or not (before it has orders). */
create function public.set_follow_ticket(p_type uuid, p_follow boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  y public.ticket_types;
begin
  select * into y from public.ticket_types where id = p_type;
  if y.id is null then raise exception 'no such ticket type' using errcode = '22023'; end if;
  if not public.confirms_results(y.competition_id) then
    raise exception 'only the organiser sets up tickets' using errcode = '42501';
  end if;
  if y.follow = coalesce(p_follow, false) then return; end if;
  if p_follow and not public.event_module_on(y.competition_id, 'event_follow') then
    raise exception 'following is switched off for this event' using errcode = '42501';
  end if;
  if exists (select 1 from public.ticket_orders o where o.ticket_type_id = p_type) then
    raise exception 'a ticket type that has orders keeps what it is for' using errcode = '22023';
  end if;
  if not p_follow and (select c.follow_ticket from public.competitions c
                        where c.id = y.competition_id)
     and not exists (select 1 from public.ticket_types x
                      where x.competition_id = y.competition_id and x.follow and x.open
                        and x.id <> p_type) then
    raise exception 'make following free first: this is the event''s only Follow ticket'
      using errcode = '22023';
  end if;
  update public.ticket_types set follow = coalesce(p_follow, false) where id = p_type;
  perform public.write_audit('tickets.follow_type', 'ticket_type:' || p_type, null,
    jsonb_build_object('follow', p_follow), null);
end
$$;

/** The organiser chooses free following or a Follow ticket for the event. */
create function public.set_event_follow_access(p_comp uuid, p_ticket boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser chooses how the event is followed' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_follow') then
    raise exception 'following is switched off for this event' using errcode = '42501';
  end if;
  if coalesce(p_ticket, false) and not exists (
       select 1 from public.ticket_types y
        where y.competition_id = p_comp and y.follow and y.open) then
    raise exception 'add a Follow ticket that is on sale first' using errcode = '22023';
  end if;
  update public.competitions set follow_ticket = coalesce(p_ticket, false) where id = p_comp;
  perform public.write_audit('events.follow_access', 'competition:' || p_comp, null,
    jsonb_build_object('ticket', coalesce(p_ticket, false)), null);
end
$$;

-- --- The ticket set-up and passes say which tickets are Follow tickets --------------------------

create or replace function public.ticket_type_json(t public.ticket_types) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'kind', t.kind, 'price_cents', t.price_cents,
    'early_price_cents', t.early_price_cents, 'early_until', t.early_until,
    'sales_end', t.sales_end, 'capacity', t.capacity, 'max_per_order', t.max_per_order,
    'allow_invoice', t.allow_invoice, 'sponsorable', t.sponsorable, 'offer_hours', t.offer_hours,
    'open', t.open, 'follow', t.follow,
    'price_now', public.ticket_unit_price(t, now()),
    'fee_now', case when c.fee_paid_by = 'buyer'
                    then public.ticket_fee(t.competition_id, public.ticket_unit_price(t, now()))
                    else 0 end,
    'left', greatest(t.capacity - public.ticket_seats_taken(t.id), 0),
    'sponsored_left', public.ticket_sponsored_left(t.id),
    'on_sale', t.open and t.kind <> 'complimentary'
               and (t.sales_end is null or t.sales_end > now()))
    from public.competitions c where c.id = t.competition_id
$$;

create or replace function public.event_ticket_setup(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser sees the ticket set-up' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'name', (select name from public.competitions where id = p_comp),
    'official', (select official from public.competitions where id = p_comp),
    'types', coalesce((select jsonb_agg(public.ticket_type_json(t) order by t.created_at)
                         from public.ticket_types t where t.competition_id = p_comp), '[]'),
    'charge_block', public.ticket_charge_block(p_comp),
    'fee_paid_by', (select fee_paid_by from public.competitions where id = p_comp),
    'waiting', (select count(*) from public.ticket_waitlist w
                  join public.ticket_types t on t.id = w.ticket_type_id
                 where t.competition_id = p_comp and w.done_at is null),
    'follow_on', public.event_module_on(p_comp, 'event_follow'),
    'follow_ticket', (select follow_ticket from public.competitions where id = p_comp));
end
$$;

create or replace function public.pass_json(p public.event_passes) returns jsonb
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
    'ticket', (select y.name from public.tickets k
                 join public.ticket_orders o on o.id = k.order_id
                 join public.ticket_types y on y.id = o.ticket_type_id
                where k.pass_id = p.id),
    'follow', coalesce((select y.follow from public.tickets k
                 join public.ticket_orders o on o.id = k.order_id
                 join public.ticket_types y on y.id = o.ticket_type_id
                where k.pass_id = p.id), false),
    'secret', translate(encode(p.secret, 'base64'), '+/', '-_'))
$$;

revoke all on function public.has_follow_ticket(uuid), public.may_follow(uuid),
  public.event_follow(uuid), public.event_team_follows_ticket(),
  public.follow_pass_scan_guard(), public.set_follow_ticket(uuid, boolean),
  public.set_event_follow_access(uuid, boolean), public.ticket_type_json(public.ticket_types),
  public.event_ticket_setup(uuid), public.pass_json(public.event_passes)
  from public, anon, authenticated;
grant execute on function public.event_follow(uuid) to anon, authenticated;
grant execute on function public.set_follow_ticket(uuid, boolean),
  public.set_event_follow_access(uuid, boolean), public.event_ticket_setup(uuid)
  to authenticated;
