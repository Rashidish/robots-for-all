-- Parent engagement PE-b (spec docs/specs/parent-engagement.md PE-7, PE-11): each parent's
-- choices for the weekly question (channels in order of preference, the day, whether the child's
-- nickname may appear), a consent record per channel (time and notice version, kept as history),
-- and the in-app inbox with the three reply buttons. The weekly job (PE-d) fills the inbox; the
-- notify Worker (PE-c) reads the settings. Parents only: a channel is chosen by the parent, never
-- by a school. Children never receive messages, and nothing here is readable by anyone but the
-- parent (and the service role that sends).

create type public.parent_channel as enum ('inbox', 'whatsapp', 'sms', 'email');
create type public.parent_message_kind as enum ('question', 'badge', 'notice');
create type public.parent_reply as enum ('did_it', 'not_yet', 'help');

create table public.parent_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- In order of preference; the in-app inbox is always there (the fallback, PE-12).
  channels public.parent_channel[] not null default array['inbox']::public.parent_channel[]
    check ('inbox' = any (channels) and cardinality(channels) between 1 and 4),
  -- 1 Monday … 7 Sunday.
  send_day int not null default 6 check (send_day between 1 and 7),
  show_nickname boolean not null default false,
  -- Only for WhatsApp or SMS, in international form (+27…); the parent's own number.
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  updated_at timestamptz not null default now(),
  check (phone is not null or not (channels && array['whatsapp', 'sms']::public.parent_channel[]))
);

-- Every opt-in and opt-out, kept (PE-11): the latest row per channel is the parent's choice.
create table public.parent_channel_consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  channel public.parent_channel not null check (channel <> 'inbox'),
  given boolean not null,
  notice_version text not null check (notice_version ~ '^[0-9]+(\.[0-9]+)*$'),
  at timestamptz not null default now()
);
create index parent_channel_consents_user on public.parent_channel_consents (user_id, channel, at desc);

create table public.parent_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.parent_message_kind not null,
  -- The child the question is about (a weekly question), never shown to anyone else.
  learner_id uuid references public.learners (id) on delete set null,
  lesson_id text check (lesson_id is null or lesson_id ~ '^(p[1-3]|j)-[a-z]+-[0-9]{2}$'),
  week text check (week is null or week ~ '^[0-9]{4}-W[0-9]{2}$'),
  body text not null check (length(btrim(body)) between 3 and 300),
  language text not null default 'en' check (language ~ '^[a-z]{2,3}$'),
  created_at timestamptz not null default now(),
  reply public.parent_reply,
  replied_at timestamptz,
  -- Help: the parent asked us to tell the child's teacher (one tap, PE-7).
  teacher_told_at timestamptz,
  check ((reply is null) = (replied_at is null)),
  check (kind = 'question' or reply is null),
  check (teacher_told_at is null or reply = 'help')
);
create index parent_messages_user on public.parent_messages (user_id, created_at desc);

alter table public.parent_settings enable row level security;
alter table public.parent_channel_consents enable row level security;
alter table public.parent_messages enable row level security;
-- No policies: everything goes through the functions below (and the service role for sending).
revoke all on public.parent_settings, public.parent_channel_consents, public.parent_messages
  from public, anon, authenticated;

/** True when the signed-in adult is a parent or guardian of at least one child. */
create function public.is_parent() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.learner_guardians where user_id = public.current_adult())
$$;

/** The parent's choices and the latest consent per channel (Your account → Weekly question). */
create function public.my_parent_settings() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v public.parent_settings;
begin
  select * into v from public.parent_settings where user_id = v_user;
  return jsonb_build_object(
    'is_parent', public.is_parent(),
    'saved', v.user_id is not null,
    'channels', to_jsonb(coalesce(v.channels, array['inbox']::public.parent_channel[])),
    'send_day', coalesce(v.send_day, 6),
    'show_nickname', coalesce(v.show_nickname, false),
    'phone', v.phone,
    'consents', coalesce((
      select jsonb_object_agg(c.channel, jsonb_build_object('given', c.given, 'at', c.at,
        'notice', c.notice_version))
      from (select distinct on (channel) channel, given, at, notice_version
              from public.parent_channel_consents where user_id = v_user
             order by channel, at desc, id desc) c), '{}'::jsonb)
  );
