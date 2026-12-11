-- Foundations FO-a part 1 (docs/specs/foundations.md FO-1 to FO-5; owner decisions 2026-12-11):
-- foundations and NGOs get their own workspace, like a school or club.
--   * 'foundation' is a new kind of organisation, registered only while the `foundations` legal
--     switch is on (off until the lawyer signs off the licence template and the data-processing
--     agreement, lawyer pack §3.2), and used only once the back office has verified it (FO-1);
--   * centres: a foundation has one or more centres (name, province, area; no street address),
--     and each of its classes belongs to one (FO-2);
--   * staff roles (FO-3): the foundation admin ('admin'), content editor, content checker and
--     facilitator; admins, editors and checkers act only with an authenticator app (MFA, aal2);
--     every staff action is in the audit log, which the foundation's admin can read;
--   * branding (FO-4): a logo and up to two colours, each readable on white (WCAG AA, as event
--     branding EV-26, migration 0110), shown with Robots For All smaller as the service provider.
-- Notes: new enum values are compared as text in this file (a new value can't be used as a
-- literal in the transaction that adds it). Programmes, lessons, licences and reports come in
-- FO-b to FO-h.

insert into public.legal_switches (key, about, review_ref) values
  ('foundations',
   'Foundation workspaces: foundations and NGOs register, run their own centres, staff and classes, and (later) their own locked lessons under a licence (foundations spec FO-1 to FO-37).',
   'Foundation workspaces and lessons');

alter type public.organisation_kind add value if not exists 'foundation';
alter type public.staff_role add value if not exists 'content_editor';
alter type public.staff_role add value if not exists 'content_checker';
alter type public.staff_role add value if not exists 'facilitator';

create function public.is_foundation_org(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.organisations where id = p_org and kind::text = 'foundation')
$$;

