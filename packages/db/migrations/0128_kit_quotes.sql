-- Kit store KS-a3 (docs/specs/kit-store.md KS-4): quotes for schools and families. A signed-in
-- adult (never a learner's session) asks for a quote for the kits in their cart; the database
-- prices it from the kits and the store settings (never from the page), gives it a reference and
-- keeps a copy of the seller's details, so the quote prints the same later. A quote holds no
-- name, address or phone: who it is for is written on the printout, not stored. Quotes go with
-- the adult's account when it is deleted. Nothing is paid here (KS-b adds EFT, purchase orders
-- and marking paid).

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^Q-[0-9]{4}-[A-HJ-NP-Z2-9]{6}$'),
  adult uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  valid_until date not null,
  -- [{ kit, name, qty, price_cents, vat_cents }]: each kit as priced when the quote was made.
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and jsonb_array_length(lines) between 1 and 30),
  subtotal_cents integer not null check (subtotal_cents >= 0),
  vat_cents integer not null check (vat_cents >= 0),
  delivery_cents integer not null check (delivery_cents >= 0),
  total_cents integer not null check (total_cents = subtotal_cents + vat_cents + delivery_cents),
  vat_percent numeric(5, 2) not null,
  -- The seller's details from the store settings when the quote was made.
  seller jsonb not null
);
create index quotes_adult on public.quotes (adult, created_at desc);
alter table public.quotes enable row level security;
-- No policies: quotes are read and written through the functions below only.

/** A new quote reference, e.g. Q-2026-7KQ4MZ (no 0/O or 1/I to misread). */
create function public.new_quote_reference() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  v_letters constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_ref text;
begin
  loop
    v_ref := 'Q-' || to_char(now() at time zone 'Africa/Johannesburg', 'YYYY') || '-';
    for i in 1..6 loop
      v_ref := v_ref || substr(v_letters, 1 + floor(random() * length(v_letters))::int, 1);
    end loop;
    exit when not exists (select 1 from public.quotes q where q.reference = v_ref);
  end loop;
  return v_ref;
end
$$;
revoke all on function public.new_quote_reference() from public, anon, authenticated;

/**
 * Makes a quote for the kits given ([{ kit, qty }], 1 to 30 kits, 1 to 99 each) and returns its
 * reference. Only while the kit_store switch is on, only for a signed-in adult account (never a
 * learner's session), only kits that are available, and at most 20 quotes a day per adult.
 */
create function public.create_quote(p_items jsonb) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.shop_settings;
  v_item jsonb;
  v_kit public.kits;
  v_qty integer;
  v_seen text[] := '{}';
  v_lines jsonb := '[]'::jsonb;
  v_sub integer := 0;
  v_vat integer := 0;
  v_unit_vat integer;
  v_delivery integer := 0;
  v_fee integer;
  v_ref text;
begin
  if not public.legal_switch_on('kit_store') then
    raise exception 'the kit store is not open' using errcode = '42501';
  end if;
  if auth.uid() is null or coalesce(auth.jwt() ->> 'kind', '') = 'learner'
     or not exists (select 1 from public.adults a where a.user_id = auth.uid()) then
    raise exception 'only a signed-in adult asks for a quote' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 30 then
    raise exception 'a quote has 1 to 30 kits' using errcode = '22023';
  end if;
  if (select count(*) from public.quotes q
       where q.adult = auth.uid() and q.created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many quotes today; try again tomorrow' using errcode = '54000';
  end if;
  select * into s from public.shop_settings;
  for v_item in select * from jsonb_array_elements(p_items) loop
    select * into v_kit from public.kits k where k.id = v_item ->> 'kit';
    if not found or v_kit.status <> 'available' then
      raise exception 'kit % is not on sale', v_item ->> 'kit' using errcode = '22023';
    end if;
    if v_kit.id = any (v_seen) then
      raise exception 'kit % is listed twice', v_kit.id using errcode = '22023';
    end if;
    v_seen := v_seen || v_kit.id;
    v_qty := case when jsonb_typeof(v_item -> 'qty') = 'number' then (v_item ->> 'qty')::numeric::integer end;
    if v_qty is null or v_qty not between 1 and 99 or (v_item ->> 'qty')::numeric <> v_qty then
      raise exception 'each kit needs a number from 1 to 99' using errcode = '22023';
    end if;
    v_unit_vat := round(v_kit.price_cents * s.vat_percent / 100)::integer;
    v_fee := case v_kit.weight when 'small' then s.delivery_small_cents
                               when 'medium' then s.delivery_medium_cents
                               else s.delivery_large_cents end;
    v_sub := v_sub + v_kit.price_cents * v_qty;
    v_vat := v_vat + v_unit_vat * v_qty;
    v_delivery := greatest(v_delivery, v_fee);
    v_lines := v_lines || jsonb_build_object('kit', v_kit.id, 'name', v_kit.name, 'qty', v_qty,
                                             'price_cents', v_kit.price_cents, 'vat_cents', v_unit_vat);
  end loop;
  v_ref := public.new_quote_reference();
  insert into public.quotes (reference, adult, valid_until, lines, subtotal_cents, vat_cents,
                             delivery_cents, total_cents, vat_percent, seller)
  values (v_ref, auth.uid(),
          ((now() at time zone 'Africa/Johannesburg')::date + s.quote_valid_days),
          v_lines, v_sub, v_vat, v_delivery, v_sub + v_vat + v_delivery, s.vat_percent,
          jsonb_build_object('company_name', s.company_name, 'company_address', s.company_address,
                             'company_email', s.company_email, 'vat_number', s.vat_number,
                             'bank_details', s.bank_details, 'delivery_days', s.delivery_days));
  return v_ref;
end
$$;
revoke all on function public.create_quote(jsonb) from public, anon;
grant execute on function public.create_quote(jsonb) to authenticated;

/** One quote, for the adult who asked for it (or a shop manager or owner); null otherwise. */
create function public.quote_view(p_reference text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select to_jsonb(q) - 'id' - 'adult'
    from public.quotes q
   where q.reference = upper(btrim(p_reference))
     and auth.uid() is not null
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
     and (q.adult = auth.uid() or public.runs_shop())
$$;
revoke all on function public.quote_view(text) from public, anon;
grant execute on function public.quote_view(text) to authenticated;

/** The adult's own quotes, newest first. */
create function public.my_quotes()
returns table (reference text, created_at timestamptz, valid_until date, total_cents integer, kits integer)
language sql stable security definer
set search_path = ''
as $$
  select q.reference, q.created_at, q.valid_until, q.total_cents, jsonb_array_length(q.lines)
    from public.quotes q
   where q.adult = auth.uid() and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
   order by q.created_at desc
   limit 50
$$;
revoke all on function public.my_quotes() from public, anon;
grant execute on function public.my_quotes() to authenticated;

/** Shop → Quotes: the latest quotes, to match an EFT payment or a purchase order to a reference. */
create function public.shop_quotes_admin(p_reference text default null)
returns table (reference text, created_at timestamptz, valid_until date, total_cents integer,
               lines jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner sees the quotes' using errcode = '42501';
  end if;
  return query
    select q.reference, q.created_at, q.valid_until, q.total_cents, q.lines
      from public.quotes q
     where p_reference is null or q.reference = upper(btrim(p_reference))
     order by q.created_at desc
     limit 200;
end
$$;
revoke all on function public.shop_quotes_admin(text) from public, anon;
grant execute on function public.shop_quotes_admin(text) to authenticated;
