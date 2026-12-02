-- Impact reporting IR-1 (docs/specs/impact-reporting.md §4.1, §5): who the platform reaches.
--
-- Gender (owner decision, 2026-11-29): female or male, asked once on every enrolment form and
-- required for new profiles; existing profiles stay "not yet answered" (null) until an adult answers
-- at their next sign-in. Age: a band, never a birth date; the grade gives it for school and club
-- learners, a parent chooses one for a family child, adults may choose their own. Schools and clubs
-- get a quintile (schools only) and an area type; family groups already have a province column, and
-- adults get an optional one. User type is worked out, never entered (learner_kinds below).
--
-- None of this is ever shown with a name, on certificates, badges or /verify/, sent to the AI helper
-- or put in a raw export: app roles can't select the new learner columns (learners has column grants),
-- and only the functions below read or write them. Reports (IR-3) read counts only.
-- The lawyer reviews the required question and its wording before go-live (test plan).

create type public.gender as enum ('female', 'male');

alter table public.learners
  add column gender public.gender,
  add column age_band text check (age_band in ('5-6', '7-9', '10-12', '13-15', '16-17'));

alter table public.pending_enrolments add column gender public.gender;

alter table public.adults
  add column gender public.gender,
  add column age_band text check (age_band in ('18-24', '25-34', '35-49', '50+')),
  add column province text check (province is null or length(province) <= 40);

create type public.area_type as enum ('urban', 'township', 'rural', 'farm');

alter table public.organisations
  add column quintile int check (quintile between 1 and 5),
  add column area public.area_type,
  add constraint organisations_quintile_school check (quintile is null or kind = 'school');

-- --- Enrolment forms now carry the answer ----------------------------------------------------------

drop function public.enrol_child(text, text, int, text, text, text);
/** A parent enrols their child from the class's link (M5 FR-5): gender is required. */
create function public.enrol_child(p_enrol_token text, p_nickname text, p_grade int,
  p_avatar text, p_language text, p_notice text, p_gender public.gender) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult(); v_class uuid; v_id uuid;
begin
  if p_gender is null then
    raise exception 'choose female or male' using errcode = '22023';
  end if;
  select id into v_class from public.classes where enrol_token = p_enrol_token and enrol_open;
  if v_class is null then
    raise exception 'this enrolment link is closed or wrong; ask the teacher for a new one' using errcode = 'P0002';
  end if;
  perform public.check_trial_limits(v_class);
  perform public.check_nickname(v_class, p_nickname);
  insert into public.learners (nickname, grade, avatar, language, gender)
  values (btrim(p_nickname), p_grade, coalesce(p_avatar, 'robot'), coalesce(p_language, 'en'), p_gender)
  returning id into v_id;
  insert into public.learner_guardians (learner_id, user_id) values (v_id, v_user);
  insert into public.class_learners (class_id, learner_id) values (v_class, v_id);
  perform public.give_consents(v_id, v_user, v_class, p_notice, false);
  return v_id;
end
$$;

drop function public.create_pending_enrolment(uuid, uuid, int, bytea, int, bytea, int, text);
/** Called by the certificate service: the teacher's list now carries each learner's gender. */
create function public.create_pending_enrolment(p_class uuid, p_requested_by uuid, p_grade int,
  p_name bytea, p_name_key int, p_contact bytea, p_contact_key int, p_token_hash text,
  p_gender public.gender) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.class_staff where class_id = p_class and user_id = p_requested_by) then
    raise exception 'only the class''s teacher or coach can enrol learners' using errcode = '42501';
  end if;
  if p_gender is null then
    raise exception 'choose female or male' using errcode = '22023';
  end if;
  perform public.check_trial_limits(p_class);
  insert into public.pending_enrolments (class_id, grade, certificate_name, certificate_name_key_version,
    parent_contact, parent_contact_key_version, confirm_token_hash, requested_by, gender)
  values (p_class, p_grade, p_name, p_name_key, p_contact, p_contact_key, p_token_hash, p_requested_by,
    p_gender)
  returning id into v_id;
  return v_id;
end
$$;

-- confirm_enrolment keeps its signature: the school's answer goes onto a new profile, or onto an
-- existing one that has none yet. The parent can change it afterwards (set_learner_who).
create or replace function public.confirm_enrolment(p_token text, p_nickname text, p_avatar text,
  p_language text, p_notice text, p_keep_name boolean, p_existing uuid default null) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_p public.pending_enrolments;
  v_id uuid;
