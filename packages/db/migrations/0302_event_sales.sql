-- Event builder EV-k3g (docs/specs/event-builder.md EV-58, EV-42): the merchandise and donations
-- blocks, each with its own module (EV-50) and price item (EV-47).
--
-- Merchandise: the organiser's items (a T-shirt, a kit), each with a price, an optional stock and
--   optional sizes. Bought in the app by signed-in adults only, paid by card through the shop
--   service (apps/shop, the only holder of payment keys), and collected at the event's desk: no
--   delivery, so no address is ever asked for. The organiser marks an order collected.
-- Donations: the organiser switches donations on with a line saying what they are for; an adult
--   gives an amount (R10 to R10 000), on its own or with merchandise.
-- Money: exactly as paid tickets (migration 0284): the database decides what an order costs, the
--   shop service records the provider's verified result. Charging is allowed only where paid
--   tickets are (ticket_charge_block): never for class, school, club or family events; our own
--   events only with the back office's say-so; outside organisers only with their own linked
--   account; and always behind the legal switches event_payments (and event_payments_external).
--   Both switches start off, so nothing can be sold until the lawyer's sign-off is recorded.
-- Children never buy or give: every call needs a signed-in adult.

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('event_merch', 'competitions', 'addon', null, '{competitions}', null, null, false, null),
  ('event_donations', 'competitions', 'addon', null, '{competitions}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select m, k, true
  from unnest(array['event_merch', 'event_donations']) as m,
       unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('event_merch'), ('event_donations');
insert into public.event_services (id, kind, module) values
  ('merchandise', 'block', 'event_merch'),
  ('donations', 'block', 'event_donations');

alter table public.competitions
  add column donations_on boolean not null default false,
  add column donation_note text check (char_length(donation_note) <= 200);

create table public.event_merch_items (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  about text check (char_length(about) <= 200),
  price_cents integer not null check (price_cents between 100 and 1000000),
  -- Null: no limit.
  stock integer check (stock between 0 and 10000),
  sizes text[] not null default '{}' check (cardinality(sizes) <= 8),
  on_sale boolean not null default true,
  created_at timestamptz not null default now()
);
create index event_merch_items_competition on public.event_merch_items (competition_id);
alter table public.event_merch_items enable row level security;
revoke all on public.event_merch_items from public, anon, authenticated;

create table public.event_sale_orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^M-[0-9]{4}-[A-HJ-NP-Z2-9]{6}$'),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  buyer_user uuid not null references auth.users (id) on delete cascade,
  -- [{item, name, size, qty, unit_cents}], prices as they were when ordered.
  lines jsonb not null default '[]' check (jsonb_typeof(lines) = 'array'),
  donation_cents integer not null default 0
    check (donation_cents = 0 or donation_cents between 1000 and 1000000),
  total_cents integer not null check (total_cents > 0),
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'paid', 'cancelled')),
  -- Where the money goes: null is Robots For All; otherwise the organiser's account (EV-42).
  payee_org uuid references public.organisations (id) on delete set null,
  provider text,
  provider_ref text,
  created_at timestamptz not null default now(),
  -- A card order holds its stock until then.
  expires_at timestamptz not null default now() + interval '30 minutes',
  paid_at timestamptz,
  collected_at timestamptz,
  unique (provider, provider_ref)
);
create index event_sale_orders_competition on public.event_sale_orders (competition_id, status);
create index event_sale_orders_buyer on public.event_sale_orders (buyer_user);
alter table public.event_sale_orders enable row level security;
revoke all on public.event_sale_orders from public, anon, authenticated;

/** A new order reference, e.g. M-2027-7KQ4MZ. */
create function public.new_sale_reference() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_ref text;
begin
  loop
    v_ref := 'M-' || to_char(now() at time zone 'Africa/Johannesburg', 'YYYY') || '-';
    for i in 1..6 loop
      v_ref := v_ref || substr(v_letters, 1 + floor(random() * length(v_letters))::int, 1);
    end loop;
    exit when not exists (select 1 from public.event_sale_orders o where o.reference = v_ref);
  end loop;
  return v_ref;
