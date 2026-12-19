-- Event builder EV-i part 3a (docs/specs/event-builder.md EV-43, EV-44): door sales and cash-up.
--
-- EV-43: volunteers with the new *door sales* role (and organisers) sell walk-in tickets on the
-- desk phone. Free tickets and paid ones: cash (recorded on the phone, works without signal and is
-- sent later), the provider's card machine (the slip's reference recorded), or pay by link (the
-- buyer scans a code to the order's own ticket page and pays there by card on their own phone; no
-- card details reach us). The passes are made at once and the buyers are checked in as they come
-- through the door. Paid door sales follow the same rules as paid tickets (ticket_charge_block:
-- the legal switches event_payments and event_payments_external, lawyer review §3.9). For outside
-- organisers the cash is theirs and card money goes to their account; our booking fee on cash and
-- card machine sales is invoiced (it can't be split).
--
-- EV-44: cash-up at the end of the day per desk and per person: tickets sold, cash, card machine
-- and link sales, the float and money put in or taken out, and what should be in the cash box. A
-- difference between that and the cash counted must be explained. Every door sale, cash entry and
-- cash-up is in the audit log. Refunds come with EV-i4.
--
-- The door sales role's training (on the phone like the other roles) has four questions; the right
-- answers are 2, 0, 1, 0 (choices counted from 0).

-- --- The door sales role ------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select conname, conrelid::regclass::text as tbl from pg_constraint
            where conrelid in ('public.competition_judges'::regclass,
                               'public.volunteer_training'::regclass)
              and contype = 'c' and pg_get_constraintdef(oid) like '%''scorekeeper''%' loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end
$$;
alter table public.competition_judges
  add constraint competition_judges_roles check (
    roles <@ array['judge', 'referee', 'inspector', 'scorekeeper', 'door_sales']
    and cardinality(roles) >= 1);
alter table public.volunteer_training
  add constraint volunteer_training_role check (
    role in ('judge', 'referee', 'inspector', 'scorekeeper', 'door_sales'));

create or replace function public.volunteer_training_answers(p_role text) returns int[]
language sql immutable
as $$
  select case p_role
    when 'judge' then array[1, 0, 2, 1]
    when 'referee' then array[2, 1, 0, 1]
    when 'inspector' then array[0, 2, 1, 2]
    when 'scorekeeper' then array[1, 2, 0, 0]
    when 'door_sales' then array[2, 0, 1, 0]
  end
$$;

/** As in 0283; the door, like the check-in desk, is never locked by "the pass unlocks roles". */
create or replace function public.volunteer_may(p_id uuid, p_role text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_adult() is null
      or public.organises_competition(p_id)
      or exists (select 1 from public.competitions c
                  where c.id = p_id and c.official and public.has_role('competition_manager'))
      or exists (select 1 from public.competition_judges j
                  where j.competition_id = p_id and j.user_id = public.current_adult()
                    and p_role = any (j.roles)
                    and public.has_volunteer_training(j.user_id, p_role)
                    and (p_role in ('scorekeeper', 'door_sales')
                         or public.on_site(p_id, j.user_id)))
$$;

create or replace function public.my_volunteer_roles(p_id uuid)
returns table (role text, allowed boolean, trained boolean)
language sql stable security definer
set search_path = ''
as $$
  select r, public.volunteer_may(p_id, r), public.has_volunteer_training(public.current_adult(), r)
    from unnest(array['judge', 'referee', 'inspector', 'scorekeeper', 'door_sales']) r
   where public.can_judge(p_id)
     and (public.volunteer_may(p_id, r)
          or exists (select 1 from public.competition_judges j
                      where j.competition_id = p_id and j.user_id = public.current_adult()
                        and r = any (j.roles)))
$$;

/** May the signed-in adult sell at this event's door (EV-43: the door sales role, or an organiser)? */
create function public.sells_at_door(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.runs_event_day(p_id) and public.current_adult() is not null
     and (public.confirms_results(p_id) or public.volunteer_may(p_id, 'door_sales'))
$$;

-- --- Door orders ----------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select conname from pg_constraint
            where conrelid = 'public.ticket_orders'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%invoice%' loop
    execute format('alter table public.ticket_orders drop constraint %I', r.conname);
  end loop;
  for r in select conname from pg_constraint
            where conrelid = 'public.event_pass_scans'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%''self''%' loop
    execute format('alter table public.event_pass_scans drop constraint %I', r.conname);
  end loop;
end
$$;
alter table public.ticket_orders
  alter column buyer_email drop not null,
  -- Sold at the door: by whom, at which desk (a name the seller gives, e.g. "Gate 1"), and the
  -- phone's own id for the sale, so a sale sent twice (offline, then again) is kept once.
  add column door_by uuid references auth.users (id) on delete set null,
  add column door_desk text check (char_length(btrim(door_desk)) between 1 and 40),
  add column door_client_id uuid,
  -- The card machine slip's reference.
  add column door_note text check (char_length(door_note) <= 80),
  add constraint ticket_orders_pay_method check (pay_method in
    ('free', 'card', 'invoice', 'complimentary', 'sponsored', 'cash', 'card_machine')),
  add constraint ticket_orders_paid_methods check (
    pay_method in ('card', 'invoice', 'cash', 'card_machine') = (total_cents > 0)),
  add constraint ticket_orders_sponsor_methods check (not sponsor or pay_method in ('card', 'invoice')),
  add constraint ticket_orders_door_methods check (
    pay_method not in ('cash', 'card_machine') or door_by is not null),
  add constraint ticket_orders_email_or_door check (buyer_email is not null or door_by is not null),
  add constraint ticket_orders_door_desk check ((door_by is null) = (door_desk is null));
create unique index ticket_orders_door_client on public.ticket_orders (competition_id, door_client_id)
  where door_client_id is not null;
create index ticket_orders_door on public.ticket_orders (competition_id, door_by, door_desk)
  where door_by is not null;
alter table public.event_pass_scans
  add constraint event_pass_scans_method check (method in ('scan', 'print', 'self', 'door'));

/** Money put in or taken out of a desk's cash box (EV-44): the float, takings removed, change added. */
create table public.door_cash_entries (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  desk text not null check (char_length(btrim(desk)) between 1 and 40),
  day date not null,
  -- float: the change the box started with; in: money added; out: money taken out (to the safe).
  kind text not null check (kind in ('float', 'in', 'out')),
  amount_cents integer not null check (amount_cents between 1 and 100000000),
  note text check (char_length(note) <= 200),
  client_id uuid not null,
  at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (competition_id, client_id),
  check (kind = 'float' or char_length(btrim(coalesce(note, ''))) >= 3)
);
create index door_cash_entries_desk on public.door_cash_entries (competition_id, user_id, desk, day);
alter table public.door_cash_entries enable row level security;
revoke all on public.door_cash_entries from public, anon, authenticated;

/** A desk's cash-up per person per day (EV-44). Cashing up again replaces it (both are audited). */
create table public.door_cashups (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  desk text not null check (char_length(btrim(desk)) between 1 and 40),
  day date not null,
  summary jsonb not null,
  expected_cents integer not null,
  counted_cents integer not null check (counted_cents between 0 and 100000000),
  explanation text check (char_length(explanation) <= 500),
  closed_at timestamptz not null default now(),
  unique (competition_id, user_id, desk, day),
  check (counted_cents = expected_cents or char_length(btrim(coalesce(explanation, ''))) >= 5)
);
alter table public.door_cashups enable row level security;
revoke all on public.door_cashups from public, anon, authenticated;

-- --- The door phone ---------------------------------------------------------------------------

/** What the door phone needs: the event's ticket types on sale at the door and whether it can charge. */
create function public.door_sales_setup(p_id uuid) returns jsonb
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
                                              'door_fee', public.ticket_fee(p_id,
                                                public.ticket_unit_price(t, now())))
                                         order by t.created_at)
                         from public.ticket_types t
                        where t.competition_id = p_id and t.open and t.kind in ('free', 'paid')),
                      '[]'));
