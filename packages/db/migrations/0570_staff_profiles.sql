-- Staff kit SK-1 (docs/specs/staff-kit.md §1, §2, §5.1; private, CLAUDE.md §9.12): the staff
-- profile behind each Hello page at robotsforall.org.za/<slug>.
--   * A profile holds the first name, surname, role, work email, an optional work phone (E.164,
--     South African), the page address (slug), consent (the date the employment contract was
--     signed: publishing work contact details is part of it, owner 2026-12-29) and the status,
--     active or left. Adult staff only; no photo, no home address, nothing about learners.
--   * Uses the existing Back-office roles as they are (no new role): owners (and super admins)
--     add and change profiles; the data protection officer reads them too.
--   * The page address never changes once given, so a printed QR code keeps working (spec §1). It
--     is lowercase a–z and hyphens, unique, and never a site route or language (the reserved list,
--     the same as packages/settings/src/staff.ts; a test keeps the two the same).
--   * The public site is static: the back office builds content/site/staff.json from
--     staff_pages_for_site() and sends it as a pull request (SK-2). Signed out, staff_page() reads
--     only what one page needs, and a leaver's page only the first name.
--   * Visits are counted as totals per page and day, signed out: no cookie, no IP (the /db/ proxy
--     sends none), nothing about who visited. QR scans open the page, so these are the scan counts.
--   * Every change is in the audit log: who created, edited or switched off each page, and when.

create table public.staff_reserved_slugs (
  slug text primary key
);
alter table public.staff_reserved_slugs enable row level security;
revoke all on public.staff_reserved_slugs from public, anon, authenticated;

insert into public.staff_reserved_slugs (slug) values
  ('about'), ('account'), ('ai'), ('assessment-packs'), ('badge'), ('badges'), ('build'),
  ('build-issue'), ('caps'), ('choose'), ('class'), ('code'), ('collect'), ('competitions'),
  ('courses'), ('cyber'), ('district'), ('electronics'), ('enrol'), ('evaluate'), ('events'),
  ('for-foundations'), ('foundation'), ('guides'), ('help-at-home'), ('helper-lessons'), ('home'),
  ('home-questions'), ('home-voice'), ('icons'), ('impact'), ('index'), ('inventory'), ('junior'),
  ('kit'), ('lessons'), ('live'), ('machines'), ('manifest'), ('me'), ('moderate'), ('news'),
  ('newsletter'), ('newsletter-issue'), ('newsletter-lessons'), ('newsletter-worlds'), ('nuggets'),
  ('nuggets-class'), ('nuggets-worlds'), ('offline'), ('open-designs'), ('paths'), ('pilot'),
  ('plan'), ('privacy'), ('programme-lessons'), ('project'), ('project-page'), ('projects'),
  ('recipes'), ('remote-build'), ('report'), ('school-statement'), ('school-task'), ('security'),
  ('sheets'), ('sponsor'), ('status'), ('stem-brief'), ('store'), ('templates'), ('tryit'),
  ('tryit-challenges'), ('verify'), ('what-we-offer'),
  ('blockly-media'), ('favicon'), ('firmware'), ('lab'), ('models'), ('thebuild'), ('video'),
  ('simulator'), ('sw'), ('astro'), ('robots'), ('sitemap'),
  ('db'), ('signin'), ('cert'), ('notify'), ('shop'), ('rooms'), ('files'), ('helper'),
  ('compete'), ('lesson-store'), ('lessonstore'), ('api'),
  ('admin'), ('brand'), ('welcome'), ('team'), ('staff'), ('hello'), ('info'), ('contact'),
  ('mail'), ('www'), ('app'), ('login'), ('signup'), ('sign-in'), ('help'), ('support'),
  ('search'), ('terms'), ('legal'), ('jobs'), ('careers'),
  ('en'), ('af'), ('zu'), ('xh'), ('st'), ('tn'), ('nso'), ('ts'), ('ss'), ('ve'), ('nr'), ('nd'),
  ('fr'), ('pt');

