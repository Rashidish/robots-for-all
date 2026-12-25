-- Event builder EV-PAY-c2 (docs/specs/event-builder.md EV-73; owner 2026-12-21): on a co-hosted
-- event every door desk belongs to one host, chosen when the desk is made (its first sale, cash
-- entry or refund), and sells only that host's tickets, so its cash box, card machine and pay by
-- link money are that host's alone. We never split ticket money.
--
-- * event_door_desks: a desk's name on the event and its host (null: the lead host). Kept once made.
-- * A door sale, pay by link order or door refund is refused at a desk of another host; a sale's
--   charge check is its own type's host (ticket_type_block); its payee is that host; the lead
--   host's own booking fee is not added to a co-host's tickets (as online, EV-PAY-c1).
-- * This replaces EV-PAY-c1's stop on a co-host's paid tickets at the door.
-- * Sales links: a ticket's only links that take money are its type's own order page (EV-PAY-c1)
--   and the door's pay by link, which now belongs to the desk's host.

create table public.event_door_desks (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  desk text not null check (char_length(btrim(desk)) between 1 and 40 and desk = btrim(desk)),
  host_org uuid references public.organisations (id) on delete restrict,
  made_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (competition_id, desk)
);
alter table public.event_door_desks enable row level security;
revoke all on public.event_door_desks from public, anon, authenticated;

-- Desks that already have door sales, cash or refunds belong to the lead host (no co-host could
-- sell at the door before this).
insert into public.event_door_desks (competition_id, desk, host_org)
select distinct competition_id, btrim(door_desk), null::uuid
  from public.ticket_orders where door_desk is not null
union
select distinct competition_id, btrim(desk), null::uuid from public.door_cash_entries
union
select distinct competition_id, btrim(door_desk), null::uuid
  from public.ticket_refunds where door_desk is not null
on conflict do nothing;

/** A desk keeps its host. */
create function public.event_door_desks_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if new.host_org is distinct from old.host_org or new.desk <> old.desk then
      raise exception 'a door desk keeps its host' using errcode = '22023';
    end if;
  elsif new.host_org is not null and not public.is_cohost(new.competition_id, new.host_org) then
    raise exception 'choose the lead host or a co-host of this event' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger event_door_desks_guard before insert or update on public.event_door_desks
  for each row execute function public.event_door_desks_guard();

/**
 * The desk's host (null: the lead host), making the desk for p_host when it is new. p_host may
 * name the lead host or be null for it. A desk that exists keeps its host: a different one is
 * refused.
 */
create function public.door_desk_take(p_comp uuid, p_desk text, p_host uuid) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_desk text := btrim(coalesce(p_desk, ''));
  v_host uuid := p_host;
  d public.event_door_desks;
begin
  if char_length(v_desk) < 1 then
    raise exception 'give your desk' using errcode = '22023';
  end if;
  if v_host = (select organisation_id from public.competitions where id = p_comp) then
    v_host := null;
  end if;
  select * into d from public.event_door_desks x where x.competition_id = p_comp and x.desk = v_desk;
  if d.competition_id is null then
    insert into public.event_door_desks (competition_id, desk, host_org, made_by)
    values (p_comp, v_desk, v_host, public.current_adult())
    on conflict do nothing;
    select * into d from public.event_door_desks x where x.competition_id = p_comp and x.desk = v_desk;
  end if;
  if d.host_org is distinct from v_host then
    raise exception 'this desk sells for another host: use another desk name' using errcode = '22023';
  end if;
  return d.host_org;
end
$$;

/** A desk's host, or null for the lead host and for a desk not made yet. */
create function public.door_desk_host(p_comp uuid, p_desk text) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select d.host_org from public.event_door_desks d
   where d.competition_id = p_comp and d.desk = btrim(p_desk)
$$;

-- --- The stop from EV-PAY-c1 goes; a door order or refund matches its desk's host ---------------

drop trigger ticket_orders_cohost_door on public.ticket_orders;
drop function public.ticket_orders_cohost_door();