/** The signed-in adult's role in an organisation, as text, or null. */
create function public.my_org_role(p_org uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select role::text from public.organisation_staff
   where organisation_id = p_org and user_id = public.current_adult()
$$;

/** Foundation admins, editors and checkers act only with an authenticator app (FO-3, §4). */
create function public.foundation_mfa_check() returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if not public.mfa_ok() then
    raise exception 'foundation admins, content editors and checkers sign in with an authenticator app first'
      using errcode = '42501';
  end if;
end
$$;

/** The foundation's admin, with MFA, of a verified foundation: everything in the console (§4). */
create function public.foundation_admin_check(p_org uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_foundation_org(p_org) or coalesce(public.my_org_role(p_org), '') <> 'admin' then
    raise exception 'only the foundation''s admin can do that' using errcode = '42501';
  end if;
  perform public.foundation_mfa_check();
  if not exists (select 1 from public.organisations where id = p_org and verified_at is not null) then
    raise exception 'a foundation is used once Robots For All has verified it' using errcode = '42501';
  end if;
end
$$;

-- --- The organisation ---------------------------------------------------------------------------

/** A new foundation needs the foundations legal switch; a foundation stays a foundation (FO-1). */
create function public.foundation_guard_org() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind::text = 'foundation' then
    if (tg_op = 'INSERT' or old.kind::text <> 'foundation')
       and not public.legal_switch_on('foundations') then
      raise exception 'foundations are not open yet (waiting for the lawyer)' using errcode = '42501';
    end if;
  elsif tg_op = 'UPDATE' and old.kind::text = 'foundation' then
    raise exception 'a foundation stays a foundation' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger organisations_foundation_guard
  before insert or update of kind on public.organisations
  for each row execute function public.foundation_guard_org();

/** Foundations are verified against their register, official contact details or a voucher. */
create or replace function public.verify_organisation(p_org uuid, p_route public.verification_route)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org public.organisations;
begin
  if not (public.has_role('coach_verifier') or public.has_role('support')) then
    raise exception 'only a coach verifier or support can verify an organisation' using errcode = '42501';
  end if;
  select * into v_org from public.organisations where id = p_org for update;
  if not found then raise exception 'no such organisation' using errcode = 'P0002'; end if;
  if v_org.kind = 'school' and p_route not in ('official_email', 'official_phone', 'principal_letter') then
    raise exception 'schools are verified by official email, official phone or the principal''s letter' using errcode = '22023';
  end if;
  if v_org.kind = 'club' and v_org.registered and p_route not in ('register', 'official_email', 'official_phone', 'vouched') then
    raise exception 'registered clubs are verified against their register' using errcode = '22023';
  end if;
  if v_org.kind::text = 'foundation'
     and p_route not in ('register', 'official_email', 'official_phone', 'vouched') then
    raise exception 'foundations are verified against their register, official contact details or a voucher'
      using errcode = '22023';
  end if;
  update public.organisations
     set verified_at = now(), verified_by = auth.uid(), verified_route = p_route,
         reverify_by = current_date + case when kind = 'club' and not registered
                                           then interval '1 year' else interval '2 years' end
   where id = p_org;
  perform public.write_audit('organisation.verified', 'organisation:' || p_org, null,
    jsonb_build_object('route', p_route), null);
end
$$;

-- --- Staff roles (FO-3) -------------------------------------------------------------------------

/** Foundation roles only in foundations, and only those there; MFA for admins, editors, checkers. */
create function public.foundation_guard_staff() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := case when tg_op = 'DELETE' then old.organisation_id else new.organisation_id end;
  v_foundation boolean := public.is_foundation_org(v_org);
begin
  if tg_op <> 'DELETE' then
    if v_foundation and new.role::text not in ('admin', 'content_editor', 'content_checker', 'facilitator') then
      raise exception 'a foundation''s staff are admins, content editors, content checkers or facilitators'
        using errcode = '22023';
    elsif not v_foundation and new.role::text in ('content_editor', 'content_checker', 'facilitator') then
      raise exception 'content editors, content checkers and facilitators belong to foundations'
        using errcode = '22023';
    end if;
  end if;
  if v_foundation and auth.uid() is not null then
    -- Joining as an admin, editor or checker, and every change the admin makes, needs MFA.
    if tg_op <> 'INSERT' or new.role::text <> 'facilitator' then
      perform public.foundation_mfa_check();
    end if;
    perform public.write_audit('foundation.staff_' || lower(tg_op), 'foundation:' || v_org,
      case when tg_op <> 'INSERT' then jsonb_build_object('user', old.user_id, 'role', old.role) end,
      case when tg_op <> 'DELETE' then jsonb_build_object('user', new.user_id, 'role', new.role) end,
      null);
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
create trigger organisation_staff_foundation_guard
  before insert or update or delete on public.organisation_staff
  for each row execute function public.foundation_guard_staff();

/** A foundation invites staff only once verified, by its admin with MFA, to a foundation role. */
create function public.foundation_guard_invitation() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if public.is_foundation_org(new.organisation_id) then
    if new.role::text not in ('admin', 'content_editor', 'content_checker', 'facilitator') then
      raise exception 'a foundation''s staff are admins, content editors, content checkers or facilitators'
        using errcode = '22023';
    end if;
    perform public.foundation_admin_check(new.organisation_id);
    perform public.write_audit('foundation.staff_invited', 'foundation:' || new.organisation_id,
      null, jsonb_build_object('role', new.role), null);
  elsif new.role::text in ('content_editor', 'content_checker', 'facilitator') then
    raise exception 'content editors, content checkers and facilitators belong to foundations'
      using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger staff_invitations_foundation_guard
  before insert on public.staff_invitations
  for each row execute function public.foundation_guard_invitation();

-- --- Centres (FO-2) -----------------------------------------------------------------------------

create table public.foundation_centres (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  province text check (province is null or char_length(province) <= 40),
  area public.area_type,
  created_at timestamptz not null default now(),
  unique (organisation_id, name)
);
alter table public.foundation_centres enable row level security;
revoke all on public.foundation_centres from public, anon, authenticated;
create policy staff on public.foundation_centres for select to authenticated
  using (public.is_org_staff(organisation_id));
grant select on public.foundation_centres to authenticated;

create function public.foundation_guard_centre() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_foundation_org(new.organisation_id) then
    raise exception 'centres belong to foundations' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger foundation_centres_guard
  before insert or update of organisation_id on public.foundation_centres
  for each row execute function public.foundation_guard_centre();

/** The admin adds a centre (p_id null) or changes one. Returns its id. */
create function public.save_foundation_centre(p_org uuid, p_id uuid, p_name text, p_province text,
  p_area public.area_type)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_after jsonb;
begin
  perform public.foundation_admin_check(p_org);
  if p_id is null then
    insert into public.foundation_centres (organisation_id, name, province, area)
      values (p_org, btrim(p_name), nullif(btrim(coalesce(p_province, '')), ''), p_area)
      returning id into v_id;
  else
    update public.foundation_centres
       set name = btrim(p_name), province = nullif(btrim(coalesce(p_province, '')), ''), area = p_area
     where id = p_id and organisation_id = p_org
     returning id into v_id;
    if v_id is null then
      raise exception 'no such centre in this foundation' using errcode = 'P0002';
    end if;
  end if;
  v_after := jsonb_build_object('centre', v_id, 'name', btrim(p_name), 'province', p_province,
    'area', p_area);
  perform public.write_audit('foundation.centre_saved', 'foundation:' || p_org, null, v_after, null);
  return v_id;
end
$$;

/** The admin removes a centre that has no classes left. */
create function public.remove_foundation_centre(p_org uuid, p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.foundation_admin_check(p_org);
  if exists (select 1 from public.classes where centre_id = p_id) then
    raise exception 'move or end the centre''s classes first' using errcode = '23503';
  end if;
  delete from public.foundation_centres where id = p_id and organisation_id = p_org;
  if not found then
    raise exception 'no such centre in this foundation' using errcode = 'P0002';
  end if;
  perform public.write_audit('foundation.centre_removed', 'foundation:' || p_org, null,
    jsonb_build_object('centre', p_id), null);
end
$$;

-- --- Classes belong to a centre ------------------------------------------------------------------

alter table public.classes
  add column centre_id uuid references public.foundation_centres (id) on delete restrict;

/**
 * A foundation's classes: only once it is verified, each in one of its centres, made by its admin
 * or a facilitator. Other organisations' classes have no centre.
 */
create function public.foundation_guard_class() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_foundation_org(new.organisation_id) then
    if not exists (select 1 from public.organisations
                    where id = new.organisation_id and verified_at is not null) then
      raise exception 'a foundation is used once Robots For All has verified it' using errcode = '42501';
    end if;
    if new.centre_id is null or not exists (
         select 1 from public.foundation_centres c
          where c.id = new.centre_id and c.organisation_id = new.organisation_id) then
      raise exception 'a foundation''s class belongs to one of its centres' using errcode = '22023';
    end if;
  elsif new.centre_id is not null then
    raise exception 'centres belong to foundations' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger classes_foundation_guard
  before insert or update of organisation_id, centre_id on public.classes
  for each row execute function public.foundation_guard_class();

/** The admin or a facilitator makes a class at a centre; they become its staff. */
create function public.create_centre_class(p_centre uuid, p_name text, p_grade_band text,
  p_language text)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_org uuid;
  v_role text;
  v_id uuid;
begin
  select organisation_id into v_org from public.foundation_centres where id = p_centre;
  v_role := case when v_org is null then null else public.my_org_role(v_org) end;
  if v_role is null or v_role not in ('admin', 'facilitator') then
    raise exception 'only the foundation''s admin or a facilitator can make a class' using errcode = '42501';
  end if;
  if v_role = 'admin' then
    perform public.foundation_mfa_check();
  end if;
  insert into public.classes (organisation_id, centre_id, name, grade_band, language, class_code,
      enrol_token, created_by)
    values (v_org, p_centre, btrim(p_name), p_grade_band, p_language, public.random_class_code(),
      public.random_token(), v_user)
    returning id into v_id;
  insert into public.class_staff (class_id, user_id) values (v_id, v_user);
  perform public.write_audit('foundation.class_made', 'foundation:' || v_org, null,
    jsonb_build_object('class', v_id, 'centre', p_centre), null);
  return v_id;
end
$$;

/** The admin moves a class to another of the foundation's centres. */
create function public.move_centre_class(p_class uuid, p_centre uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_org uuid;
begin
  select organisation_id into v_org from public.classes where id = p_class;
  perform public.foundation_admin_check(v_org);
  update public.classes set centre_id = p_centre where id = p_class;
  perform public.write_audit('foundation.class_moved', 'foundation:' || v_org, null,
    jsonb_build_object('class', p_class, 'centre', p_centre), null);
end
$$;

-- --- Branding (FO-4) ------------------------------------------------------------------------------

create table public.foundation_branding (
  organisation_id uuid primary key references public.organisations (id) on delete cascade,
  logo text check (logo is null or (char_length(logo) <= 40000
    and logo ~ '^data:image/(png|svg\+xml);base64,[A-Za-z0-9+/=]+$')),
  colour text check (colour is null or public.readable_on_white(colour)),
  colour_2 text check (colour_2 is null or public.readable_on_white(colour_2)),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.foundation_branding enable row level security;
revoke all on public.foundation_branding from public, anon, authenticated;

/** The admin sets the logo and up to two colours; null clears one. Audited without the logo. */
create function public.set_foundation_branding(p_org uuid, p_logo text, p_colour text,
  p_colour_2 text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_colour text := lower(nullif(btrim(coalesce(p_colour, '')), ''));
  v_colour_2 text := lower(nullif(btrim(coalesce(p_colour_2, '')), ''));
begin
  perform public.foundation_admin_check(p_org);
  if (v_colour is not null and not public.readable_on_white(v_colour))
     or (v_colour_2 is not null and not public.readable_on_white(v_colour_2)) then
    raise exception 'choose a darker colour: text in it must be readable on white (contrast 4.5:1)'
      using errcode = '22023';
  end if;
  insert into public.foundation_branding (organisation_id, logo, colour, colour_2, updated_by)
    values (p_org, nullif(p_logo, ''), v_colour, v_colour_2, auth.uid())
    on conflict (organisation_id) do update
      set logo = excluded.logo, colour = excluded.colour, colour_2 = excluded.colour_2,
          updated_by = excluded.updated_by, updated_at = now();
  perform public.write_audit('foundation.branding_set', 'foundation:' || p_org, null,
    jsonb_build_object('logo', p_logo is not null and p_logo <> '', 'colour', v_colour,
      'colour_2', v_colour_2), null);
end
$$;

/**
 * A verified foundation's name and branding, for its programme pages, certificates and reports
 * (branding is meant to be seen, so anyone may read it).
 */
create function public.foundation_brand(p_org uuid)
returns table (name text, logo text, colour text, colour_2 text)
language sql stable security definer
set search_path = ''
as $$
  select o.name, b.logo, b.colour, b.colour_2
    from public.organisations o
    left join public.foundation_branding b on b.organisation_id = o.id
   where o.id = p_org and o.kind::text = 'foundation' and o.verified_at is not null
$$;

-- --- The console (FO-5) and the audit log (FO-3) ---------------------------------------------------

/** The foundations the signed-in adult works for, with their role and what the console needs. */
create function public.my_foundations()
returns table (id uuid, name text, role text, verified boolean, mfa_needed boolean,
  centres int, classes int, staff int)
language sql stable security definer
set search_path = ''
as $$
  select o.id, o.name, s.role::text, o.verified_at is not null,
         s.role::text <> 'facilitator' and not public.mfa_ok(),
         (select count(*)::int from public.foundation_centres c where c.organisation_id = o.id),
         (select count(*)::int from public.classes c where c.organisation_id = o.id),
         (select count(*)::int from public.organisation_staff x where x.organisation_id = o.id)
    from public.organisation_staff s
    join public.organisations o on o.id = s.organisation_id
   where s.user_id = public.current_adult() and o.kind::text = 'foundation'
   order by o.name
$$;

/** The foundation's audit log for its admin: what was done, when and by whom (newest first). */
create function public.foundation_audit(p_org uuid, p_limit int default 100)
returns table (at timestamptz, action text, by_name text, before jsonb, after jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.foundation_admin_check(p_org);
  return query
    select l.at, l.action, coalesce(a.display_name, '—'), l.before, l.after
      from public.audit_log l
      left join public.adults a on a.user_id = l.user_id
     where l.target = 'foundation:' || p_org
     order by l.at desc, l.id desc
     limit least(greatest(coalesce(p_limit, 100), 1), 500);
end
$$;

revoke all on function public.is_foundation_org(uuid), public.my_org_role(uuid),
  public.foundation_mfa_check(), public.foundation_admin_check(uuid),
  public.save_foundation_centre(uuid, uuid, text, text, public.area_type),
  public.remove_foundation_centre(uuid, uuid),
  public.create_centre_class(uuid, text, text, text), public.move_centre_class(uuid, uuid),
  public.set_foundation_branding(uuid, text, text, text), public.foundation_brand(uuid),
  public.my_foundations(), public.foundation_audit(uuid, int) from public, anon;
grant execute on function public.save_foundation_centre(uuid, uuid, text, text, public.area_type),
  public.remove_foundation_centre(uuid, uuid),
  public.create_centre_class(uuid, text, text, text), public.move_centre_class(uuid, uuid),
  public.set_foundation_branding(uuid, text, text, text), public.my_foundations(),
  public.foundation_audit(uuid, int) to authenticated;
grant execute on function public.foundation_brand(uuid) to anon, authenticated;