end
$$;

/** How many of an item are sold or held now (paid orders, and card orders still in time). */
create function public.merch_taken(p_item uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce(sum((l->>'qty')::int), 0)::int
    from public.event_sale_orders o, jsonb_array_elements(o.lines) l
   where l->>'item' = p_item::text
     and (o.status = 'paid' or (o.status = 'awaiting_payment' and o.expires_at > now()))
$$;

/** Only the event's organiser sets up its sales, and only while that block is on. */
create function public.sales_guard(p_comp uuid, p_module text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser sets up its sales' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, p_module) then
    raise exception 'this block is switched off for this event' using errcode = '42501';
  end if;
end
$$;

/**
 * The event's shop for a signed-in adult who can see it: items on sale with what is left,
 * donations, whether it can take money now (and why not), and the adult's own orders. The
 * organiser also gets every item and every order (buyers by display name). Null for anyone else.
 */
create function public.event_sales(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_me uuid := public.current_adult();
  v_edit boolean := public.confirms_results(p_comp);
  v_merch boolean := public.event_module_on(p_comp, 'event_merch');
  v_give boolean := public.event_module_on(p_comp, 'event_donations');
begin
  if v_me is null then return null; end if;
  select * into c from public.competitions where id = p_comp;
  if not found or not (v_edit or public.can_see_competition(p_comp)) then return null; end if;
  if not (v_merch or v_give) then return null; end if;
  return jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'can_edit', v_edit,
    'merch_on', v_merch,
    'donations_on', v_give and c.donations_on,
    'donations_set', v_give,
    'donation_note', c.donation_note,
    'charge_block', public.ticket_charge_block(p_comp),
    'items', case when v_merch then (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'name', i.name, 'about', i.about, 'price_cents', i.price_cents,
        'sizes', to_jsonb(i.sizes), 'on_sale', i.on_sale, 'stock', i.stock,
        'left', case when i.stock is null then null
                     else greatest(0, i.stock - public.merch_taken(i.id)) end)
        order by i.created_at), '[]')
        from public.event_merch_items i
       where i.competition_id = p_comp and (i.on_sale or v_edit)) else '[]'::jsonb end,
    'mine', (select coalesce(jsonb_agg(jsonb_build_object(
        'reference', o.reference, 'lines', o.lines, 'donation_cents', o.donation_cents,
        'total_cents', o.total_cents, 'status', o.status, 'collected', o.collected_at is not null,
        'created_at', o.created_at) order by o.created_at desc), '[]')
        from public.event_sale_orders o
       where o.competition_id = p_comp and o.buyer_user = v_me and o.status <> 'cancelled'),
    'orders', case when v_edit then (select coalesce(jsonb_agg(jsonb_build_object(
        'reference', o.reference, 'buyer', coalesce(a.display_name, '?'), 'lines', o.lines,
        'donation_cents', o.donation_cents, 'total_cents', o.total_cents,
        'collected', o.collected_at is not null) order by o.paid_at desc), '[]')
        from public.event_sale_orders o left join public.adults a on a.user_id = o.buyer_user
       where o.competition_id = p_comp and o.status = 'paid') end,
    'totals', case when v_edit then (select jsonb_build_object(
        'orders', count(*)::int,
        'merch_cents', coalesce(sum(o.total_cents - o.donation_cents), 0)::int,
        'donation_cents', coalesce(sum(o.donation_cents), 0)::int)
        from public.event_sale_orders o
       where o.competition_id = p_comp and o.status = 'paid') end);
end
$$;

