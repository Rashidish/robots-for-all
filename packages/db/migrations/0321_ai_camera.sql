-- AI Lab AI-h1 (docs/specs/ai-lab.md AI-13, lawyer review §3.8): who may open the camera trainer.
-- Built now, off until the lawyer's sign-off is recorded on the `ai_lab_camera` legal switch
-- (migration 0277) and the owner switches it on. The same rules as the sound trainer (0318):
--
--   * Nothing about a picture is stored here or anywhere: the trainer turns each camera picture
--     into numbers on the device, keeps no frames, and refuses any picture with a face in it
--     (AI-6, AI-13). This migration stores only who may open it.
--   * Adults may use it once the switch and the module are on.
--   * Children only when a teacher of one of their classes (or the parent, for a family group)
--     switched it on for that class, and a parent or guardian consented to the wording in use now
--     (consent control `ai_camera`).
--   * ai_camera_check() says why not, in one word, so the page can explain it.

alter type public.consent_control add value if not exists 'ai_camera';

alter table public.classes add column ai_camera_on boolean not null default false;

/** The consent wording's version (the parent's page shows the words for this version). */
create function public.ai_camera_notice() returns text
language sql immutable
set search_path = ''
as $$ select '1.0'::text $$;
revoke all on function public.ai_camera_notice() from public;
grant execute on function public.ai_camera_notice() to anon, authenticated;

/** A class's teachers and coaches (or the organisation's admin) switch the camera trainer on or off. */
create function public.set_class_ai_camera(p_class uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_before boolean;
begin
  perform public.require_adult();
  select organisation_id, ai_camera_on into v_org, v_before from public.classes where id = p_class;
  if v_org is null or not (public.is_class_staff(p_class) or public.is_org_staff(v_org, true)) then
    raise exception 'only the class''s teachers and coaches or the organisation''s admin can change that'
      using errcode = '42501';
  end if;
  if v_before = coalesce(p_on, false) then return; end if;
  update public.classes set ai_camera_on = coalesce(p_on, false) where id = p_class;
  perform public.write_audit('classes.ai_camera', 'classes:' || p_class,
    jsonb_build_object('on', v_before), jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;
revoke all on function public.set_class_ai_camera(uuid, boolean) from public, anon;
grant execute on function public.set_class_ai_camera(uuid, boolean) to authenticated;

/** This child has a parent's consent to the wording in use now (or their own, as an adult). */
create function public.has_ai_camera_consent(p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.consents c
    where c.learner_id = p_learner and c.control::text = 'ai_camera' and c.withdrawn_at is null
      and c.notice_version = public.ai_camera_notice())
$$;
revoke all on function public.has_ai_camera_consent(uuid) from public, anon, authenticated;

/** A parent or guardian turns the camera trainer on or off for their child, with the wording's version. */
create function public.set_ai_camera_consent(p_learner uuid, p_on boolean, p_notice text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not (public.is_guardian(p_learner)
          or exists (select 1 from public.learners l
                      where l.id = p_learner and l.self_user_id = v_user)) then
    raise exception 'only the child''s parent or guardian can change that' using errcode = '42501';
  end if;
  update public.consents set withdrawn_at = now()
   where learner_id = p_learner and control::text = 'ai_camera' and withdrawn_at is null;
  if p_on then
    if not public.legal_switch_on('ai_lab_camera') then
      raise exception 'the camera trainer is not open yet' using errcode = '22023';
    end if;
    if p_notice is distinct from public.ai_camera_notice() then
      raise exception 'the consent wording has changed: read it again' using errcode = '22023';
    end if;
    insert into public.consents (learner_id, user_id, control, notice_version)
    values (p_learner, v_user, 'ai_camera'::text::public.consent_control, p_notice);
  end if;
end
$$;
revoke all on function public.set_ai_camera_consent(uuid, boolean, text) from public, anon;
grant execute on function public.set_ai_camera_consent(uuid, boolean, text) to authenticated;

/** Whether each of the parent's children may use the camera trainer, for the Children page. */
create function public.my_children_ai_camera()
returns table (learner_id uuid, camera_on boolean)
language sql stable security definer
set search_path = ''
as $$
  select g.learner_id, public.has_ai_camera_consent(g.learner_id)
    from public.learner_guardians g where g.user_id = public.current_adult()
$$;
revoke all on function public.my_children_ai_camera() from public, anon;
grant execute on function public.my_children_ai_camera() to authenticated;

/**
 * May the person asking open the camera trainer now? Null when they may, else why not:
 * 'switch' (the legal switch is off), 'sign_in' (signed out), 'module' (switched off where they
 * learn or teach), 'teacher' (no class of theirs has it on), 'consent' (no parent's consent).
 */
create function public.ai_camera_check() returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid;
begin
  if not public.legal_switch_on('ai_lab_camera') then return 'switch'; end if;
  if v_learner is not null then
    if not public.module_on_for_learner('ai_lab_camera', v_learner) then return 'module'; end if;
    if not exists (select 1 from public.class_learners cl
                     join public.classes c on c.id = cl.class_id
                    where cl.learner_id = v_learner and c.ai_camera_on) then
      return 'teacher';
    end if;
    if not public.has_ai_camera_consent(v_learner) then return 'consent'; end if;
    return null;
  end if;
  v_adult := public.current_adult();
  if v_adult is null then return 'sign_in'; end if;
  if not public.module_on_for_adult('ai_lab_camera', v_adult) then return 'module'; end if;
  return null;
end
$$;
revoke all on function public.ai_camera_check() from public;
grant execute on function public.ai_camera_check() to anon, authenticated;
