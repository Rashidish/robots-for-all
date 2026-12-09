-- Kit store KS-d1 (docs/specs/kit-store.md KS-6): no-fee schools ask for kits. An admin of a
-- verified school in quintile 1 to 3 asks for one kit (a number of them) with a short reason and
-- the school's delivery address; a shop manager reviews the request before it is shown to
-- sponsors (the reason is public text). The public list shows the school's name, province and
-- quintile, the kit, the number and the reason: never the address or who asked. The address is
-- kept only for the delivery and cleared when the request closes. Sponsors pay (KS-d2) and the
-- school confirms delivery (KS-d3) later. Only while the kit_store switch is on.

create type public.kit_request_status as enum
  ('in_review', 'open', 'sponsored', 'delivered', 'declined', 'withdrawn');

create table public.kit_requests (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  kit_id text not null references public.kits (id),
  qty smallint not null check (qty between 1 and 20),
  reason text not null check (char_length(btrim(reason)) between 10 and 300),
  ship_to jsonb,
  status public.kit_request_status not null default 'in_review',
  asked_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 300)
);
create index kit_requests_org on public.kit_requests (organisation_id, created_at desc);
create index kit_requests_open on public.kit_requests (status, created_at);
alter table public.kit_requests enable row level security;
-- No policies: functions only.

/** Statuses that still count as a live request (at most 3 per school). */
create function public.kit_request_live(s public.kit_request_status) returns boolean
language sql immutable
set search_path = ''
as $$ select s in ('in_review', 'open', 'sponsored') $$;

/**
 * The schools the signed-in adult may ask for kits for (admin of a verified school, quintile 1
 * to 3), with their requests. Empty while the store is shut.
 */
create function public.my_kit_request_schools()
returns table (organisation_id uuid, name text, quintile integer, requests jsonb)
language sql stable security definer
set search_path = ''
as $$
  select o.id, o.name, o.quintile,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', r.id, 'kit', r.kit_id, 'kit_name', k.name, 'qty', r.qty,
                     'reason', r.reason, 'status', r.status, 'created_at', r.created_at,
                     'review_note', r.review_note) order by r.created_at desc)
                     from public.kit_requests r join public.kits k on k.id = r.kit_id
                    where r.organisation_id = o.id), '[]'::jsonb)
    from public.organisations o
    join public.organisation_staff s on s.organisation_id = o.id
   where s.user_id = auth.uid() and s.role = 'admin'
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
     and o.kind = 'school' and o.verified_at is not null and o.quintile between 1 and 3
     and public.legal_switch_on('kit_store')
   order by o.name
$$;
revoke all on function public.my_kit_request_schools() from public, anon;
grant execute on function public.my_kit_request_schools() to authenticated;

/** A school's admin asks for kits. Returns the request's id. */
create function public.request_kits(p_org uuid, p_kit text, p_qty integer, p_reason text,
                                    p_ship_to jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  o public.organisations;
  v_id uuid;
begin
  if not public.legal_switch_on('kit_store') then
    raise exception 'the kit store is not open' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'kind', '') = 'learner' or not public.is_org_staff(p_org, true) then
    raise exception 'only the school''s admin asks for kits' using errcode = '42501';
  end if;
  select * into o from public.organisations x where x.id = p_org;
  if o.kind <> 'school' or o.verified_at is null or coalesce(o.quintile, 5) > 3 then
    raise exception 'kits can be asked for by verified no-fee schools (quintile 1 to 3)'
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.kits k where k.id = p_kit and k.status = 'available') then
    raise exception 'this kit is not on sale' using errcode = '22023';
  end if;
  if p_qty is null or p_qty not between 1 and 20 then
    raise exception 'ask for 1 to 20 kits' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 10 and 300 then
    raise exception 'say in 10 to 300 characters what the kits are for' using errcode = '22023';
  end if;
  if (select count(*) from public.kit_requests r
       where r.organisation_id = p_org and public.kit_request_live(r.status)) >= 3 then
    raise exception 'a school has at most 3 requests open at a time' using errcode = '54000';
  end if;
  insert into public.kit_requests (organisation_id, kit_id, qty, reason, ship_to, asked_by)
  values (p_org, p_kit, p_qty, btrim(p_reason), public.clean_ship_to(p_ship_to), auth.uid())
  returning id into v_id;
  return v_id;