create table public.staff_profiles (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (first_name = btrim(first_name) and char_length(first_name) between 1 and 60),
  surname text not null check (surname = btrim(surname) and char_length(surname) between 1 and 60),
  role text not null check (role = btrim(role) and char_length(role) between 2 and 60),
  work_email text not null check (work_email ~* '^[^\s@<>"]+@[a-z0-9-]+(\.[a-z0-9-]+)+$'),
  -- E.164, South African: +27 and nine digits. Only in the vCard and the tel: link.
  work_phone text check (work_phone is null or work_phone ~ '^\+27[1-9][0-9]{8}$'),
  slug text not null unique
    check (slug ~ '^[a-z]+(-[a-z]+)*$' and char_length(slug) between 2 and 40),
  -- Consent: publishing work contact details is in the employment contract, signed on this day.
  contract_signed_on date not null,
  status text not null default 'active' check (status in ('active', 'left')),
  left_on date,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'left') = (left_on is not null))
);
alter table public.staff_profiles enable row level security;
revoke all on public.staff_profiles from public, anon, authenticated;

create table public.staff_page_views (
  staff_id uuid not null references public.staff_profiles (id) on delete cascade,
  day date not null default current_date,
  views bigint not null default 0 check (views >= 0),
  primary key (staff_id, day)
);
alter table public.staff_page_views enable row level security;
revoke all on public.staff_page_views from public, anon, authenticated;

/** The profile as the audit log keeps it (no ids of other people). */
create function public.staff_profile_json(p public.staff_profiles) returns jsonb
language sql immutable
set search_path = ''
as $$
  select jsonb_build_object('first_name', p.first_name, 'surname', p.surname, 'role', p.role,
    'work_email', p.work_email, 'work_phone', p.work_phone, 'slug', p.slug,
    'contract_signed_on', p.contract_signed_on, 'status', p.status)
$$;
revoke all on function public.staff_profile_json(public.staff_profiles) from public, anon, authenticated;

/**
 * Adds a staff profile (p_id null) or changes one (owners). The page address is checked against
 * the reserved list and other pages, and never changes once given. Returns the profile's id.
 */
create function public.save_staff_profile(p_id uuid, p_first_name text, p_surname text,
  p_role text, p_work_email text, p_work_phone text, p_slug text, p_contract_signed_on date)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.staff_profiles;
  v_new public.staff_profiles;
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_phone text := nullif(btrim(coalesce(p_work_phone, '')), '');
begin
  if not public.has_role('owner') then
    raise exception 'only an owner adds or changes staff pages' using errcode = '42501';
  end if;
  if p_contract_signed_on is null or p_contract_signed_on > current_date then
    raise exception 'give the date the employment contract was signed (consent)'
      using errcode = '22023';
  end if;
  if p_id is null then
    if v_slug !~ '^[a-z]+(-[a-z]+)*$' or char_length(v_slug) not between 2 and 40 then
      raise exception 'the page address is lowercase a–z and hyphens, 2 to 40 letters'
        using errcode = '22023';
    end if;
    if exists (select 1 from public.staff_reserved_slugs r where r.slug = v_slug) then
      raise exception 'the page address /% is part of the site: choose another', v_slug
        using errcode = '22023';
    end if;
    if exists (select 1 from public.staff_profiles s where s.slug = v_slug) then
      raise exception 'the page address /% is taken: choose another', v_slug
        using errcode = '23505';
    end if;
    insert into public.staff_profiles (first_name, surname, role, work_email, work_phone, slug,
      contract_signed_on, created_by)
    values (btrim(p_first_name), btrim(p_surname), btrim(p_role), lower(btrim(p_work_email)),
      v_phone, v_slug, p_contract_signed_on, auth.uid())
    returning * into v_new;
    perform public.write_audit('staff.page_create', 'staff_profiles:' || v_new.id, null,
      public.staff_profile_json(v_new), null);
    return v_new.id;
  end if;
  select * into v_old from public.staff_profiles where id = p_id for update;
  if v_old.id is null then
    raise exception 'no such staff page' using errcode = '22023';
  end if;
  if v_slug <> '' and v_slug <> v_old.slug then
    raise exception 'the page address never changes, so printed QR codes keep working'
      using errcode = '22023';
  end if;
  update public.staff_profiles
     set first_name = btrim(p_first_name), surname = btrim(p_surname), role = btrim(p_role),
         work_email = lower(btrim(p_work_email)), work_phone = v_phone,
         contract_signed_on = p_contract_signed_on, updated_at = now()
   where id = p_id
  returning * into v_new;
  perform public.write_audit('staff.page_edit', 'staff_profiles:' || p_id,
    public.staff_profile_json(v_old), public.staff_profile_json(v_new), null);
  return p_id;
end
$$;

