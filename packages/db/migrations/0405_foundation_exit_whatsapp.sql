-- Access and profile AP-b4b2a (docs/specs/access-and-profile.md AP-6; foundations FO-45, migration
-- 0194): when a foundation's agreement ends, a parent who registered with only a phone number
-- (AP-b4a) is asked to keep or delete the child's profile by WhatsApp, as others are by email, at
-- once and again at 30, 40 and 50 days while nobody has answered.
--   * The message carries no one-time link and no child's nickname: it names the foundation and
--     links to the account page, where the parent signs in and answers under Children (the inbox
--     notice is there too). A link that keeps without signing in stays email-only.
--   * The parent messaging service (apps/notify), the only holder of the WhatsApp keys, asks
--     foundation_exit_whatsapp_due once a day and sends Meta's approved utility template; nothing
--     is sent until the owner sets it. Each sent message is counted per parent, apart from the
--     emails, so the email schedule and its link are left as they were.
--   * foundation_exit_emails_due (0194) now skips an empty email (a phone-only parent).
-- Public class.

create table public.foundation_exit_whatsapp (
  choice_id uuid not null references public.foundation_exit_choices (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Messages sent: 0 the first, then reminders at 30, 40 and 50 days.
  sent int not null default 0 check (sent between 0 and 4),
  primary key (choice_id, user_id)
);
alter table public.foundation_exit_whatsapp enable row level security;
revoke all on public.foundation_exit_whatsapp from public, anon, authenticated;

/** Keep-or-delete messages due today to parents with no email but a phone number (service only). */
create function public.foundation_exit_whatsapp_due(p_limit int default 50)
returns table (id uuid, user_id uuid, phone text, foundation_name text, reminder boolean)
language sql stable security definer
set search_path = ''
as $$
  select x.id, g.user_id, '+' || regexp_replace(u.phone, '[^0-9]', '', 'g'), x.foundation_name,
         coalesce(w.sent, 0) > 0
    from public.foundation_exit_choices x
    join public.learner_guardians g on g.learner_id = x.learner_id
    join auth.users u on u.id = g.user_id
    left join public.foundation_exit_whatsapp w on w.choice_id = x.id and w.user_id = g.user_id
   where x.choice is null and x.closed_at is null
     and coalesce(u.email::text, '') = ''
     and length(regexp_replace(coalesce(u.phone::text, ''), '[^0-9]', '', 'g')) between 8 and 15
     and now() >= x.asked_at + make_interval(days => case coalesce(w.sent, 0)
           when 0 then 0 when 1 then 30 when 2 then 40 when 3 then 50 else 100000 end)
   order by x.asked_at, x.id, g.user_id
   limit greatest(1, least(coalesce(p_limit, 50), 200))
$$;
revoke all on function public.foundation_exit_whatsapp_due(int) from public, anon, authenticated;
grant execute on function public.foundation_exit_whatsapp_due(int) to service_role;

/** The parent messaging service: a keep-or-delete message went to this parent (service only). */
create function public.foundation_exit_whatsapp_sent(p_id uuid, p_user uuid) returns void
language sql security definer
set search_path = ''
as $$
  insert into public.foundation_exit_whatsapp as w (choice_id, user_id, sent)
  select x.id, p_user, 1 from public.foundation_exit_choices x
   where x.id = p_id and x.choice is null and x.closed_at is null
  on conflict (choice_id, user_id) do update set sent = least(w.sent + 1, 4)
$$;
revoke all on function public.foundation_exit_whatsapp_sent(uuid, uuid) from public, anon, authenticated;
grant execute on function public.foundation_exit_whatsapp_sent(uuid, uuid) to service_role;

/** Keep-or-delete emails (0194), now skipping an empty email (a phone-only parent). */
create or replace function public.foundation_exit_emails_due()
returns table (id uuid, email text, nickname text, foundation_name text, reminder boolean)
language sql stable security definer
set search_path = ''
as $$
  select x.id, u.email::text, l.nickname, x.foundation_name, x.emails_sent > 0
    from public.foundation_exit_choices x
    join public.learners l on l.id = x.learner_id
    join public.learner_guardians g on g.learner_id = x.learner_id
    join auth.users u on u.id = g.user_id
   where x.choice is null and x.closed_at is null and coalesce(u.email::text, '') <> ''
     and now() >= x.asked_at + make_interval(days => case x.emails_sent
           when 0 then 0 when 1 then 30 when 2 then 40 when 3 then 50 else 100000 end)
$$;