/** A door order is for a ticket type of its desk's host (the desk is made for it if new). */
create function public.ticket_orders_desk_host() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.door_desk is not null then
    perform public.door_desk_take(new.competition_id, new.door_desk,
      (select t.host_org from public.ticket_types t where t.id = new.ticket_type_id));
  end if;
  return new;
end
$$;
create trigger ticket_orders_desk_host before insert on public.ticket_orders
  for each row execute function public.ticket_orders_desk_host();

/** A refund at a desk is for an order of that desk's host: its money leaves that host's box. */
create function public.ticket_refunds_desk_host() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.door_desk is not null then
    perform public.door_desk_take(new.competition_id, new.door_desk,
      (select t.host_org from public.ticket_orders o
         join public.ticket_types t on t.id = o.ticket_type_id where o.id = new.order_id));
  end if;
  return new;
end
$$;
create trigger ticket_refunds_desk_host before insert on public.ticket_refunds
  for each row execute function public.ticket_refunds_desk_host();

-- --- The door phone ---------------------------------------------------------------------------

/**
 * What the door phone needs (as 0286), and now: the hosts a desk can sell for (the lead host and
 * each joined co-host), the desks made so far with their hosts, and each type's host and own charge
 * block; the lead host's own fee only on the lead's types.
 */
create or replace function public.door_sales_setup(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.sells_at_door(p_id) then
    raise exception 'you don''t sell at this event''s door' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'name', (select c.name from public.competitions c where c.id = p_id),
    'charge_block', public.ticket_charge_block(p_id),
    'types', coalesce((select jsonb_agg(public.ticket_type_json(t) - 'offer_hours'
                                         || jsonb_build_object('door_price',
                                              public.ticket_unit_price(t, now()),
                                              'door_fee', case when t.host_org is null
                                                then public.ticket_fee(p_id,
                                                  public.ticket_unit_price(t, now()))
                                                else 0 end,
                                              'charge_block', case when t.kind = 'paid'
                                                then public.ticket_type_block(t.id) end)
                                         order by t.created_at)
                         from public.ticket_types t
                        where t.competition_id = p_id and t.open and t.kind in ('free', 'paid')),
                      '[]'),
    'hosts', (select jsonb_build_array(jsonb_build_object('id', c.organisation_id,
                'name', o.name, 'lead', true))
                from public.competitions c left join public.organisations o on o.id = c.organisation_id
               where c.id = p_id)
             || coalesce((select jsonb_agg(jsonb_build_object('id', h.organisation_id,
                  'name', o.name, 'lead', false) order by o.name)
                  from public.event_cohosts h join public.organisations o on o.id = h.organisation_id
                 where h.competition_id = p_id and h.status = 'joined'), '[]'),
    'desks', coalesce((select jsonb_agg(jsonb_build_object('desk', d.desk, 'host', d.host_org)
                                         order by d.desk)
                         from public.event_door_desks d where d.competition_id = p_id), '[]'));
end
$$;

/**
 * Records door sales (as 0286). Each sale may name the desk's host (host: an organisation id; left
 * out, the lead host); the desk is made for it if new, and sells only its host's ticket types. A
 * paid sale is checked against its type's own host and pays that host.
 */
create or replace function public.record_door_sales(p_id uuid, p_sales jsonb) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s jsonb;
  t public.ticket_types;
  c public.competitions;
  o public.ticket_orders;
  v_user uuid := public.current_adult();
  v_method text;
  v_seats int;
  v_at timestamptz;
  v_unit int;
  v_fee int;
  v_over boolean;
  v_pass uuid;
  v_host uuid;
  v_block text;
  v_out jsonb := '[]';
