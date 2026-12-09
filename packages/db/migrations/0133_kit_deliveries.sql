-- Kit store KS-d3 (docs/specs/kit-store.md KS-6, KS-8): the school confirms a sponsored delivery
-- and says how many learners will use the kits; the sponsor is emailed (by the notify service,
-- which reads the sponsor's own address from their account and keeps nothing); and the kits
-- delivered and learners reached go into impact reporting as counts for the school's province,
-- quintile and area (`kits_delivered`, `sponsored_learners`). The school's address goes once
-- the kits are delivered.

alter table public.kit_requests
  add column delivered_at timestamptz,
  add column learners integer check (learners is null or learners between 1 and 5000),
  add column sponsor_told_at timestamptz;

/** The school's admin confirms the kits arrived and how many learners will use them. */
create function public.confirm_kit_delivery(p_id uuid, p_learners integer) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  r public.kit_requests;
begin
  if coalesce(auth.jwt() ->> 'kind', '') = 'learner' then
    raise exception 'only the school''s admin confirms a delivery' using errcode = '42501';
  end if;
  select * into r from public.kit_requests x where x.id = p_id for update;
  if r.id is null or not public.is_org_staff(r.organisation_id, true) then
    raise exception 'only the school''s admin confirms a delivery' using errcode = '42501';
  end if;
  if r.status <> 'sponsored' then
    raise exception 'only sponsored kits can be confirmed as delivered' using errcode = '22023';
  end if;
  if p_learners is null or p_learners not between 1 and 5000 then
    raise exception 'say how many learners will use the kits (1 to 5000)' using errcode = '22023';
  end if;
  update public.kit_requests x
     set status = 'delivered', delivered_at = now(), learners = p_learners, ship_to = null
   where x.id = p_id;
  insert into public.stats_daily as s
    (day, measure, item, kind, province, quintile, area, user_type, organisation_id, value)
  select current_date, m.measure, r.kit_id, k.kind::text, o.province, o.quintile, o.area::text,
         o.kind::text, o.id, m.value
    from public.organisations o
    join public.kits k on k.id = r.kit_id
   cross join (values ('kits_delivered', r.qty::bigint),
                      ('sponsored_learners', p_learners::bigint)) m(measure, value)
   where o.id = r.organisation_id
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  perform public.write_audit('shop.kit_request_delivered', 'kit_requests:' || p_id,
    jsonb_build_object('status', 'sponsored'),
    jsonb_build_object('status', 'delivered', 'learners', p_learners), null);
end
$$;
revoke all on function public.confirm_kit_delivery(uuid, integer) from public, anon;
grant execute on function public.confirm_kit_delivery(uuid, integer) to authenticated;

/**
 * The sponsors to thank (notify service only): delivered requests whose sponsor hasn't been told,
 * with the sponsor's email, the school, the kit, the number, the learners and the order.
 */
create function public.sponsor_mail_due()
returns table (id uuid, email text, school text, kit text, qty integer, learners integer,
  reference text, delivered_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select r.id, u.email::text, o.name, k.name, r.qty, r.learners, d.reference, r.delivered_at
    from public.kit_requests r
    join public.organisations o on o.id = r.organisation_id
    join public.kits k on k.id = r.kit_id
    join public.orders d on d.kit_request_id = r.id and d.paid_at is not null
    join auth.users u on u.id = d.adult
   where r.status = 'delivered' and r.sponsor_told_at is null and u.email is not null
   order by r.delivered_at
   limit 50
$$;
revoke all on function public.sponsor_mail_due() from public, anon, authenticated;
grant execute on function public.sponsor_mail_due() to service_role;

/** The notify service reports a sponsor told. Service role only. */
create function public.sponsor_mail_sent(p_id uuid) returns void
language sql security definer
set search_path = ''
as $$
  update public.kit_requests set sponsor_told_at = coalesce(sponsor_told_at, now()) where id = p_id
$$;
revoke all on function public.sponsor_mail_sent(uuid) from public, anon, authenticated;
grant execute on function public.sponsor_mail_sent(uuid) to service_role;

/** The school's requests, now with when they were delivered and the learners given. */
create or replace function public.my_kit_request_schools()
returns table (organisation_id uuid, name text, quintile integer, requests jsonb)
language sql stable security definer
set search_path = ''
as $$
  select o.id, o.name, o.quintile,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'id', r.id, 'kit', r.kit_id, 'kit_name', k.name, 'qty', r.qty,
                     'reason', r.reason, 'status', r.status, 'created_at', r.created_at,
                     'review_note', r.review_note, 'delivered_at', r.delivered_at,
                     'learners', r.learners) order by r.created_at desc)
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
