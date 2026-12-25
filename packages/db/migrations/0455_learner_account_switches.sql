-- Modules MOD-g4ag and MOD-g4ah (docs/specs/modules.md §5.8, Classes and accounts): teachers
-- creating learner accounts (M5 step 4b, migrations 0010 and 0014) and parents creating accounts
-- (M5 FR-5 and family groups, migration 0024) are sub-switches of the accounts module in the
-- module register's mirror (migration 0187), with their site switches teacher_learners and
-- parent_learners, both on (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two the
-- same).
--   * Read for the platform, the class's kind of organisation, the organisation and the class
--     (module_sub_on with the class as the unit), like Collect mode (migration 0422).
--   * accounts.teacher_learners off: create_pending_enrolment (the teacher's list, sent by the
--     certificate service) refuses with plain words, so no new enrolment request is made. Requests
--     already sent can still be confirmed by the parent, and nothing is deleted.
--   * accounts.parent_learners off: a parent can't add a new child, from a class's enrolment link
--     (enrol_child) or in a family group (enrol_into_family). A parent can still link a child they
--     already have to a class (link_child), and still confirm a school's request (confirm_enrolment).
--   * The bodies below are migration 0037's, with the check added; signatures and grants unchanged.

insert into public.module_subs (id, module, feature) values
  ('accounts.teacher_learners', 'accounts', 'teacher_learners'),
  ('accounts.parent_learners', 'accounts', 'parent_learners');

/** Whether a sub-switch of accounts is on for one class (its organisation, kind and itself). */
create function public.class_accounts_sub_on(p_sub text, p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_sub_on(p_sub, c.organisation_id, 'class', c.id)
    from public.classes c where c.id = p_class
$$;
revoke all on function public.class_accounts_sub_on(text, uuid) from public, anon, authenticated;

/** A parent enrols their child from the class's link (M5 FR-5): gender is required. */
create or replace function public.enrol_child(p_enrol_token text, p_nickname text, p_grade int,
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
  -- MOD-g4ah: parents adding a new child, off for this class.
  if not coalesce(public.class_accounts_sub_on('accounts.parent_learners', v_class), false) then
    raise exception 'adding a new child is switched off for this class; ask the teacher' using errcode = '42501';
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

/** Called by the certificate service: the teacher's list carries each learner's gender. */
create or replace function public.create_pending_enrolment(p_class uuid, p_requested_by uuid,
  p_grade int, p_name bytea, p_name_key int, p_contact bytea, p_contact_key int,
  p_token_hash text, p_gender public.gender) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.class_staff where class_id = p_class and user_id = p_requested_by) then
    raise exception 'only the class''s teacher or coach can enrol learners' using errcode = '42501';
  end if;
  -- MOD-g4ag: teachers adding learners, off for this class.
  if not coalesce(public.class_accounts_sub_on('accounts.teacher_learners', p_class), false) then
    raise exception 'adding learners is switched off for this class; parents can still enrol their child from the class link' using errcode = '42501';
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

/** A parent adds a child to their family group: gender and an age band are required (§5.1). */
create or replace function public.enrol_into_family(p_nickname text, p_grade int, p_avatar text,
  p_language text, p_notice text, p_gender public.gender, p_age_band text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult(); v_class uuid := public.my_family_class(); v_id uuid;
begin
  if v_class is null then
    raise exception 'start a family group first' using errcode = 'P0002';
  end if;
  -- MOD-g4ah: parents adding a new child, off for this family.
  if not coalesce(public.class_accounts_sub_on('accounts.parent_learners', v_class), false) then
    raise exception 'adding a new child is switched off for now; your children already here carry on' using errcode = '42501';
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
