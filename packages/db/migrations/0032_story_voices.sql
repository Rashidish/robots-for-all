-- Junior stories voices (junior-stories spec §5, step 4): the parent's consent for their child to
-- record cartoon-voice lines. Only the consent is stored here; the recordings themselves never
-- leave the phone. Ticked (optional) at enrolment and changed in the parent's account.
-- consent_control gets a new value; a value added in a transaction can't be used in it, so the
-- functions compare it as text and are written in plpgsql (checked when called), as in 0028.

alter type public.consent_control add value if not exists 'voices';

/** Whether a child's parent lets them record cartoon-voice lines. */
create function public.has_voices_consent(p_learner uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return exists (select 1 from public.consents c
    where c.learner_id = p_learner and c.control::text = 'voices' and c.withdrawn_at is null);
end
$$;

/** A parent or guardian turns voice recording on or off for their child. */
create function public.set_voices_consent(p_learner uuid, p_on boolean, p_notice text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.is_guardian(p_learner) then
    raise exception 'only the child''s parent or guardian can change that' using errcode = '42501';
  end if;
  if p_on then
    if coalesce(p_notice, '') !~ '^[0-9]+(\.[0-9]+)*$' then
      raise exception 'notice version?' using errcode = '22023';
    end if;
    if not public.has_voices_consent(p_learner) then
      insert into public.consents (learner_id, user_id, control, notice_version)
      values (p_learner, v_user, 'voices'::text::public.consent_control, p_notice);
    end if;
  else
    update public.consents set withdrawn_at = now()
     where learner_id = p_learner and control::text = 'voices' and withdrawn_at is null;
  end if;
end
$$;

/** Whether each of the parent's children may record (Your children). */
create function public.my_children_voices()
returns table (learner_id uuid, voices_on boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return query
    select g.learner_id, public.has_voices_consent(g.learner_id)
      from public.learner_guardians g where g.user_id = public.current_adult();
end
$$;

/** For a learner's own session: may this child record? False for anyone else. */
create function public.my_voices() returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare v uuid := public.current_learner();
begin
  return v is not null and public.has_voices_consent(v);
end
$$;

revoke all on function public.has_voices_consent(uuid) from public, anon, authenticated;
revoke all on function public.set_voices_consent(uuid, boolean, text),
  public.my_children_voices(), public.my_voices() from public, anon;
grant execute on function public.set_voices_consent(uuid, boolean, text),
  public.my_children_voices(), public.my_voices() to authenticated;