/** The events with sales open to the caller (for card links). */
create function public.events_with_sales() returns uuid[]
language sql stable security definer
set search_path = ''
as $$
  select coalesce(array_agg(c.id), '{}')
    from public.competitions c
   where public.current_adult() is not null
     and c.status = 'open' and c.hidden_at is null
     and ((public.event_module_on(c.id, 'event_merch')
           and exists (select 1 from public.event_merch_items i
                        where i.competition_id = c.id and i.on_sale))
       or (public.event_module_on(c.id, 'event_donations') and c.donations_on))
     and (public.confirms_results(c.id) or public.can_see_competition(c.id))
$$;

/** Adds (p_id null) or changes an item. Returns its id. */
create function public.save_merch_item(p_comp uuid, p_id uuid, p jsonb) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p->>'name', ''));
  v_about text := nullif(btrim(coalesce(p->>'about', '')), '');
  v_price int := (p->>'price_cents')::int;
  v_stock int := nullif(p->>'stock', '')::int;
  v_sizes text[] := coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(
                      coalesce(p->'sizes', '[]')) x where btrim(x) <> ''), '{}');
  v_on boolean := coalesce((p->>'on_sale')::boolean, true);
  v_id uuid := p_id;
begin
  perform public.sales_guard(p_comp, 'event_merch');
  if char_length(v_name) not between 2 and 60 or public.words_flagged(v_name)
     or (v_about is not null and (char_length(v_about) > 200 or public.words_flagged(v_about))) then
    raise exception 'check the item''s name and words' using errcode = '22023';
  end if;
  if v_price is null or v_price not between 100 and 1000000 then
    raise exception 'a price is R1 to R10 000' using errcode = '22023';
  end if;
  if v_stock is not null and v_stock not between 0 and 10000 then
    raise exception 'stock is 0 to 10 000' using errcode = '22023';
  end if;
  if cardinality(v_sizes) > 8 or exists (select 1 from unnest(v_sizes) s where char_length(s) > 10) then
    raise exception 'at most 8 sizes of 10 letters' using errcode = '22023';
  end if;
  if v_id is null then
    if (select count(*) from public.event_merch_items i where i.competition_id = p_comp) >= 30 then
      raise exception 'an event has at most 30 items' using errcode = '22023';
    end if;
    insert into public.event_merch_items (competition_id, name, about, price_cents, stock, sizes, on_sale)
    values (p_comp, v_name, v_about, v_price, v_stock, v_sizes, v_on) returning id into v_id;
  else
    update public.event_merch_items
       set name = v_name, about = v_about, price_cents = v_price, stock = v_stock,
           sizes = v_sizes, on_sale = v_on
     where id = v_id and competition_id = p_comp;
    if not found then raise exception 'no such item' using errcode = '22023'; end if;
  end if;
  return v_id;
end
$$;