/** Marks someone as having left (or back again), owners only. The page then shows only a note. */
create function public.set_staff_status(p_id uuid, p_status text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.staff_profiles;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner switches staff pages' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('active', 'left') then
    raise exception 'active or left' using errcode = '22023';
  end if;
  select * into v_old from public.staff_profiles where id = p_id for update;
  if v_old.id is null then
    raise exception 'no such staff page' using errcode = '22023';
  end if;
  if v_old.status = p_status then return; end if;
  update public.staff_profiles
     set status = p_status, left_on = case when p_status = 'left' then current_date end,
         updated_at = now()
   where id = p_id;
  perform public.write_audit(
    case when p_status = 'left' then 'staff.page_left' else 'staff.page_back' end,
    'staff_profiles:' || p_id, jsonb_build_object('status', v_old.status),
    jsonb_build_object('status', p_status), null);
end
$$;

/** Every staff profile, for the back office (owners and the data protection officer). */
create function public.staff_profiles_for_back_office()
returns table (id uuid, first_name text, surname text, role text, work_email text,
  work_phone text, slug text, contract_signed_on date, status text, left_on date,
  created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.has_role('owner') or public.has_role('data_protection_officer')) then
    raise exception 'only an owner or the data protection officer sees staff profiles'
      using errcode = '42501';
  end if;
  return query
    select s.id, s.first_name, s.surname, s.role, s.work_email, s.work_phone, s.slug,
           s.contract_signed_on, s.status, s.left_on, s.created_at, s.updated_at
      from public.staff_profiles s
     order by s.status, s.surname, s.first_name;
end
$$;

/**
 * The public site's staff file (content/site/staff.json, packages/settings/src/staff.ts), for the
 * back office to send as a pull request (owners). A leaver's page keeps their name for the note,
 * and drops the phone.
 */
create function public.staff_pages_for_site()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner publishes staff pages' using errcode = '42501';
  end if;
  return jsonb_build_object('pages', coalesce((
    select jsonb_agg(jsonb_build_object('slug', s.slug, 'first_name', s.first_name,
      'surname', s.surname, 'role', s.role, 'work_email', s.work_email,
      'work_phone', case when s.status = 'active' then s.work_phone end, 'status', s.status)
      order by s.slug)
      from public.staff_profiles s), '[]'::jsonb));
end
$$;

/**
 * One Hello page, signed out: what the page needs and nothing more. A leaver's page gives only the
 * first name and the status.
 */
create function public.staff_page(p_slug text)
returns table (first_name text, surname text, role text, work_email text, work_phone text,
  status text)
language sql stable security definer
set search_path = ''
as $$
  select s.first_name,
         case when s.status = 'active' then s.surname end,
         case when s.status = 'active' then s.role end,
         case when s.status = 'active' then s.work_email end,
         case when s.status = 'active' then s.work_phone end,
         s.status
    from public.staff_profiles s
   where s.slug = p_slug
$$;

/** One visit to a Hello page, signed out: adds 1 to the page's total for today. */
create function public.count_staff_page_view(p_slug text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select s.id into v_id from public.staff_profiles s where s.slug = p_slug;
  if v_id is null then return false; end if;
  if not public.counter_room() then return false; end if;
  insert into public.staff_page_views as v (staff_id, views) values (v_id, 1)
  on conflict (staff_id, day) do update set views = v.views + 1;
  return true;
end
$$;

/** Each page's visits, in all and in the last 30 days, for the back office (owners). */
create function public.staff_page_view_totals()
returns table (slug text, total bigint, last_30_days bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees staff page counts' using errcode = '42501';
  end if;
  return query
    select s.slug, coalesce(sum(v.views), 0)::bigint,
           coalesce(sum(v.views) filter (where v.day > current_date - 30), 0)::bigint
      from public.staff_profiles s left join public.staff_page_views v on v.staff_id = s.id
     group by s.slug
     order by s.slug;
end
$$;

revoke all on function public.save_staff_profile(uuid, text, text, text, text, text, text, date),
  public.set_staff_status(uuid, text), public.staff_profiles_for_back_office(),
  public.staff_pages_for_site(), public.staff_page(text), public.count_staff_page_view(text),
  public.staff_page_view_totals()
  from public, anon;
grant execute on function public.save_staff_profile(uuid, text, text, text, text, text, text, date),
  public.set_staff_status(uuid, text), public.staff_profiles_for_back_office(),
  public.staff_pages_for_site(), public.staff_page_view_totals() to authenticated;
grant execute on function public.staff_page(text), public.count_staff_page_view(text)
  to anon, authenticated;
