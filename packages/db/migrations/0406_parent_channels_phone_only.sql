-- Access and profile AP-b4b2b (docs/specs/access-and-profile.md AP-6): badge notices and the
-- weekly question reach an adult who registered with only a phone number (AP-b4a).
--   * Parent messages (badges, the weekly question, event names, project shares) already go by the
--     channels the parent chose (PE-11, migration 0062). A phone-only parent could tick *Email*,
--     which has nowhere to go; now the database refuses it, and my_parent_settings says whether
--     the account has an email (has_email) and gives the account's own number (account_phone,
--     in international form) so the page can offer it for WhatsApp. Choosing WhatsApp is still
--     the parent's own opt-in, recorded per channel as before.
--   * No invitation is sent by email today (Build together circles, co-hosts and foundation
--     staff join by code or in the app), so there is nothing else to send by WhatsApp.
--   * Supabase Auth keeps a missing email as null or an empty string, the phone without "+".
-- Public class.

create or replace function public.my_parent_settings() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v public.parent_settings;
  v_email text;
  v_phone text;
begin
  select * into v from public.parent_settings where user_id = v_user;
  select coalesce(u.email::text, ''), regexp_replace(coalesce(u.phone::text, ''), '[^0-9]', '', 'g')
    into v_email, v_phone from auth.users u where u.id = v_user;
  return jsonb_build_object(
    'is_parent', public.is_parent(),
    'saved', v.user_id is not null,
    'channels', to_jsonb(coalesce(v.channels, array['inbox']::public.parent_channel[])),
    'send_day', coalesce(v.send_day, 6),
    'show_nickname', coalesce(v.show_nickname, false),
    'phone', v.phone,
    -- AP-b4b2b: a phone-only adult has no email to choose, and their own number is offered.
    'has_email', coalesce(v_email, '') <> '',
    'account_phone', case when length(coalesce(v_phone, '')) between 8 and 15
                          then '+' || v_phone end,
    'consents', coalesce((
      select jsonb_object_agg(c.channel, jsonb_build_object('given', c.given, 'at', c.at,
        'notice', c.notice_version))
      from (select distinct on (channel) channel, given, at, notice_version
              from public.parent_channel_consents where user_id = v_user
             order by channel, at desc, id desc) c), '{}'::jsonb)
  );
end
$$;

create or replace function public.save_parent_settings(
  p_channels public.parent_channel[], p_send_day int, p_show_nickname boolean, p_phone text,
  p_notice text
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_old public.parent_channel[];
  v_new public.parent_channel[];
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  c public.parent_channel;
begin
  if not public.is_parent() then
    raise exception 'only a parent or guardian can choose how to get the weekly question'
      using errcode = '42501';
  end if;
  if coalesce(p_notice, '') !~ '^[0-9]+(\.[0-9]+)*$' then
    raise exception 'notice version?' using errcode = '22023';
  end if;
  if (select count(*) from unnest(coalesce(p_channels, '{}')) x)
     <> (select count(distinct x) from unnest(coalesce(p_channels, '{}')) x) then
    raise exception 'each channel once' using errcode = '22023';
  end if;
  v_new := coalesce(p_channels, '{}');
  -- AP-b4b2b: no email channel for an account without an email (a phone-only adult).
  if 'email' = any (v_new)
     and (select coalesce(u.email::text, '') from auth.users u where u.id = v_user) = '' then
    raise exception 'this account has no email address: choose WhatsApp or SMS'
      using errcode = '22023';
  end if;
  if not ('inbox' = any (v_new)) then
    v_new := v_new || 'inbox'::public.parent_channel;
  end if;
  if not (v_new && array['whatsapp', 'sms']::public.parent_channel[]) then
    v_phone := null;
  elsif v_phone is null or v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception 'a phone number like +27821234567 is needed for WhatsApp or SMS'
      using errcode = '22023';
  end if;
  select channels into v_old from public.parent_settings where user_id = v_user;
  v_old := coalesce(v_old, array['inbox']::public.parent_channel[]);
  foreach c in array array['whatsapp', 'sms', 'email']::public.parent_channel[] loop
    if c = any (v_new) and not (c = any (v_old)) then
      insert into public.parent_channel_consents (user_id, channel, given, notice_version)
      values (v_user, c, true, p_notice);
    elsif c = any (v_old) and not (c = any (v_new)) then
      insert into public.parent_channel_consents (user_id, channel, given, notice_version)
      values (v_user, c, false, p_notice);
    end if;
  end loop;
  insert into public.parent_settings (user_id, channels, send_day, show_nickname, phone, updated_at)
  values (v_user, v_new, coalesce(p_send_day, 6), coalesce(p_show_nickname, false), v_phone, now())
  on conflict (user_id) do update set channels = excluded.channels,
    send_day = excluded.send_day, show_nickname = excluded.show_nickname,
    phone = excluded.phone, updated_at = now();
end
$$;
