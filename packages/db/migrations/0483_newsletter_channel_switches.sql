-- Modules MOD-g4an and MOD-g4ao (docs/specs/modules.md §5.8, Newsletter): the newsletter by email
-- (newsletter NL-a2a, NL-b2) and on WhatsApp (NL-a2b, NL-d3) are sub-switches of the newsletter
-- module in the module register's mirror (migration 0187), site switches newsletter_email and
-- newsletter_whatsapp, both on (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the two
-- the same).
--   * Read for the platform: subscribers are adults from every organisation, or none.
--   * Off, the database takes no new subscriber on that channel (a guard on insert reading the
--     sub-switch's platform value, so no existing function changes), and the notify service asks
--     newsletter_channel_on before it sends any confirmation, issue, alert or invitation on that
--     channel, so nothing goes out.
--   * Subscribers already in stay as they are: they can still unsubscribe (or send STOP), their
--     subscription is not ended, and sending starts again when the switch is back on. Test sends to
--     staff and News in the app are not touched. Nothing is deleted.

insert into public.module_subs (id, module, feature) values
  ('newsletter.email', 'newsletter', 'newsletter_email'),
  ('newsletter.whatsapp', 'newsletter', 'newsletter_whatsapp');

/** Whether the newsletter goes out on this channel now (notify service; MOD-g4an, MOD-g4ao). */
create function public.newsletter_channel_on(p_channel text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_channel in ('email', 'whatsapp')
     and coalesce(public.module_sub_on('newsletter.' || p_channel), false);
$$;
revoke execute on function public.newsletter_channel_on(text) from public, anon, authenticated;
grant execute on function public.newsletter_channel_on(text) to service_role;

/** No new subscriber on a channel that is switched off (MOD-g4an, MOD-g4ao). */
create function public.newsletter_channel_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- The sub-switch's own platform value: the legal switch and the module are checked where people
  -- subscribe (newsletter_subscribe and newsletter_subscribe_whatsapp), as before.
  if exists (select 1 from public.module_sub_values v
              where v.sub = 'newsletter.' || new.channel and v.level = 'platform' and not v.is_on)
  then
    raise exception 'the newsletter on % is switched off for now', new.channel
      using errcode = '42501';
  end if;
  return new;
end
$$;
revoke execute on function public.newsletter_channel_guard() from public, anon, authenticated;

create trigger newsletter_channel_guard before insert on public.newsletter_subscribers
  for each row execute function public.newsletter_channel_guard();