/** The organiser switches donations on or off, with what they are for. */
create function public.set_event_donations(p_comp uuid, p_on boolean, p_note text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform public.sales_guard(p_comp, 'event_donations');
  if v_note is not null and (char_length(v_note) > 200 or public.words_flagged(v_note)) then
    raise exception 'check what the donations are for' using errcode = '22023';
  end if;
  if coalesce(p_on, false) and v_note is null then
    raise exception 'say what the donations are for' using errcode = '22023';
  end if;
  update public.competitions set donations_on = coalesce(p_on, false), donation_note = v_note
   where id = p_comp;
  perform public.write_audit('events.donations', 'competition:' || p_comp, null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;

/**
 * A signed-in adult orders: p_lines [{item, size, qty}] and/or a donation in cents. The database
 * prices it, holds the stock for 30 minutes and returns the order to pay by card.
 */
create function public.sale_order_create(p_comp uuid, p_lines jsonb, p_donation_cents int)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_me uuid := public.current_adult();
  v_line jsonb;
  v_item public.event_merch_items;
  v_qty int;
  v_size text;
  v_lines jsonb := '[]';
  v_total int := 0;
  v_give int := coalesce(p_donation_cents, 0);
  v_block text;
  o public.event_sale_orders;
begin
  if v_me is null then raise exception 'sign in as an adult to buy' using errcode = '42501'; end if;
  select * into c from public.competitions where id = p_comp;
  if not found or c.status <> 'open' or c.hidden_at is not null or now() > c.closes_at
     or not (public.confirms_results(p_comp) or public.can_see_competition(p_comp)) then
    raise exception 'this event is not selling' using errcode = '22023';
  end if;
  v_block := public.ticket_charge_block(p_comp);
  if v_block is not null then raise exception '%', v_block using errcode = '42501'; end if;
  p_lines := coalesce(p_lines, '[]');
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) > 10 then
    raise exception 'at most 10 lines' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 0 and not public.event_module_on(p_comp, 'event_merch') then
    raise exception 'merchandise is switched off for this event' using errcode = '42501';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_item from public.event_merch_items i
     where i.id::text = v_line->>'item' and i.competition_id = p_comp and i.on_sale for update;
    if v_item.id is null then raise exception 'that item is not on sale' using errcode = '22023'; end if;
    v_qty := (v_line->>'qty')::int;
    if v_qty is null or v_qty not between 1 and 20 then
      raise exception 'buy 1 to 20 of an item' using errcode = '22023';
    end if;
    v_size := nullif(btrim(coalesce(v_line->>'size', '')), '');
    if (cardinality(v_item.sizes) > 0) <> (v_size is not null)
       or (v_size is not null and not v_size = any (v_item.sizes)) then
      raise exception 'pick a size of %', v_item.name using errcode = '22023';
    end if;
    if v_item.stock is not null and public.merch_taken(v_item.id) + v_qty > v_item.stock then
      raise exception 'not enough % left', v_item.name using errcode = '22023';
    end if;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object('item', v_item.id, 'name', v_item.name,
      'size', v_size, 'qty', v_qty, 'unit_cents', v_item.price_cents));
    v_total := v_total + v_qty * v_item.price_cents;
  end loop;
  if v_give <> 0 then
    if not (public.event_module_on(p_comp, 'event_donations') and c.donations_on) then
      raise exception 'this event takes no donations' using errcode = '42501';
    end if;
    if v_give not between 1000 and 1000000 then
      raise exception 'a donation is R10 to R10 000' using errcode = '22023';
    end if;
  end if;
  v_total := v_total + v_give;
  if v_total = 0 then raise exception 'choose something to buy or give' using errcode = '22023'; end if;
  insert into public.event_sale_orders (reference, competition_id, buyer_user, lines,
      donation_cents, total_cents, payee_org)
    values (public.new_sale_reference(), p_comp, v_me, v_lines, v_give, v_total,
      case when c.official then null else c.organisation_id end)
    returning * into o;
  return jsonb_build_object('reference', o.reference, 'total_cents', o.total_cents,
    'status', o.status);
end
$$;