end
$$;

/**
 * Records door sales from the door phone (EV-43): one now, or several sent later when the phone
 * was offline. Each sale: client_id (the phone's id for it), type, seats, method (free | cash |
 * card_machine), desk, at (when it was sold), name and email (optional), note (the card machine
 * slip), offline (true: already sold without signal, so seats over the capacity are kept and
 * flagged rather than refused). Each sale is kept, or refused with its reason, on its own. Returns
 * one result per sale: the order's reference and token, its passes, or the error.
 */
create function public.record_door_sales(p_id uuid, p_sales jsonb) returns jsonb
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
          if public.ticket_charge_block(p_id) is not null then
            raise exception '%', public.ticket_charge_block(p_id) using errcode = '42501';
          end if;
          if v_method not in ('cash', 'card_machine') then
            raise exception 'record cash or the card machine' using errcode = '22023';
          end if;
          if v_method = 'card_machine' and char_length(btrim(coalesce(s ->> 'note', ''))) < 2 then
            raise exception 'give the card machine slip''s reference' using errcode = '22023';
          end if;
          v_unit := public.ticket_unit_price(t, v_at);
          v_fee := public.ticket_fee(p_id, v_unit) * v_seats;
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
          case when v_unit > 0 and not c.official then c.organisation_id end,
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
          jsonb_build_object('desk', o.door_desk, 'method', o.pay_method, 'seats', o.seats,
            'total_cents', o.total_cents, 'over_capacity', v_over), null);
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