end
$$;
revoke all on function public.request_kits(uuid, text, integer, text, jsonb) from public, anon;
grant execute on function public.request_kits(uuid, text, integer, text, jsonb) to authenticated;

/** The school's admin withdraws a request nobody has paid for yet; the address goes. */
create function public.withdraw_kit_request(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.kit_requests r set status = 'withdrawn', ship_to = null
   where r.id = p_id and r.status in ('in_review', 'open')
     and public.is_org_staff(r.organisation_id, true)
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner';
  if not found then
    raise exception 'only your school''s request that nobody has paid for can be withdrawn'
      using errcode = '22023';
  end if;
end
$$;
revoke all on function public.withdraw_kit_request(uuid) from public, anon;
grant execute on function public.withdraw_kit_request(uuid) to authenticated;

/**
 * The open requests sponsors choose from (anyone, signed in or not), oldest first: school name,
 * province, quintile, kit, number, price including VAT, and the reviewed reason. Nothing while
 * the store is shut.
 */
create function public.open_kit_requests()
returns table (id uuid, school text, province text, quintile integer, kit text, kit_name text,
               qty smallint, each_cents integer, reason text, created_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select r.id, o.name, o.province, o.quintile, k.id, k.name, r.qty,
         k.price_cents + round(k.price_cents * s.vat_percent / 100)::integer,
         r.reason, r.created_at
    from public.kit_requests r
    join public.organisations o on o.id = r.organisation_id
    join public.kits k on k.id = r.kit_id and k.status = 'available'
    cross join public.shop_settings s
   where r.status = 'open'
     and public.legal_switch_on('kit_store')
     and coalesce(auth.jwt() ->> 'kind', '') <> 'learner'
   order by r.created_at
   limit 200
$$;
revoke all on function public.open_kit_requests() from public;
grant execute on function public.open_kit_requests() to anon, authenticated;

/** Shop → Kit requests: the requests by status (default: waiting for review). */
create function public.shop_kit_requests_admin(p_status public.kit_request_status default 'in_review')
returns table (id uuid, school text, province text, quintile integer, emis text, kit_name text,
               qty smallint, reason text, status public.kit_request_status,
               created_at timestamptz, review_note text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner sees kit requests' using errcode = '42501';
  end if;
  return query
    select r.id, o.name, o.province, o.quintile, o.emis, k.name, r.qty, r.reason, r.status,
           r.created_at, r.review_note
      from public.kit_requests r
      join public.organisations o on o.id = r.organisation_id
      join public.kits k on k.id = r.kit_id
     where r.status = p_status
     order by r.created_at
     limit 200;
end
$$;
revoke all on function public.shop_kit_requests_admin(public.kit_request_status) from public, anon;
grant execute on function public.shop_kit_requests_admin(public.kit_request_status) to authenticated;

/**
 * A shop manager reviews a request: shown to sponsors (open) or declined with a note the school
 * sees (the address goes). In the audit log.
 */
create function public.shop_review_kit_request(p_id uuid, p_open boolean, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.runs_shop() then
    raise exception 'only a shop manager or owner reviews kit requests' using errcode = '42501';
  end if;
  if not p_open and (v_note is null or char_length(v_note) < 5) then
    raise exception 'say why, for the school' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 300 then
    raise exception 'the note has at most 300 characters' using errcode = '22023';
  end if;
  update public.kit_requests r
     set status = case when p_open then 'open'::public.kit_request_status
                       else 'declined'::public.kit_request_status end,
         ship_to = case when p_open then r.ship_to end,
         reviewed_at = now(), review_note = v_note
   where r.id = p_id and r.status = 'in_review';
  if not found then
    raise exception 'only a request waiting for review can be reviewed' using errcode = '22023';
  end if;
  perform public.write_audit('shop.kit_request_reviewed', 'kit_requests:' || p_id, null,
    jsonb_build_object('open', p_open, 'note', v_note), null);
end
$$;
revoke all on function public.shop_review_kit_request(uuid, boolean, text) from public, anon;
grant execute on function public.shop_review_kit_request(uuid, boolean, text) to authenticated;