/** The buyer cancels an order still waiting for payment (its stock is free again). */
create function public.cancel_sale_order(p_reference text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  update public.event_sale_orders set status = 'cancelled'
   where reference = upper(btrim(p_reference)) and buyer_user = public.current_adult()
     and status = 'awaiting_payment';
  if not found then raise exception 'no order waiting to cancel' using errcode = '22023'; end if;
end
$$;

/** The organiser marks a paid order collected at the desk (or not). */
create function public.mark_sale_collected(p_reference text, p_collected boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.event_sale_orders;
begin
  select * into o from public.event_sale_orders where reference = upper(btrim(p_reference));
  if o.id is null or not public.confirms_results(o.competition_id) then
    raise exception 'only the event''s organiser marks orders collected' using errcode = '42501';
  end if;
  if o.status <> 'paid' then raise exception 'this order is not paid' using errcode = '22023'; end if;
  update public.event_sale_orders
     set collected_at = case when coalesce(p_collected, true) then now() end where id = o.id;
end
$$;

/** The event of one of the caller's own orders (the card page comes back with the reference only). */
create function public.sale_order_event(p_reference text) returns uuid
language sql stable security definer
set search_path = ''
as $$
  select o.competition_id from public.event_sale_orders o
   where o.reference = upper(btrim(p_reference)) and o.buyer_user = public.current_adult()
$$;

-- --- For the shop service (service role) ---------------------------------------------------

/** The order an adult is about to pay by card, with where the money goes; or null. */
create function public.sale_pay_view(p_reference text, p_adult uuid) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('reference', o.reference, 'status', o.status,
    'total_cents', o.total_cents, 'expired', o.expires_at <= now(),
    'payee', (select jsonb_build_object('provider', a.provider, 'account', a.account_ref)
                from public.organiser_pay_accounts a where a.organisation_id = o.payee_org))
    from public.event_sale_orders o
   where o.reference = upper(btrim(p_reference)) and o.buyer_user = p_adult
$$;

/** The checkout has started; returns the amount owed. */
create function public.sale_payment_start(p_reference text, p_adult uuid, p_provider text,
  p_provider_ref text) returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.event_sale_orders;
begin
  select * into o from public.event_sale_orders x
   where x.reference = upper(btrim(p_reference)) and x.buyer_user = p_adult for update;
  if o.id is null then raise exception 'no such order' using errcode = '42501'; end if;
  if o.status <> 'awaiting_payment' then
    raise exception 'this order is not waiting for payment' using errcode = '22023';
  end if;
  if o.expires_at <= now() then
    raise exception 'this order''s time ran out: start again' using errcode = '22023';
  end if;
  if public.ticket_charge_block(o.competition_id) is not null then
    raise exception 'sales are not open' using errcode = '42501';
  end if;
  update public.event_sale_orders set provider = p_provider, provider_ref = p_provider_ref
   where id = o.id;
  return o.total_cents;
end
$$;

/**
 * The provider's verified result. Null when the payment is not an event sale (the shop service then
 * tries its other orders); otherwise the order's status. Paid only if the amount matches.
 */
create function public.sale_payment_result(p_provider text, p_provider_ref text,
  p_succeeded boolean, p_amount_cents integer) returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare o public.event_sale_orders;
begin
  select * into o from public.event_sale_orders x
   where x.provider = p_provider and x.provider_ref = p_provider_ref for update;
  if o.id is null then return null; end if;
  if o.status <> 'awaiting_payment' or not p_succeeded then return o.status; end if;
  if p_amount_cents is distinct from o.total_cents then
    raise exception 'the amount paid does not match the order' using errcode = '22023';
  end if;
  -- Paid after its hold ran out still counts: the money was taken.
  update public.event_sale_orders set status = 'paid', paid_at = now() where id = o.id;
  perform public.write_audit('events.sale_paid', 'event_sale_order:' || o.reference, null,
    jsonb_build_object('provider', p_provider, 'total_cents', p_amount_cents,
      'donation_cents', o.donation_cents), null);
  return 'paid';
end
$$;

revoke all on function public.new_sale_reference(), public.merch_taken(uuid),
  public.sales_guard(uuid, text), public.event_sales(uuid), public.events_with_sales(),
  public.save_merch_item(uuid, uuid, jsonb), public.set_event_donations(uuid, boolean, text),
  public.sale_order_create(uuid, jsonb, int), public.cancel_sale_order(text),
  public.mark_sale_collected(text, boolean), public.sale_order_event(text),
  public.sale_pay_view(text, uuid),
  public.sale_payment_start(text, uuid, text, text),
  public.sale_payment_result(text, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.event_sales(uuid), public.events_with_sales(),
  public.save_merch_item(uuid, uuid, jsonb), public.set_event_donations(uuid, boolean, text),
  public.sale_order_create(uuid, jsonb, int), public.cancel_sale_order(text),
  public.mark_sale_collected(text, boolean), public.sale_order_event(text) to authenticated;
grant execute on function public.sale_pay_view(text, uuid),
  public.sale_payment_start(text, uuid, text, text),
  public.sale_payment_result(text, text, boolean, integer) to service_role;