end
$$;

/**
 * Saves the parent's choices (PE-11). Each channel newly chosen records consent with the notice
 * version the parent saw; each channel dropped records the opt-out. The inbox is always kept,
 * last if the parent didn't place it. The number is kept only while WhatsApp or SMS is chosen.
 */
create function public.save_parent_settings(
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

/** The parent's inbox, newest first (PE-7): the child's nickname, the question and the reply. */
create function public.my_parent_messages()
returns table (
  id uuid, kind public.parent_message_kind, nickname text, lesson_id text, body text,
  language text, created_at timestamptz, reply public.parent_reply, teacher_told boolean,
  can_reply boolean, can_tell_teacher boolean
)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_latest uuid;
begin
  select m.id into v_latest from public.parent_messages m
   where m.user_id = v_user and m.kind = 'question'
   order by m.created_at desc, m.id desc limit 1;
  return query
  select m.id, m.kind, l.nickname, m.lesson_id, m.body, m.language, m.created_at, m.reply,
         m.teacher_told_at is not null,
         m.id = v_latest,
         m.id = v_latest and m.reply = 'help' and m.teacher_told_at is null
           and exists (select 1 from public.class_learners cl where cl.learner_id = m.learner_id)
    from public.parent_messages m
    left join public.learners l on l.id = m.learner_id
   where m.user_id = v_user
   order by m.created_at desc, m.id desc
   limit 20;
end
$$;

/**
 * The parent's reply to a weekly question (PE-4, PE-7): one reply per question, which can be
 * changed until the next question arrives. Buttons only: nothing typed is ever stored.
 */
create function public.reply_parent_message(p_id uuid, p_reply public.parent_reply) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v public.parent_messages;
begin
  select * into v from public.parent_messages where id = p_id and user_id = v_user;
  if v.id is null or v.kind <> 'question' then
    raise exception 'no such question' using errcode = '42501';
  end if;
  if exists (select 1 from public.parent_messages m where m.user_id = v_user
               and m.kind = 'question' and (m.created_at, m.id) > (v.created_at, v.id)) then
    raise exception 'a newer question has arrived; this one can no longer be changed'
      using errcode = '22023';
  end if;
  if p_reply is null then
    raise exception 'reply?' using errcode = '22023';
  end if;
  update public.parent_messages
     set reply = p_reply, replied_at = now(),
         teacher_told_at = case when p_reply = 'help' then teacher_told_at end
   where id = p_id;
end
$$;

/** Help, then one tap: the child's teacher sees that this family asked for help (PE-7). */
create function public.tell_teacher_help(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v public.parent_messages;
begin
  select * into v from public.parent_messages where id = p_id and user_id = v_user;
  if v.id is null or v.reply is distinct from 'help' then
    raise exception 'tap Help first' using errcode = '22023';
  end if;
  if not exists (select 1 from public.class_learners where learner_id = v.learner_id) then
    raise exception 'this child is in no class, so there is no teacher to tell'
      using errcode = '22023';
  end if;
  update public.parent_messages set teacher_told_at = coalesce(teacher_told_at, now())
   where id = p_id;
end
$$;

revoke all on function public.is_parent(), public.my_parent_settings(),
  public.save_parent_settings(public.parent_channel[], int, boolean, text, text),
  public.my_parent_messages(), public.reply_parent_message(uuid, public.parent_reply),
  public.tell_teacher_help(uuid) from public, anon;
grant execute on function public.is_parent(), public.my_parent_settings(),
  public.save_parent_settings(public.parent_channel[], int, boolean, text, text),
  public.my_parent_messages(), public.reply_parent_message(uuid, public.parent_reply),
  public.tell_teacher_help(uuid) to authenticated;