begin
  select * into v_p from public.pending_enrolments
   where confirm_token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and expires_at > now()
   for update;
  if not found then
    raise exception 'this confirmation link has expired or is wrong; ask the school or club to send it again' using errcode = 'P0002';
  end if;
  if p_existing is not null then
    if not public.is_guardian(p_existing) then
      raise exception 'only the child''s parent or guardian can link that profile' using errcode = '42501';
    end if;
    v_id := p_existing;
    perform public.check_nickname(v_p.class_id, (select nickname from public.learners where id = v_id));
    update public.learners set gender = coalesce(gender, v_p.gender) where id = v_id;
    if p_keep_name then
      update public.learners
         set certificate_name = coalesce(certificate_name, v_p.certificate_name),
             certificate_name_key_version = case when certificate_name is null
               then v_p.certificate_name_key_version else certificate_name_key_version end
       where id = v_id;
    end if;
  else
    perform public.check_nickname(v_p.class_id, p_nickname);
    insert into public.learners (nickname, grade, avatar, language, certificate_name,
      certificate_name_key_version, gender)
    values (btrim(p_nickname), v_p.grade, coalesce(p_avatar, 'robot'), coalesce(p_language, 'en'),
            case when p_keep_name then v_p.certificate_name end,
            case when p_keep_name then v_p.certificate_name_key_version end,
            v_p.gender)
    returning id into v_id;
    insert into public.learner_guardians (learner_id, user_id) values (v_id, v_user);
  end if;
  insert into public.class_learners (class_id, learner_id) values (v_p.class_id, v_id)
  on conflict do nothing;
  perform public.give_consents(v_id, v_user, v_p.class_id, p_notice, p_keep_name);
  delete from public.pending_enrolments where id = v_p.id;
  return v_id;
end
$$;