begin
  if not public.sells_at_door(p_id) then
    raise exception 'you don''t sell at this event''s door' using errcode = '42501';
  end if;
  if jsonb_typeof(p_sales) <> 'array' or jsonb_array_length(p_sales) > 200 then
    raise exception 'send up to 200 sales at a time' using errcode = '22023';
  end if;
  select * into c from public.competitions where id = p_id;
  for s in select * from jsonb_array_elements(p_sales) loop
    begin
      -- Sent before: the same answer again.
      select * into o from public.ticket_orders x
       where x.competition_id = p_id and x.door_client_id = (s ->> 'client_id')::uuid;
      if o.id is null then
        select * into t from public.ticket_types x
         where x.id = (s ->> 'type')::uuid and x.competition_id = p_id for update;
        v_method := s ->> 'method';
        v_seats := (s ->> 'seats')::int;
        v_at := least(coalesce((s ->> 'at')::timestamptz, now()), now());
        if (s ->> 'client_id') is null then
          raise exception 'the sale has no id' using errcode = '22023';
        end if;
        if t.id is null or not t.open or t.kind not in ('free', 'paid') then
          raise exception 'these tickets are not sold at the door' using errcode = '22023';
        end if;
        -- EV-73: the desk sells for one host, its own tickets only.
        v_host := public.door_desk_take(p_id, s ->> 'desk', nullif(s ->> 'host', '')::uuid);
        if t.host_org is distinct from v_host then
          raise exception 'this desk sells only its own host''s tickets' using errcode = '22023';
        end if;
        if v_seats is null or v_seats < 1 or v_seats > t.max_per_order then
          raise exception 'choose 1 to % seats', t.max_per_order using errcode = '22023';
        end if;
        if v_at < now() - interval '7 days' then
          raise exception 'this sale is too old to record' using errcode = '22023';
        end if;
        if t.kind = 'free' then
          if v_method <> 'free' then
            raise exception 'these tickets are free' using errcode = '22023';
          end if;
          v_unit := 0;
          v_fee := 0;
        else
          v_block := public.ticket_type_block(t.id);
          if v_block is not null then
            raise exception '%', v_block using errcode = '42501';
          end if;
          if v_method not in ('cash', 'card_machine') then
            raise exception 'record cash or the card machine' using errcode = '22023';
          end if;
          if v_method = 'card_machine' and char_length(btrim(coalesce(s ->> 'note', ''))) < 2 then
            raise exception 'give the card machine slip''s reference' using errcode = '22023';
          end if;
          v_unit := public.ticket_unit_price(t, v_at);
          -- The lead host's own fee is the lead's money: not on a co-host's tickets.
          v_fee := case when t.host_org is null then public.ticket_fee(p_id, v_unit) * v_seats
                        else 0 end;
        end if;
        v_over := public.ticket_seats_taken(t.id) + v_seats > t.capacity;
        if v_over and not coalesce((s ->> 'offline')::boolean, false) then
          raise exception 'sold out' using errcode = '22023';
        end if;
        insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_name,
          buyer_email, seats, unit_cents, fee_cents, total_cents, pay_method, status, payee_org,
          fee_by, paid_at, created_at, door_by, door_desk, door_client_id, door_note)
        values (public.new_ticket_reference(), p_id, t.id,
          coalesce(nullif(btrim(coalesce(s ->> 'name', '')), ''), 'Door sale'),
          nullif(lower(btrim(coalesce(s ->> 'email', ''))), ''),
          v_seats, v_unit, v_fee,
          v_unit * v_seats + case when c.fee_paid_by = 'buyer' then v_fee else 0 end,
          v_method, 'paid',
          case when v_unit > 0 and not c.official then coalesce(t.host_org, c.organisation_id) end,
          case when v_fee = 0 then 'none' when c.official then 'ours' else 'invoice' end,
          v_at, v_at, v_user, btrim(s ->> 'desk'), (s ->> 'client_id')::uuid,
          nullif(btrim(coalesce(s ->> 'note', '')), ''))
        returning * into o;
        perform public.issue_tickets(o.id);
        -- Sold at the door: the buyers come in now.
        for v_pass in select k.pass_id from public.tickets k where k.order_id = o.id loop
          perform public.record_pass_scan(v_pass, v_at, 'in', 'door', null, null);
        end loop;
        perform public.write_audit('tickets.door_sale', 'ticket_order:' || o.reference, null,
          jsonb_build_object('desk', o.door_desk, 'host', v_host, 'method', o.pay_method,
            'seats', o.seats, 'total_cents', o.total_cents, 'over_capacity', v_over), null);
      end if;
      v_out := v_out || jsonb_build_array(public.ticket_order_json(o)
        || jsonb_build_object('client_id', s ->> 'client_id', 'token', o.token,
             'over_capacity', public.ticket_seats_taken(o.ticket_type_id)
                              > (select x.capacity from public.ticket_types x
                                  where x.id = o.ticket_type_id)));
    exception when others then
      v_out := v_out || jsonb_build_array(jsonb_build_object('client_id', s ->> 'client_id',
        'error', sqlerrm));
    end;
    o := null;
    t := null;
  end loop;
  return v_out;
