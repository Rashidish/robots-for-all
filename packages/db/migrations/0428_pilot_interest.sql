-- Pilot interest page (docs/specs/pilot-interest.md PI-1 to PI-6, owner 2026-12-24): an adult who
-- wants to pilot Robots For All in 2027 leaves their details on /pilot/. Anyone may send one,
-- signed in or not, but only while the pilot_interest legal switch is on: the lawyer checks the
-- consent tick and the 12-month keeping rule first (lawyer review §3.16). The page itself is
-- always on and says when the form isn't taking details yet.
--   * An entry holds one adult's contact details and their organisation, never a child's. No
--     phone number is asked.
--   * Owners read entries in the back office (Pilot interest), mark them contacted and delete one
--     on request. Nothing is emailed: there is no owner address for it yet (as FP-2).
--   * Kept 12 months from the last contact (sending the form counts as the first), then deleted
--     by the certificate service's daily job (forget_old_pilot_interest).
--   * Floods are kept out without a third-party captcha: a honeypot field (a filled one is thanked
--     and dropped), length limits, 3 a day for the same email, 10 an hour from the same area (the
--     country, region and city the /db/ proxy sets in x-rfa-area, migration 0343; the area is
--     counted per hour, never kept with the entry, and the counts go after a day) and 60 an hour
--     in all.
--   * Counts only in impact reporting (PI-5): pilot_interest by kind of organisation (Kind), what
--     they'd pilot (Item) and province, every night.

insert into public.legal_switches (key, about, review_ref) values
  ('pilot_interest',
   'The Be a 2027 pilot form on /pilot/: an adult''s name, organisation, role, email, kind, what they''d pilot and province or country, kept 12 months from the last contact.',
   'Pilot interest page (lawyer review §3.16)');

