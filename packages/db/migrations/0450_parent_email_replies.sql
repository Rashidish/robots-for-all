-- EMAIL-b (parent engagement PE-10, ADR-0021): a parent's weekly question by email, with the three
-- buttons and an unsubscribe as links. The notify service signs each link with its own secret
-- (EMAIL_LINK_SECRET) over the message and the answer, so a link proves only that it came from the
-- email we sent for that message; these two functions also check that the message really went by
-- email, and answer only for the parent it was sent to. Service role only, like notify_reply.

/**
 * A button tapped in the email (PE-10): the same answer as the WhatsApp buttons (notify_reply),
 * for the parent's latest question only, once it went by email. Returns whether it was recorded.
 */
create function public.notify_reply_email(p_message uuid, p_reply public.parent_reply)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare v public.parent_messages;
begin
  if p_reply is null then return false; end if;
  select m.* into v from public.parent_messages m
   where m.id = p_message and m.kind = 'question'
     and exists (select 1 from public.parent_deliveries d
                  where d.message_id = m.id and d.channel = 'email'
                    and d.status in ('sent', 'delivered', 'read'));
  if v.id is null then return false; end if;
  if exists (select 1 from public.parent_messages m where m.user_id = v.user_id
               and m.kind = 'question' and (m.created_at, m.id) > (v.created_at, v.id)) then
    return false;
  end if;
  update public.parent_messages set reply = p_reply, replied_at = now(),
    teacher_told_at = case when p_reply = 'help' then teacher_told_at end
   where id = v.id;
  return true;
end
$$;

/**
 * Unsubscribe from an email (PE-10; the one-click List-Unsubscribe too): email is dropped from the
 * channels of the parent that message went to, the opt-out is recorded as for STOP (notify_stop),
 * and anything still queued by email moves to their next channel. Returns how many parents it
 * stopped (0 or 1; 0 also when email was already off).
 */
create function public.notify_stop_email(p_message uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_channels public.parent_channel[];
  q record;
begin
  select m.user_id into v_user from public.parent_messages m
   where m.id = p_message
     and exists (select 1 from public.parent_deliveries d
                  where d.message_id = m.id and d.channel = 'email'
                    and d.status in ('sent', 'delivered', 'read'));
  if v_user is null then return 0; end if;
  select channels into v_channels from public.parent_settings where user_id = v_user for update;
  if v_channels is null or not ('email' = any (v_channels)) then return 0; end if;
  update public.parent_settings
     set channels = array_remove(v_channels, 'email'::public.parent_channel), updated_at = now()
   where user_id = v_user;
  insert into public.parent_channel_consents (user_id, channel, given, notice_version)
  values (v_user, 'email', false, coalesce((
    select notice_version from public.parent_channel_consents
     where user_id = v_user and channel = 'email' order by at desc, id desc limit 1), '1.0'));
  for q in
    update public.parent_deliveries d set status = 'skipped', error = 'stopped', updated_at = now()
      from public.parent_messages m
     where d.message_id = m.id and m.user_id = v_user and d.channel = 'email'
       and d.status = 'queued'
    returning d.message_id
  loop
    perform public.queue_parent_delivery(q.message_id); -- the next channel, if any
  end loop;
  return 1;
end
$$;

revoke all on function public.notify_reply_email(uuid, public.parent_reply),
  public.notify_stop_email(uuid) from public, anon, authenticated;
grant execute on function public.notify_reply_email(uuid, public.parent_reply),
  public.notify_stop_email(uuid) to service_role;