/**
 * Pay by link at the door (EV-43): an order waiting for a card payment, held for 15 minutes. The
 * door phone shows a code for the order's ticket page; the buyer opens it on their own phone and
 * pays by card there. Needs signal. p: type, seats, desk, name and email (optional).
 */
create function public.door_sale_link(p_id uuid, p jsonb) returns jsonb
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
  if public.ticket_charge_block(p_id) is not null then
    raise exception '%', public.ticket_charge_block(p_id) using errcode = '42501';
  end if;
  if v_seats is null or v_seats < 1 or v_seats > t.max_per_order then
    raise exception 'choose 1 to % seats', t.max_per_order using errcode = '22023';
  end if;
  if public.ticket_seats_taken(t.id) + v_seats > t.capacity then
    raise exception 'sold out' using errcode = '22023';
  end if;
  if not c.official then
    select * into v_acc from public.organiser_pay_accounts where organisation_id = c.organisation_id;
  end if;
  v_unit := public.ticket_unit_price(t, now());
  v_fee := public.ticket_fee(p_id, v_unit) * v_seats;
  insert into public.ticket_orders (reference, competition_id, ticket_type_id, buyer_name,
    buyer_email, seats, unit_cents, fee_cents, total_cents, pay_method, status, payee_org, fee_by,
    expires_at, door_by, door_desk)
  values (public.new_ticket_reference(), p_id, t.id,
    coalesce(nullif(btrim(coalesce(p ->> 'name', '')), ''), 'Door sale'),
    nullif(lower(btrim(coalesce(p ->> 'email', ''))), ''),
    v_seats, v_unit, v_fee,
    v_unit * v_seats + case when c.fee_paid_by = 'buyer' then v_fee else 0 end,
    'card', 'awaiting_payment',
    case when not c.official then c.organisation_id end,
    case when v_fee = 0 then 'none' when c.official then 'ours'
         when v_acc.can_split then 'split' else 'invoice' end,
    now() + interval '15 minutes', public.current_adult(), btrim(p ->> 'desk'))
  returning * into o;
  perform public.write_audit('tickets.door_link', 'ticket_order:' || o.reference, null,
    jsonb_build_object('desk', o.door_desk, 'seats', o.seats, 'total_cents', o.total_cents), null);
  return jsonb_build_object('reference', o.reference, 'token', o.token,
    'total_cents', o.total_cents, 'expires_at', o.expires_at);
end
$$;

/** The door phone checks a pay-by-link order it made: paid, still waiting, or ran out. */
create function public.door_sale_state(p_id uuid, p_reference text) returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.ticket_orders;
begin
  if not public.sells_at_door(p_id) then
    raise exception 'you don''t sell at this event''s door' using errcode = '42501';
  end if;
  select * into o from public.ticket_orders x
   where x.competition_id = p_id and x.reference = upper(btrim(p_reference))
     and x.door_by = public.current_adult();
  if o.id is null then
    raise exception 'order not found' using errcode = '22023';
  end if;
  -- Paid at the door: the buyers come in now (once).
  if o.status = 'paid' and not exists (
       select 1 from public.event_pass_scans s join public.tickets k on k.pass_id = s.pass_id
        where k.order_id = o.id) then
    perform public.record_pass_scan(k.pass_id, now(), 'in', 'door', null, null)
       from public.tickets k where k.order_id = o.id;
  end if;
  return public.ticket_order_json(o)
    || jsonb_build_object('expired', o.status = 'awaiting_payment' and o.expires_at <= now());
end
$$;

/** Money into or out of the desk's cash box (EV-44); sent later when offline. Audited. */
create function public.record_cash_entry(p_id uuid, p jsonb) returns void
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