end
$$;

/** Pay by link at the door (as 0286), for the desk's host's own paid tickets; pays that host. */
create or replace function public.door_sale_link(p_id uuid, p jsonb) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  t public.ticket_types;
  c public.competitions;
  o public.ticket_orders;
  v_seats int := (p ->> 'seats')::int;
  v_unit int;
  v_fee int;
  v_host uuid;
  v_block text;
  v_acc public.organiser_pay_accounts;
begin
  if not public.sells_at_door(p_id) then
    raise exception 'you don''t sell at this event''s door' using errcode = '42501';
  end if;
  select * into t from public.ticket_types x
   where x.id = (p ->> 'type')::uuid and x.competition_id = p_id for update;
  select * into c from public.competitions where id = p_id;
  if t.id is null or not t.open or t.kind <> 'paid' then
    raise exception 'pay by link is for paid tickets' using errcode = '22023';
  end if;
  v_host := public.door_desk_take(p_id, p ->> 'desk', nullif(p ->> 'host', '')::uuid);
  if t.host_org is distinct from v_host then
    raise exception 'this desk sells only its own host''s tickets' using errcode = '22023';
  end if;
  v_block := public.ticket_type_block(t.id);
  if v_block is not null then
    raise exception '%', v_block using errcode = '42501';
  end if;
  if v_seats is null or v_seats < 1 or v_seats > t.max_per_order then
    raise exception 'choose 1 to % seats', t.max_per_order using errcode = '22023';
  end if;
  if public.ticket_seats_taken(t.id) + v_seats > t.capacity then
    raise exception 'sold out' using errcode = '22023';
  end if;
  if not c.official then
    select * into v_acc from public.organiser_pay_accounts
     where organisation_id = coalesce(t.host_org, c.organisation_id);
  end if;
  v_unit := public.ticket_unit_price(t, now());
  v_fee := case when t.host_org is null then public.ticket_fee(p_id, v_unit) * v_seats else 0 end;
  insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_name,
    buyer_email, seats, unit_cents, fee_cents, total_cents, pay_method, status, payee_org, fee_by,
    expires_at, door_by, door_desk)
  values (public.new_ticket_reference(), p_id, t.id,
    coalesce(nullif(btrim(coalesce(p ->> 'name', '')), ''), 'Door sale'),
    nullif(lower(btrim(coalesce(p ->> 'email', ''))), ''),
    v_seats, v_unit, v_fee,
    v_unit * v_seats + case when c.fee_paid_by = 'buyer' then v_fee else 0 end,
    'card', 'awaiting_payment',
    case when not c.official then coalesce(t.host_org, c.organisation_id) end,
    case when v_fee = 0 then 'none' when c.official then 'ours'
         when v_acc.can_split then 'split' else 'invoice' end,
    now() + interval '15 minutes', public.current_adult(), btrim(p ->> 'desk'))
  returning * into o;
  perform public.write_audit('tickets.door_link', 'ticket_order:' || o.reference, null,
    jsonb_build_object('desk', o.door_desk, 'host', v_host, 'seats', o.seats,
      'total_cents', o.total_cents), null);
  return jsonb_build_object('reference', o.reference, 'token', o.token,
    'total_cents', o.total_cents, 'expires_at', o.expires_at);
end
$$;