drop function public.enrol_into_family(text, int, text, text, text);
/** A parent adds a child to their family group: gender and an age band are required (§5.1). */
create function public.enrol_into_family(p_nickname text, p_grade int, p_avatar text,
  p_language text, p_notice text, p_gender public.gender, p_age_band text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult(); v_class uuid := public.my_family_class(); v_id uuid;
begin
  if v_class is null then
    raise exception 'start a family group first' using errcode = 'P0002';
  end if;
  if p_gender is null then
    raise exception 'choose female or male' using errcode = '22023';
  end if;
  if p_age_band is null or p_age_band not in ('5-6', '7-9', '10-12', '13-15', '16-17') then
    raise exception 'choose an age band' using errcode = '22023';
  end if;
  perform public.check_nickname(v_class, p_nickname);
  insert into public.learners (nickname, grade, avatar, language, gender, age_band)
  values (btrim(p_nickname), p_grade, coalesce(p_avatar, 'robot'), coalesce(p_language, 'en'),
          p_gender, p_age_band)
  returning id into v_id;
  insert into public.learner_guardians (learner_id, user_id) values (v_id, v_user);
  insert into public.class_learners (class_id, learner_id) values (v_class, v_id);
  perform public.give_consents(v_id, v_user, v_class, p_notice, false);
  return v_id;
end
$$;

-- --- Adults answer for themselves ----------------------------------------------------------------

/** What this adult has answered, for their own account screen and the once-only prompt. */
create function public.my_who()
returns table (gender public.gender, age_band text, province text)
language sql stable security definer
set search_path = ''
as $$
  select a.gender, a.age_band, a.province from public.adults a where a.user_id = public.current_adult()
$$;

/** An adult (teacher, coach, parent, personal learner) answers for themselves; age and province optional. */
create function public.set_my_who(p_gender public.gender, p_age_band text default null,
  p_province text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if p_gender is null then
    raise exception 'choose female or male' using errcode = '22023';
  end if;
  update public.adults
     set gender = p_gender,
         age_band = nullif(p_age_band, ''),
         province = nullif(btrim(coalesce(p_province, '')), '')
   where user_id = v_user;
end
$$;

-- --- Learners: answered by their parent, or corrected by their teacher ----------------------------

/** May the caller answer for this learner: a guardian, or a teacher or coach of one of their classes. */
create function public.may_answer_for(p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_guardian(p_learner) or exists (
    select 1 from public.class_learners cl
     where cl.learner_id = p_learner and public.is_class_staff(cl.class_id))
$$;

/**
 * The learners this adult answers for who have no gender yet (the once-only prompt at sign-in),
 * by nickname: their own children, and the learners in classes they teach. The answers themselves
 * are never listed back.
 */
create function public.learners_to_answer()
returns table (learner_id uuid, nickname text, family boolean)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.nickname, exists (
      select 1 from public.class_learners cl
       where cl.learner_id = l.id and public.is_family_class(cl.class_id))
    from public.learners l
   where l.gender is null and l.self_user_id is null and public.may_answer_for(l.id)
   order by l.nickname
$$;

/** A learner's answers, for their parent or teacher to see and change (never with a name elsewhere). */
create function public.learner_who(p_learner uuid)
returns table (gender public.gender, age_band text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.may_answer_for(p_learner) then
    raise exception 'only the child''s parent or teacher can see that' using errcode = '42501';
  end if;
  return query select l.gender, l.age_band from public.learners l where l.id = p_learner;
end
$$;

/** A parent answers or changes; a teacher answers or corrects for a learner in their class. */
create function public.set_learner_who(p_learner uuid, p_gender public.gender,
  p_age_band text default null) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not public.may_answer_for(p_learner) then
    raise exception 'only the child''s parent or teacher can answer for them' using errcode = '42501';
  end if;
  if p_gender is null then
    raise exception 'choose female or male' using errcode = '22023';
  end if;
  if p_age_band is not null and p_age_band not in ('5-6', '7-9', '10-12', '13-15', '16-17') then
    raise exception 'choose an age band' using errcode = '22023';
  end if;
  update public.learners
     set gender = p_gender, age_band = coalesce(p_age_band, age_band)
   where id = p_learner;
end
$$;

-- --- Schools, clubs and family groups -------------------------------------------------------------

/**
 * Province, quintile (schools) and area type, set by the organisation's admin when setting up, or
 * by the back office at verification; a family group's own adult sets its province.
 */
create function public.set_organisation_place(p_org uuid, p_province text,
  p_quintile int default null, p_area public.area_type default null) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_kind text;
begin
  select kind::text into v_kind from public.organisations where id = p_org;
  if v_kind is null then
    raise exception 'no such school or club' using errcode = 'P0002';
  end if;
  if not (public.is_org_staff(p_org, true) or public.has_role('coach_verifier')
          or public.has_role('support')) then
    raise exception 'only the school''s or club''s admin can change that' using errcode = '42501';
  end if;
  if p_quintile is not null and v_kind <> 'school' then
    raise exception 'only schools have a quintile' using errcode = '22023';
  end if;
  update public.organisations
     set province = nullif(btrim(coalesce(p_province, '')), ''),
         quintile = p_quintile,
         area = case when v_kind = 'family' then null else p_area end
   where id = p_org;
end
$$;

-- --- User type, worked out (never entered) ----------------------------------------------------------

/** Each learner's kind for reports: personal, family, club or school (a learner can be in several). */
create view public.learner_kinds with (security_invoker = true) as
  select l.id as learner_id, 'personal'::text as kind from public.learners l where l.self_user_id is not null
  union
  select cl.learner_id, o.kind::text
    from public.class_learners cl
    join public.classes c on c.id = cl.class_id
    join public.organisations o on o.id = c.organisation_id;

/** Each adult's kinds: teacher (a school class) or coach (a club class), parent (a child's guardian). */
create view public.adult_kinds with (security_invoker = true) as
  select cs.user_id, case when o.kind::text = 'school' then 'teacher' else 'coach' end as kind
    from public.class_staff cs
    join public.classes c on c.id = cs.class_id
    join public.organisations o on o.id = c.organisation_id
   where o.kind::text in ('school', 'club')
  union
  select g.user_id, 'parent' from public.learner_guardians g
    join public.learners l on l.id = g.learner_id where l.self_user_id is null;

revoke all on public.learner_kinds, public.adult_kinds from anon, authenticated;

-- --- Who may call what ------------------------------------------------------------------------

revoke all on function
  public.enrol_child(text, text, int, text, text, text, public.gender),
  public.create_pending_enrolment(uuid, uuid, int, bytea, int, bytea, int, text, public.gender),
  public.enrol_into_family(text, int, text, text, text, public.gender, text),
  public.my_who(), public.set_my_who(public.gender, text, text), public.may_answer_for(uuid),
  public.learners_to_answer(), public.learner_who(uuid),
  public.set_learner_who(uuid, public.gender, text),
  public.set_organisation_place(uuid, text, int, public.area_type)
from public, anon, authenticated;

grant execute on function
  public.enrol_child(text, text, int, text, text, text, public.gender),
  public.enrol_into_family(text, int, text, text, text, public.gender, text),
  public.my_who(), public.set_my_who(public.gender, text, text),
  public.learners_to_answer(), public.learner_who(uuid),
  public.set_learner_who(uuid, public.gender, text),
  public.set_organisation_place(uuid, text, int, public.area_type)
to authenticated;

grant execute on function
  public.create_pending_enrolment(uuid, uuid, int, bytea, int, bytea, int, text, public.gender)
to service_role;

-- Reports (IR-3) read the kinds as the service role; nobody else does.
grant select on public.learner_kinds, public.adult_kinds to service_role;