/** A desk's figures for one person and day (EV-44). */
create function public.door_cashup_figures(p_id uuid, p_user uuid, p_desk text, p_day date)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with sales as (
    select o.* from public.ticket_orders o
     where o.competition_id = p_id and o.door_by = p_user and o.door_desk = p_desk
       and o.status = 'paid' and public.venue_day(o.paid_at) = p_day
  ), cash as (
    select e.* from public.door_cash_entries e
     where e.competition_id = p_id and e.user_id = p_user and e.desk = p_desk and e.day = p_day
  ), f as (
    select
      (select coalesce(sum(seats), 0) from sales)::int as tickets,
      (select coalesce(sum(seats), 0) from sales where pay_method = 'free')::int as free_tickets,
      (select coalesce(sum(total_cents), 0) from sales where pay_method = 'cash')::int as cash_cents,
      (select count(*) from sales where pay_method = 'cash')::int as cash_sales,
      (select coalesce(sum(total_cents), 0) from sales where pay_method = 'card_machine')::int
        as card_machine_cents,
      (select count(*) from sales where pay_method = 'card_machine')::int as card_machine_sales,
      (select coalesce(sum(total_cents), 0) from sales where pay_method = 'card')::int as link_cents,
      (select count(*) from sales where pay_method = 'card')::int as link_sales,
      (select coalesce(sum(amount_cents), 0) from cash where kind = 'float')::int as float_cents,
      (select coalesce(sum(amount_cents), 0) from cash where kind = 'in')::int as in_cents,
      (select coalesce(sum(amount_cents), 0) from cash where kind = 'out')::int as out_cents
  )
  select to_jsonb(f) || jsonb_build_object('expected_cash_cents',
           f.float_cents + f.cash_cents + f.in_cents - f.out_cents)
    from f
$$;

/** The signed-in seller's cash-up for a desk today (or another day): the figures and any cash-up. */
create function public.my_door_cashup(p_id uuid, p_desk text, p_day date) returns jsonb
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
    'figures', public.door_cashup_figures(p_id, v_user, btrim(p_desk), v_day),
    'cashup', case when u.id is null then null else jsonb_build_object(
      'counted_cents', u.counted_cents, 'expected_cents', u.expected_cents,
      'explanation', u.explanation, 'closed_at', u.closed_at) end);
end
$$;

/**
 * The seller cashes up a desk (EV-44): the cash counted against what should be in the box; a
 * difference needs an explanation. Cashing up again replaces it. Audited. Returns the difference.
 */
create function public.close_door_cashup(p_id uuid, p_desk text, p_day date, p_counted int,
  p_explanation text) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.current_adult();
  v_day date := coalesce(p_day, public.venue_day(now()));
  v_fig jsonb;
  v_expected int;
begin
  if not public.sells_at_door(p_id) then
    raise exception 'you don''t sell at this event''s door' using errcode = '42501';
  end if;
  v_fig := public.door_cashup_figures(p_id, v_user, btrim(p_desk), v_day);
  v_expected := (v_fig ->> 'expected_cash_cents')::int;
  if p_counted is distinct from v_expected
     and char_length(btrim(coalesce(p_explanation, ''))) < 5 then
    raise exception 'explain the difference' using errcode = '22023';
  end if;
  insert into public.door_cashups as x (competition_id, user_id, desk, day, summary,
    expected_cents, counted_cents, explanation)
  values (p_id, v_user, btrim(p_desk), v_day, v_fig, v_expected, p_counted,
    nullif(btrim(coalesce(p_explanation, '')), ''))
  on conflict (competition_id, user_id, desk, day) do update
    set summary = excluded.summary, expected_cents = excluded.expected_cents,
        counted_cents = excluded.counted_cents, explanation = excluded.explanation,
        closed_at = now();
  perform public.write_audit('tickets.cashup', 'competition:' || p_id, null,
    jsonb_build_object('desk', btrim(p_desk), 'day', v_day, 'expected_cents', v_expected,
      'counted_cents', p_counted, 'explanation', p_explanation), null);
  return p_counted - v_expected;
end
$$;

/**
 * The organiser's door sales (EV-44): every desk and person with door sales or cash entries, their
 * figures per day and their cash-up (or none yet). Audited, as it shows money.
 */
create function public.event_door_cashups(p_id uuid) returns jsonb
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

revoke all on function public.sells_at_door(uuid), public.door_sales_setup(uuid),
  public.record_door_sales(uuid, jsonb), public.door_sale_link(uuid, jsonb),
  public.door_sale_state(uuid, text), public.record_cash_entry(uuid, jsonb),
  public.door_cashup_figures(uuid, uuid, text, date), public.my_door_cashup(uuid, text, date),
  public.close_door_cashup(uuid, text, date, int, text), public.event_door_cashups(uuid)
  from public, anon;
grant execute on function public.door_sales_setup(uuid), public.record_door_sales(uuid, jsonb),
  public.door_sale_link(uuid, jsonb), public.door_sale_state(uuid, text),
  public.record_cash_entry(uuid, jsonb), public.my_door_cashup(uuid, text, date),
  public.close_door_cashup(uuid, text, date, int, text), public.event_door_cashups(uuid)
  to authenticated;