/** Money into or out of a desk's cash box (as 0286); the desk is made for p's host if new. */
create or replace function public.record_cash_entry(p_id uuid, p jsonb) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_at timestamptz := least(coalesce((p ->> 'at')::timestamptz, now()), now());
begin
  if not public.sells_at_door(p_id) then
    raise exception 'you don''t sell at this event''s door' using errcode = '42501';
  end if;
  if v_at < now() - interval '7 days' then
    raise exception 'this entry is too old to record' using errcode = '22023';
  end if;
  -- Sent again (offline, then once more): kept once, whatever the desk's host.
  if exists (select 1 from public.door_cash_entries e
              where e.competition_id = p_id and e.client_id = (p ->> 'client_id')::uuid) then
    return;
  end if;
  perform public.door_desk_take(p_id, p ->> 'desk', nullif(p ->> 'host', '')::uuid);
  insert into public.door_cash_entries (competition_id, user_id, desk, day, kind, amount_cents,
    note, client_id, at)
  values (p_id, public.current_adult(), btrim(p ->> 'desk'), public.venue_day(v_at), p ->> 'kind',
    (p ->> 'amount_cents')::int, nullif(btrim(coalesce(p ->> 'note', '')), ''),
    (p ->> 'client_id')::uuid, v_at)
  on conflict (competition_id, client_id) do nothing;
  if found then
    perform public.write_audit('tickets.cash_entry', 'competition:' || p_id, null,
      jsonb_build_object('desk', btrim(p ->> 'desk'), 'kind', p ->> 'kind',
        'amount_cents', (p ->> 'amount_cents')::int, 'note', p ->> 'note'), null);
  end if;
end
$$;

/** The seller's cash-up for a desk (as 0286), with the desk's host. */
create or replace function public.my_door_cashup(p_id uuid, p_desk text, p_day date) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
  v_day date := coalesce(p_day, public.venue_day(now()));
  u public.door_cashups;
begin
  if not public.sells_at_door(p_id) then
    raise exception 'you don''t sell at this event''s door' using errcode = '42501';
  end if;
  select * into u from public.door_cashups x
   where x.competition_id = p_id and x.user_id = v_user and x.desk = btrim(p_desk)
     and x.day = v_day;
  return jsonb_build_object('desk', btrim(p_desk), 'day', v_day,
    'host', public.door_desk_host(p_id, p_desk),
    'figures', public.door_cashup_figures(p_id, v_user, btrim(p_desk), v_day),
    'cashup', case when u.id is null then null else jsonb_build_object(
      'counted_cents', u.counted_cents, 'expected_cents', u.expected_cents,
      'explanation', u.explanation, 'closed_at', u.closed_at) end);
end
$$;

/** The organiser's door sales (as 0286), each desk with its host's name on co-hosted events. */
create or replace function public.event_door_cashups(p_id uuid) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_id) then
    raise exception 'you don''t organise this event' using errcode = '42501';
  end if;
  perform public.write_audit('tickets.cashups', 'competition:' || p_id, null, null, null);
  return coalesce((
    select jsonb_agg(jsonb_build_object('desk', d.desk, 'day', d.day,
             -- Named on co-hosted events only.
             'host', case when exists (select 1 from public.event_cohosts h
                                        where h.competition_id = p_id)
                          then coalesce((select o.name from public.organisations o
                                where o.id = coalesce(public.door_desk_host(p_id, d.desk),
                                  (select c.organisation_id from public.competitions c
                                    where c.id = p_id))), '') end,
             'seller', coalesce((select a.display_name from public.adults a
                                  where a.user_id = d.user_id), '—'),
             'figures', public.door_cashup_figures(p_id, d.user_id, d.desk, d.day),
             'cashup', (select jsonb_build_object('counted_cents', u.counted_cents,
                                 'expected_cents', u.expected_cents,
                                 'explanation', u.explanation, 'closed_at', u.closed_at)
                          from public.door_cashups u
                         where u.competition_id = p_id and u.user_id = d.user_id
                           and u.desk = d.desk and u.day = d.day))
             order by d.day desc, d.desk)
      from (select o.door_by as user_id, o.door_desk as desk, public.venue_day(o.paid_at) as day
              from public.ticket_orders o
             where o.competition_id = p_id and o.door_by is not null and o.status = 'paid'
            union
            select e.user_id, e.desk, e.day from public.door_cash_entries e
             where e.competition_id = p_id) d), '[]');
end
$$;

revoke all on function public.event_door_desks_guard(), public.door_desk_take(uuid, text, uuid),
  public.door_desk_host(uuid, text), public.ticket_orders_desk_host(),
  public.ticket_refunds_desk_host()
  from public, anon, authenticated;
