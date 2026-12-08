-- Kit store KS-a1 (docs/specs/kit-store.md KS-1, KS-9, KS-10): kits made from catalogue parts,
-- the store's money settings, and the switch. Adults only; learners never see the store.
--
-- The store waits for the lawyer (the checkout wording, KS-7), so the server side is behind the
-- legal switch `kit_store` (migration 0091), which starts off; the site feature `store` hides the
-- pages as well. While the switch is off, store_kits() lists nothing, whatever the kits say.
--
-- Money is kept in whole cents (no rounding surprises): a kit's price is before VAT; VAT and the
-- delivery fee come from the settings when a price is shown, so changing VAT changes every kit.
-- Every value here is a setting the owner changes later (the funding model isn't decided).

insert into public.legal_switches (key, about, review_ref) values
  ('kit_store',
   'Kit store: adults see kit prices, add kits to a cart and ask for quotes (and later pay). Waits for the checkout wording: Consumer Protection Act and ECTA cooling-off, returns and refunds (kit store KS-7).',
   'Kit store checkout (kit store KS-7)');

/** One row of store settings (KS-9). */
create table public.shop_settings (
  id boolean primary key default true check (id),
  vat_percent numeric(5, 2) not null default 15 check (vat_percent between 0 and 30),
  -- Delivery fee by the kit's weight band, before VAT.
  delivery_small_cents integer not null default 0 check (delivery_small_cents between 0 and 1000000),
  delivery_medium_cents integer not null default 0 check (delivery_medium_cents between 0 and 1000000),
  delivery_large_cents integer not null default 0 check (delivery_large_cents between 0 and 1000000),
  -- For the margin view only (KS cost section): what the owner adds on top of the partner's cost.
  margin_percent numeric(5, 2) not null default 0 check (margin_percent between 0 and 200),
  delivery_days text check (delivery_days is null or char_length(btrim(delivery_days)) between 1 and 40),
  quote_valid_days smallint not null default 30 check (quote_valid_days between 1 and 90),
  partner_name text check (partner_name is null or char_length(btrim(partner_name)) between 2 and 80),
  -- The seller's details printed on quotes and invoices (KS-4).
  company_name text check (company_name is null or char_length(btrim(company_name)) between 2 and 120),
  company_address text check (company_address is null or char_length(btrim(company_address)) between 5 and 300),
  company_email text check (company_email is null or company_email ~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'),
  vat_number text check (vat_number is null or vat_number ~ '^4[0-9]{9}$'),
  bank_details text check (bank_details is null or char_length(btrim(bank_details)) between 10 and 400),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
alter table public.shop_settings enable row level security;
revoke all on public.shop_settings from public, anon, authenticated;
insert into public.shop_settings default values;

create type public.kit_kind as enum ('robot', 'class', 'refill');
create type public.kit_status as enum ('available', 'sold_out', 'coming_soon', 'retired');
create type public.kit_weight as enum ('small', 'medium', 'large');

/** A kit: a box of catalogue parts with one price (KS-1). */
create table public.kits (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 60),
  kind public.kit_kind not null,
  name text not null check (char_length(btrim(name)) between 3 and 80),
  about text check (about is null or char_length(btrim(about)) between 3 and 300),
  -- The robot recipe (robot kits) or lesson (class kits) it is made for, if any.
  source text check (source is null or source ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  -- Class kits: how many groups one kit serves.
  groups smallint check (groups is null or groups between 1 and 20),
  price_cents integer not null check (price_cents between 100 and 10000000),
  weight public.kit_weight not null default 'small',
  partner_sku text check (partner_sku is null or partner_sku ~ '^[A-Za-z0-9._-]{1,40}$'),
  status public.kit_status not null default 'coming_soon',
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null,
  check ((kind = 'class') = (groups is not null))
);
alter table public.kits enable row level security;
revoke all on public.kits from public, anon, authenticated;

/** What is in a kit: catalogue part ids (content/parts/catalogue.json) and how many. */
create table public.kit_parts (
  kit_id text not null references public.kits (id) on delete cascade,
  part text not null check (part ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(part) <= 60),
  qty smallint not null check (qty between 1 and 500),
  primary key (kit_id, part)
);
alter table public.kit_parts enable row level security;
revoke all on public.kit_parts from public, anon, authenticated;

/** Who runs the store in the back office: shop managers and owners (super admins hold both). */
create function public.runs_shop() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.has_role('shop_manager') or public.has_role('owner')
$$;
revoke all on function public.runs_shop() from public, anon;
grant execute on function public.runs_shop() to authenticated;

/** Every kit with its parts, for the back office. */
create function public.shop_kits_admin()
returns table (id text, kind public.kit_kind, name text, about text, source text, groups smallint,
               price_cents integer, weight public.kit_weight, partner_sku text,
               status public.kit_status, parts jsonb, updated_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner sees the kits' using errcode = '42501';
  end if;
  return query
    select k.id, k.kind, k.name, k.about, k.source, k.groups, k.price_cents, k.weight,
           k.partner_sku, k.status,
           coalesce((select jsonb_agg(jsonb_build_object('part', p.part, 'qty', p.qty) order by p.part)
                       from public.kit_parts p where p.kit_id = k.id), '[]'::jsonb),
           k.updated_at
      from public.kits k
     order by k.status = 'retired', k.kind, k.name;
end
$$;
revoke all on function public.shop_kits_admin() from public, anon;
grant execute on function public.shop_kits_admin() to authenticated;

/**
 * Adds or changes a kit and its parts (shop managers and owners). Parts are a list of
 * {"part": "<catalogue id>", "qty": n}, 1 to 60 of them, each part once; the back office checks the
 * ids against the catalogue before calling. Audited with the old and new kit.
 */
create function public.save_kit(
  p_id text, p_kind public.kit_kind, p_name text, p_about text, p_source text, p_groups smallint,
  p_price_cents integer, p_weight public.kit_weight, p_partner_sku text, p_status public.kit_status,
  p_parts jsonb
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_item jsonb;
  v_seen text[] := '{}';
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner changes kits' using errcode = '42501';
  end if;
  if jsonb_typeof(p_parts) <> 'array' or jsonb_array_length(p_parts) not between 1 and 60 then
    raise exception 'a kit has 1 to 60 parts' using errcode = '22023';
  end if;
  for v_item in select * from jsonb_array_elements(p_parts) loop
    if jsonb_typeof(v_item -> 'part') <> 'string' or jsonb_typeof(v_item -> 'qty') <> 'number' then
      raise exception 'each part needs a part id and a quantity' using errcode = '22023';
    end if;
    if (v_item ->> 'part') = any (v_seen) then
      raise exception 'part % is listed twice', v_item ->> 'part' using errcode = '22023';
    end if;
    v_seen := v_seen || (v_item ->> 'part');
  end loop;

  select to_jsonb(k) || jsonb_build_object('parts',
           (select jsonb_agg(jsonb_build_object('part', p.part, 'qty', p.qty) order by p.part)
              from public.kit_parts p where p.kit_id = k.id))
    into v_before from public.kits k where k.id = p_id for update;

  insert into public.kits as k (id, kind, name, about, source, groups, price_cents, weight,
                                partner_sku, status, updated_at, updated_by)
  values (p_id, p_kind, btrim(p_name), nullif(btrim(p_about), ''), nullif(btrim(p_source), ''),
          p_groups, p_price_cents, p_weight, nullif(btrim(p_partner_sku), ''), p_status, now(),
          auth.uid())
  on conflict (id) do update
     set kind = excluded.kind, name = excluded.name, about = excluded.about,
         source = excluded.source, groups = excluded.groups, price_cents = excluded.price_cents,
         weight = excluded.weight, partner_sku = excluded.partner_sku, status = excluded.status,
         updated_at = now(), updated_by = auth.uid();

  delete from public.kit_parts where kit_id = p_id;
  insert into public.kit_parts (kit_id, part, qty)
    select p_id, e ->> 'part', (e ->> 'qty')::smallint from jsonb_array_elements(p_parts) e;

  perform public.write_audit('shop.kit_save', 'kits:' || p_id, v_before,
    jsonb_build_object('kind', p_kind, 'name', p_name, 'price_cents', p_price_cents,
                       'status', p_status, 'parts', p_parts), null);
end
$$;
revoke all on function public.save_kit(text, public.kit_kind, text, text, text, smallint, integer,
  public.kit_weight, text, public.kit_status, jsonb) from public, anon;
grant execute on function public.save_kit(text, public.kit_kind, text, text, text, smallint,
  integer, public.kit_weight, text, public.kit_status, jsonb) to authenticated;

/** The store settings, for the back office (with whether the kit_store switch is on). */
create function public.shop_settings_view() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner sees the store settings' using errcode = '42501';
  end if;
  return (select to_jsonb(s) - 'id' - 'updated_by' from public.shop_settings s)
         || jsonb_build_object('switch_on', public.legal_switch_on('kit_store'));
end
$$;
revoke all on function public.shop_settings_view() from public, anon;
grant execute on function public.shop_settings_view() to authenticated;

/**
 * Saves the store settings (KS-9). Only the keys given change; unknown keys are refused. The
 * switch itself is the legal switch, changed on the Legal switches page.
 */
create function public.save_shop_settings(p jsonb) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before public.shop_settings;
  v_after public.shop_settings;
  v_keys text[] := array['vat_percent', 'delivery_small_cents', 'delivery_medium_cents',
    'delivery_large_cents', 'margin_percent', 'delivery_days', 'quote_valid_days', 'partner_name',
    'company_name', 'company_address', 'company_email', 'vat_number', 'bank_details'];
  v_key text;
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner changes the store settings' using errcode = '42501';
  end if;
  if jsonb_typeof(p) <> 'object' then
    raise exception 'settings must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p) loop
    if not v_key = any (v_keys) then
      raise exception 'unknown setting %', v_key using errcode = '22023';
    end if;
  end loop;
  select * into v_before from public.shop_settings for update;
  v_after := jsonb_populate_record(v_before, p);
  update public.shop_settings s
     set vat_percent = v_after.vat_percent,
         delivery_small_cents = v_after.delivery_small_cents,
         delivery_medium_cents = v_after.delivery_medium_cents,
         delivery_large_cents = v_after.delivery_large_cents,
         margin_percent = v_after.margin_percent,
         delivery_days = nullif(btrim(v_after.delivery_days), ''),
         quote_valid_days = v_after.quote_valid_days,
         partner_name = nullif(btrim(v_after.partner_name), ''),
         company_name = nullif(btrim(v_after.company_name), ''),
         company_address = nullif(btrim(v_after.company_address), ''),
         company_email = nullif(btrim(v_after.company_email), ''),
         vat_number = nullif(btrim(v_after.vat_number), ''),
         bank_details = nullif(btrim(v_after.bank_details), ''),
         updated_at = now(), updated_by = auth.uid()
   where s.id;
  perform public.write_audit('shop.settings', 'shop_settings',
    to_jsonb(v_before) - 'id' - 'updated_by' - 'updated_at',
    to_jsonb(v_after) - 'id' - 'updated_by' - 'updated_at', null);
end
$$;
revoke all on function public.save_shop_settings(jsonb) from public, anon;
grant execute on function public.save_shop_settings(jsonb) to authenticated;

/**
 * The kits on sale, for the store pages (KS-1, KS-10): nothing while the kit_store switch is off,
 * and nothing for a learner's session. Prices come from here only (never from the page): before
 * VAT, the VAT and the delivery fee for the kit's weight band, all in cents.
 */
create function public.store_kits()
returns table (id text, kind public.kit_kind, name text, about text, source text, groups smallint,
               status public.kit_status, price_cents integer, vat_cents integer,
               delivery_cents integer, parts jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  s public.shop_settings;
begin
  -- Any learner's session, even an old one, gets nothing (KS-10).
  if not public.legal_switch_on('kit_store') or coalesce(auth.jwt() ->> 'kind', '') = 'learner' then
    return;
  end if;
  select * into s from public.shop_settings;
  return query
    select k.id, k.kind, k.name, k.about, k.source, k.groups, k.status, k.price_cents,
           round(k.price_cents * s.vat_percent / 100)::integer,
           case k.weight when 'small' then s.delivery_small_cents
                         when 'medium' then s.delivery_medium_cents
                         else s.delivery_large_cents end,
           coalesce((select jsonb_agg(jsonb_build_object('part', p.part, 'qty', p.qty) order by p.part)
                       from public.kit_parts p where p.kit_id = k.id), '[]'::jsonb)
      from public.kits k
     where k.status <> 'retired'
     order by k.kind, k.name;
end
$$;
revoke all on function public.store_kits() from public;
grant execute on function public.store_kits() to anon, authenticated;