create table public.pilot_interest (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (char_length(name) between 2 and 80),
  organisation text not null check (char_length(organisation) between 2 and 120),
  role text not null check (char_length(role) between 2 and 80),
  email text not null check (char_length(email) between 5 and 120
    and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  kind text not null check (kind in ('school', 'club', 'foundation', 'event_organiser', 'other')),
  pilot text not null check (pilot in ('lessons', 'events', 'both')),
  province text not null
    check (province in ('EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC', 'outside')),
  country text check (country is null or char_length(country) between 2 and 60),
  consent_version text not null check (consent_version ~ '^[0-9]+\.[0-9]+$'),
  last_contact_at timestamptz not null default now(),
  contacted_by uuid references auth.users (id) on delete set null,
  check ((province = 'outside') = (country is not null))
);
create index pilot_interest_last_contact on public.pilot_interest (last_contact_at);
alter table public.pilot_interest enable row level security;
revoke all on public.pilot_interest from public, anon, authenticated;
-- No policies: read and written through the functions below only.

/** Sends per area per hour, for the flood limit only; never joined to an entry. */
create table public.pilot_interest_areas (
  area text not null check (char_length(area) <= 200),
  hour timestamptz not null,
  n int not null default 0,
  primary key (area, hour)
);
alter table public.pilot_interest_areas enable row level security;
revoke all on public.pilot_interest_areas from public, anon, authenticated;

/**
 * Sends the pilot form. Raises when the switch is off or a limit is hit; a filled honeypot
 * (p_website) returns as if sent and keeps nothing.
 */
create function public.submit_pilot_interest(
  p_name text, p_organisation text, p_role text, p_email text, p_kind text, p_pilot text,
  p_province text, p_country text, p_consent_version text, p_website text default ''
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_area jsonb := public.request_area();
  v_key text;
  v_hour timestamptz := date_trunc('hour', now());
  v_n int;
begin
  if not public.legal_switch_on('pilot_interest') then
    raise exception 'pilot interest is not open' using errcode = '42501';
  end if;
  if btrim(coalesce(p_website, '')) <> '' then
    return;
  end if;
  if (select count(*) from public.pilot_interest e
      where e.created_at > now() - interval '1 hour') >= 60 then
    raise exception 'too many sent just now: try again later' using errcode = '54000';
  end if;
  if (select count(*) from public.pilot_interest e
      where e.email = v_email and e.created_at > now() - interval '1 day') >= 3 then
    raise exception 'too many sent from this email today' using errcode = '54000';
  end if;
  if v_area is not null then
    v_key := concat_ws('|', v_area ->> 'country', v_area ->> 'region', v_area ->> 'city');
    delete from public.pilot_interest_areas a where a.hour < now() - interval '1 day';
    insert into public.pilot_interest_areas as a (area, hour, n) values (v_key, v_hour, 1)
      on conflict (area, hour) do update set n = a.n + 1
      returning a.n into v_n;
    if v_n > 10 then
      raise exception 'too many sent from this area just now: try again later'
        using errcode = '54000';
    end if;
  end if;
  insert into public.pilot_interest
    (name, organisation, role, email, kind, pilot, province, country, consent_version)
  values (btrim(p_name), btrim(p_organisation), btrim(p_role), v_email, p_kind, p_pilot,
    p_province,
    case when p_province = 'outside' then nullif(btrim(coalesce(p_country, '')), '') end,
    p_consent_version);
end
$$;
revoke all on function public.submit_pilot_interest(text, text, text, text, text, text, text,
  text, text, text) from public;
grant execute on function public.submit_pilot_interest(text, text, text, text, text, text, text,
  text, text, text) to anon, authenticated;

/** The entries for owners, newest first. */
create function public.pilot_interest_view()
returns setof public.pilot_interest
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner reads pilot interest' using errcode = '42501';
  end if;
  return query select * from public.pilot_interest e order by e.created_at desc;
end
$$;
revoke all on function public.pilot_interest_view() from public, anon;
grant execute on function public.pilot_interest_view() to authenticated;

/** An owner records a contact, which starts the 12 months again. */
create function public.set_pilot_interest_contacted(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner records a contact' using errcode = '42501';
  end if;
  update public.pilot_interest e
    set last_contact_at = now(), contacted_by = auth.uid()
    where e.id = p_id;
  if not found then
    raise exception 'no such entry' using errcode = 'P0002';
  end if;
  perform public.write_audit('pilot.contacted', 'pilot_interest:' || p_id, null, null,
    null);
end
$$;
revoke all on function public.set_pilot_interest_contacted(uuid) from public, anon;
grant execute on function public.set_pilot_interest_contacted(uuid) to authenticated;

/** An owner deletes an entry (on request, or when it is spam). The audit keeps no details. */
create function public.delete_pilot_interest(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner deletes pilot interest' using errcode = '42501';
  end if;
  delete from public.pilot_interest e where e.id = p_id;
  if not found then
    raise exception 'no such entry' using errcode = 'P0002';
  end if;
  perform public.write_audit('pilot.deleted', 'pilot_interest:' || p_id, null, null,
    null);
end
$$;
revoke all on function public.delete_pilot_interest(uuid) from public, anon;
grant execute on function public.delete_pilot_interest(uuid) to authenticated;

/** The daily job: entries 12 months past their last contact go. Returns how many. */
create function public.forget_old_pilot_interest() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  delete from public.pilot_interest e where e.last_contact_at < now() - interval '12 months';
  get diagnostics v_n = row_count;
  delete from public.pilot_interest_areas a where a.hour < now() - interval '1 day';
  return v_n;
end
$$;
revoke all on function public.forget_old_pilot_interest() from public, anon, authenticated;
grant execute on function public.forget_old_pilot_interest() to service_role;

/**
 * Impact reporting (PI-5): pilot_interest by the day sent, kind of organisation (Kind), what
 * they'd pilot (Item) and province (South Africa's nine, by name; none from outside). Counts
 * only; the last two days are rebuilt each night, earlier days stay after entries are deleted.
 */
create function public.build_pilot_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_n int;
begin
  delete from public.stats_daily where day >= v_from and measure = 'pilot_interest';
  insert into public.stats_daily as s (day, measure, kind, item, province, user_type, value)
  select e.created_at::date, 'pilot_interest', e.kind, e.pilot,
         case e.province
           when 'EC' then 'Eastern Cape' when 'FS' then 'Free State' when 'GP' then 'Gauteng'
           when 'KZN' then 'KwaZulu-Natal' when 'LP' then 'Limpopo' when 'MP' then 'Mpumalanga'
           when 'NC' then 'Northern Cape' when 'NW' then 'North West' when 'WC' then 'Western Cape'
         end,
         'adult', count(*)
    from public.pilot_interest e
   where e.created_at >= v_from
   group by 1, 3, 4, 5
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;
revoke all on function public.build_pilot_stats() from public, anon, authenticated;
grant execute on function public.build_pilot_stats() to service_role;

/** The nightly stats (0395), with pilot interest counts. */
create or replace function public.build_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.refresh_adult_age_bands();
  return public.build_record_stats() + public.build_check_stats()
       + public.build_junior_check_stats() + public.build_competition_stats()
       + public.build_parent_stats() + public.build_submission_stats()
       + public.build_paper_work_stats() + public.build_room_stats()
       + public.build_newsletter_stats() + public.build_library_stats()
       + public.build_formal_stats() + public.build_board_stats()
       + public.build_inventory_stats() + public.build_learn_your_way_stats()
       + public.build_place_use_stats() + public.build_event_follow_stats()
       + public.build_pilot_stats();
end
$$;
revoke all on function public.build_stats() from public, anon, authenticated;
grant execute on function public.build_stats() to service_role;
