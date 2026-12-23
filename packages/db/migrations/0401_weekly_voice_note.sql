-- Voice VO-d2c (docs/specs/voice.md §4.4, VO-11): the weekly question's voice note on WhatsApp.
-- A template can't carry audio, so the voice note goes only when the parent asks for it: the
-- weekly question's template gets a fourth quick-reply button, *Listen* (payload
-- `v:<message id>`), and the tap opens WhatsApp's service window, in which notify may send the
-- reviewed recording of exactly the question's words. This function says what to send: the
-- message's words and language, only to the parent's own WhatsApp number, only for a weekly
-- question, and only while the voice module's home sub-switch (`voice.home`, migration 0250) is
-- on for the platform and for every organisation the parent is in (the inbox hides *Listen* the
-- same way). Nothing is written: listening leaves no record of who listened.

create function public.notify_voice_note(p_message uuid, p_phone text)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.parent_messages;
begin
  select m.* into v from public.parent_messages m
    join public.parent_settings s on s.user_id = m.user_id
   where m.id = p_message and m.kind = 'question'
     and s.phone = p_phone and 'whatsapp' = any (s.channels);
  if v.id is null then return null; end if;
  if not public.module_sub_on('voice.home', null) then
    return jsonb_build_object('voice', false);
  end if;
  if exists (
    with orgs as (
      select s.organisation_id as id from public.organisation_staff s where s.user_id = v.user_id
      union
      select c.organisation_id from public.class_staff cs
        join public.classes c on c.id = cs.class_id where cs.user_id = v.user_id
      union
      select c.organisation_id from public.learner_guardians g
        join public.class_learners cl on cl.learner_id = g.learner_id
        join public.classes c on c.id = cl.class_id
       where g.user_id = v.user_id
    )
    select 1 from orgs where orgs.id is not null and not public.module_sub_on('voice.home', orgs.id)
  ) then
    return jsonb_build_object('voice', false);
  end if;
  return jsonb_build_object('voice', true, 'body', v.body, 'language', v.language);
end
$$;
revoke all on function public.notify_voice_note(uuid, text) from public, anon, authenticated;
grant execute on function public.notify_voice_note(uuid, text) to service_role;
