-- Live help sessions LS-7c2 (docs/specs/live-sessions.md §2.8, FR-16, §7): reminders. About an
-- hour before a class or school session starts, each parent of a learner in its audience gets a
-- message in their in-app inbox (the in-platform notice). Parents who switch live reminders on
-- also get it by WhatsApp, and only by WhatsApp. The message holds only the start time; the link
-- goes to /live/. Never the session's title, the coach, the class or a learner's name, so the
-- message has no learner on it (learner_id stays empty). Public sessions send no reminders: their
-- audience is every learner with consent. The notify service (apps/notify) runs the job every
-- five minutes. Off, like every live page, until the live_sessions module is on.

alter type public.parent_message_kind add value if not exists 'live';

-- Off until the parent switches it on (opt-in, FR-16). The in-app inbox doesn't need it.
alter table public.parent_settings add column live_reminders boolean not null default false;

-- Who has had a reminder for which session, so each parent gets one per session.
create table public.live_reminders_sent (
  session_id uuid not null references public.live_sessions (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
alter table public.live_reminders_sent enable row level security;
revoke all on public.live_reminders_sent from public, anon, authenticated;

/** How long before the start the reminder goes (minutes). */
create function public.live_reminder_lead() returns int
language sql immutable
as $$ select 60 $$;

/**
 * The parent's next chosen channel after those already tried, or null (the inbox keeps it). A
 * live reminder goes only by WhatsApp, and only when the parent switched live reminders on.
 */
create or replace function public.next_parent_channel(p_message uuid)
returns public.parent_channel
language sql stable security definer
set search_path = ''
as $$
  select c from public.parent_messages m
    join public.parent_settings s on s.user_id = m.user_id
    cross join lateral unnest(s.channels) with ordinality as o(c, n)
   where m.id = p_message and o.c <> 'inbox'
     and (m.kind::text <> 'live' or (s.live_reminders and o.c = 'whatsapp'))
     and not exists (select 1 from public.parent_deliveries d
                      where d.message_id = p_message and d.channel = o.c)
   order by o.n
   limit 1
$$;

/**
 * The job (service role, every five minutes): one reminder to each parent of a learner in the
 * audience of every class or school session starting within the lead time. Returns how many.
 */
create function public.live_queue_reminders() returns int
language plpgsql security definer
set search_path = ''
as $$
declare n int;
begin
  -- A reminder still waiting (quiet hours, a channel down) after its session has started is late:
  -- it isn't sent; the inbox keeps it.
  update public.parent_deliveries d set status = 'skipped', error = 'late',
         updated_at = now()
    from public.parent_messages m
   where m.id = d.message_id and m.kind::text = 'live' and d.status = 'queued'
     and m.created_at < now() - make_interval(mins => public.live_reminder_lead());
  with due as (
    select s.id, s.starts_at, s.audience, s.class_id, s.organisation_id
      from public.live_sessions s
     where s.cancelled_at is null and s.ended_at is null
       and s.audience in ('class', 'organisation')
       and s.starts_at > now()
       and s.starts_at <= now() + make_interval(mins => public.live_reminder_lead())
       and public.live_open(public.live_org(s))
  ), parents as (
    select distinct d.id as session_id, d.starts_at, g.user_id, c.language
      from due d
      join public.classes c
        on (d.audience = 'class' and c.id = d.class_id)
        or (d.audience = 'organisation' and c.organisation_id = d.organisation_id)
      join public.class_learners cl on cl.class_id = c.id
      join public.learner_guardians g on g.learner_id = cl.learner_id
  ), one as (
    select distinct on (p.session_id, p.user_id) p.*
      from parents p
     where not exists (select 1 from public.live_reminders_sent r
                        where r.session_id = p.session_id and r.user_id = p.user_id)
     order by p.session_id, p.user_id, p.language
  ), sent as (
    insert into public.live_reminders_sent (session_id, user_id)
    select session_id, user_id from one
    on conflict do nothing
    returning session_id, user_id
  )
  insert into public.parent_messages (user_id, kind, body, language)
  select o.user_id, 'live'::public.parent_message_kind,
         to_char(o.starts_at at time zone 'Africa/Johannesburg', 'YYYY-MM-DD HH24:MI'),
         coalesce(o.language, 'en')
    from one o
    join sent s on s.session_id = o.session_id and s.user_id = o.user_id;
  get diagnostics n = row_count;
  return n;
end
$$;

/** The parent switches live reminders by WhatsApp on or off (FR-16). */
create function public.save_live_reminders(p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.is_parent() then
    raise exception 'only a parent or guardian can choose live reminders' using errcode = '42501';
  end if;
  insert into public.parent_settings (user_id, live_reminders, updated_at)
  values (v_user, coalesce(p_on, false), now())
  on conflict (user_id) do update set live_reminders = excluded.live_reminders,
    updated_at = now();
end
$$;

/** Whether the parent switched live reminders on. */
create function public.my_live_reminders() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select live_reminders from public.parent_settings
                    where user_id = public.current_adult()), false)
$$;

revoke all on function public.live_reminder_lead(), public.live_queue_reminders(),
  public.save_live_reminders(boolean), public.my_live_reminders() from public, anon, authenticated;
grant execute on function public.save_live_reminders(boolean), public.my_live_reminders()
  to authenticated;
grant execute on function public.live_queue_reminders() to service_role;
