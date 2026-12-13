-- Foundations FO-j1 (spec docs/specs/foundations.md §6.10, FO-43 to FO-47; owner answers
-- 2026-12-13): learners after they leave a foundation or its agreement ends.
--
--   * Leaving during the agreement (moving school, a class ending) removes only the foundation's
--     link: the learner's own profile, progress on our lessons, badges and certificates stay. The
--     foundation's admins (its data protection officer among them) are told, by nickname, for 30
--     days; nothing else is kept for the foundation.
--   * When the agreement ends (its end date has passed), every learner still in its classes is
--     taken out of them, and the family is asked to keep or delete the profile: by the in-app
--     inbox, and by email with a one-time link. Reminders at 30, 40 and 50 days.
--   * No answer in 60 days: the profile is kept if it is still in use (another class, or a parent
--     who signed in since we asked); otherwise it goes on the data protection officer's list and
--     is deleted only when they confirm (M5's confirmed deletion, 0015).
--   * Certificate codes outlive the profile (FO-46): certificate_codes keeps no link that a
--     deletion removes (0010, 0044, 0055).

-- --- Leaving during the agreement --------------------------------------------------------------

create table public.foundation_leaver_notices (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 40),
  reason text not null check (reason in ('left', 'agreement_end')),
  left_at timestamptz not null default now()
);
create index foundation_leaver_notices_org on public.foundation_leaver_notices (organisation_id, left_at);
alter table public.foundation_leaver_notices enable row level security;
revoke all on public.foundation_leaver_notices from public, anon, authenticated;

/** After a learner is taken out of a foundation's class: if it was their last class there, tell
 * the foundation. The agreement-end step sets rfa.foundation_leave_reason to say why. */
create function public.foundation_leaver_after_remove() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select c.organisation_id into v_org
    from public.classes c join public.organisations o on o.id = c.organisation_id
   where c.id = old.class_id and o.kind = 'foundation';
  if v_org is null then return null; end if;
  if exists (select 1 from public.class_learners cl join public.classes c on c.id = cl.class_id
              where cl.learner_id = old.learner_id and c.organisation_id = v_org) then
    return null;
  end if;
  insert into public.foundation_leaver_notices (organisation_id, nickname, reason)
  select v_org, l.nickname,
         coalesce(nullif(current_setting('rfa.foundation_leave_reason', true), ''), 'left')
    from public.learners l where l.id = old.learner_id;
  return null;
end
$$;

create trigger foundation_leaver_after_remove
  after delete on public.class_learners
  for each row execute function public.foundation_leaver_after_remove();

/** A foundation's class being ended: its learners with no other class there have left too (the
 * class_learners rows go by cascade, after the class is already gone). */
create function public.foundation_leaver_before_class_end() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.organisations o
                  where o.id = old.organisation_id and o.kind = 'foundation') then
    return old;
  end if;
  insert into public.foundation_leaver_notices (organisation_id, nickname, reason)
  select old.organisation_id, l.nickname,
         coalesce(nullif(current_setting('rfa.foundation_leave_reason', true), ''), 'left')
    from public.class_learners cl join public.learners l on l.id = cl.learner_id
   where cl.class_id = old.id
     and not exists (select 1 from public.class_learners o2 join public.classes c2 on c2.id = o2.class_id
                      where o2.learner_id = cl.learner_id and c2.organisation_id = old.organisation_id
                        and c2.id <> old.id);
  return old;
end
$$;

create trigger foundation_leaver_before_class_end
  before delete on public.classes
  for each row execute function public.foundation_leaver_before_class_end();

/** The foundation's admins: who left in the last 30 days (nicknames only, FO-47). */
create function public.foundation_leavers(p_org uuid)
returns table (nickname text, reason text, left_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_org is null or not public.is_org_staff(p_org, true) then
    raise exception 'only the foundation''s admins see this' using errcode = '42501';
  end if;
  return query
    select n.nickname, n.reason, n.left_at from public.foundation_leaver_notices n
     where n.organisation_id = p_org and n.left_at > now() - interval '30 days'
     order by n.left_at desc;
end
$$;

-- --- When the agreement ends -------------------------------------------------------------------

alter table public.foundation_licences add column ended_at timestamptz;

create table public.foundation_exit_choices (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.learners (id) on delete cascade,
  -- The foundation by name only: the link to it is what has ended.
  organisation_id uuid references public.organisations (id) on delete set null,
  foundation_name text not null,
  asked_at timestamptz not null default now(),
  -- Emails sent: 0 the first, then reminders at 30, 40 and 50 days.
  emails_sent int not null default 0 check (emails_sent between 0 and 4),
  -- SHA-256 of the secret in the latest email's link (the secret itself is never stored).
  token_hash text unique check (token_hash is null or token_hash ~ '^[0-9a-f]{64}$'),
  choice text check (choice in ('keep', 'delete')),
  answered_at timestamptz,
  -- No answer in 60 days: kept because it is in use, or on the data protection officer's list.
  outcome text check (outcome in ('kept', 'kept_in_use', 'listed', 'kept_by_dpo')),
  closed_at timestamptz,
  unique (learner_id, organisation_id)
);
alter table public.foundation_exit_choices enable row level security;
revoke all on public.foundation_exit_choices from public, anon, authenticated;

create function public.foundation_exit_notice(p_learner uuid, p_foundation text, p_reminder boolean)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.parent_messages (user_id, kind, learner_id, body, language)
  select g.user_id, 'notice', p_learner,
         left(case when p_reminder then 'Reminder: ' else '' end
           || 'Our agreement with ' || p_foundation || ' has ended. Choose whether to keep '
           || l.nickname || '''s profile with Robots For All (lessons, badges and certificates) '
           || 'or delete it. Open Children on your account page.', 300),
         'en'
    from public.learner_guardians g join public.learners l on l.id = g.learner_id
   where g.learner_id = p_learner
$$;

/** The daily job (service role): agreements whose end date has passed. Every learner still in the
 * foundation's classes is taken out of them, and their family is asked. Returns how many. */
create function public.foundation_agreements_end() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v record;
  r record;
  v_count int := 0;
begin
  for v in
    select f.organisation_id, o.name from public.foundation_licences f
      join public.organisations o on o.id = f.organisation_id
     where f.ends_on is not null and f.ends_on < current_date and f.ended_at is null
     for update of f
  loop
    for r in
      select distinct cl.learner_id from public.class_learners cl
        join public.classes c on c.id = cl.class_id
       where c.organisation_id = v.organisation_id
    loop
      insert into public.foundation_exit_choices (learner_id, organisation_id, foundation_name)
      values (r.learner_id, v.organisation_id, v.name)
      on conflict (learner_id, organisation_id) do nothing;
      perform public.foundation_exit_notice(r.learner_id, v.name, false);
      v_count := v_count + 1;
    end loop;
    perform set_config('rfa.foundation_leave_reason', 'agreement_end', true);
    update public.consents s set withdrawn_at = now()
      from public.classes c
     where c.id = s.class_id and c.organisation_id = v.organisation_id
       and s.control = 'class' and s.withdrawn_at is null;
    delete from public.class_learners cl using public.classes c
     where c.id = cl.class_id and c.organisation_id = v.organisation_id;
    perform set_config('rfa.foundation_leave_reason', '', true);
    update public.foundation_licences set ended_at = now() where organisation_id = v.organisation_id;
    perform public.write_audit('foundations.agreement_end', 'organisation:' || v.organisation_id,
      null, jsonb_build_object('learners', v_count), null);
  end loop;
  return v_count;
end
$$;

/** The daily job (service role): emails due today, the first at once and reminders at 30, 40 and
 * 50 days, with every parent's address. The job seals a new secret for each and reports it. */
create function public.foundation_exit_emails_due()
returns table (id uuid, email text, nickname text, foundation_name text, reminder boolean)
language sql stable security definer
set search_path = ''
as $$
  select x.id, u.email::text, l.nickname, x.foundation_name, x.emails_sent > 0
    from public.foundation_exit_choices x
    join public.learners l on l.id = x.learner_id
    join public.learner_guardians g on g.learner_id = x.learner_id
    join auth.users u on u.id = g.user_id
   where x.choice is null and x.closed_at is null and u.email is not null
     and now() >= x.asked_at + make_interval(days => case x.emails_sent
           when 0 then 0 when 1 then 30 when 2 then 40 when 3 then 50 else 100000 end)
$$;

/** The daily job (service role): an email went out with a link to this secret's hash. */
create function public.foundation_exit_email_sent(p_id uuid, p_token_hash text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.foundation_exit_choices;
begin
  if p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'bad token' using errcode = '22023';
  end if;
  update public.foundation_exit_choices
     set emails_sent = emails_sent + 1, token_hash = p_token_hash
   where id = p_id and choice is null and closed_at is null and emails_sent < 4
  returning * into v;
  if v.id is not null and v.emails_sent > 1 then
    perform public.foundation_exit_notice(v.learner_id, v.foundation_name, true);
  end if;
end
$$;

/** The daily job (service role): no answer in 60 days. Kept if still in use (another class, or a
 * parent who signed in since we asked); otherwise listed for the data protection officer. */
create function public.foundation_exit_expire() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  update public.foundation_exit_choices x
     set outcome = case
           when exists (select 1 from public.class_learners cl where cl.learner_id = x.learner_id)
             or exists (select 1 from public.learner_guardians g
                          join public.adults a on a.user_id = g.user_id
                         where g.learner_id = x.learner_id and a.last_seen_at > x.asked_at)
           then 'kept_in_use' else 'listed' end,
         closed_at = case
           when exists (select 1 from public.class_learners cl where cl.learner_id = x.learner_id)
             or exists (select 1 from public.learner_guardians g
                          join public.adults a on a.user_id = g.user_id
                         where g.learner_id = x.learner_id and a.last_seen_at > x.asked_at)
           then now() end
   where x.choice is null and x.outcome is null and x.asked_at < now() - interval '60 days';
  get diagnostics v_count = row_count;
  return v_count;
end
$$;

-- --- The family's answer -----------------------------------------------------------------------

/** A parent's answer, signed in (Children on the account page). Delete removes the profile at
 * once, as delete_learner does; the page offers the portfolio first. */
create function public.answer_foundation_exit(p_learner uuid, p_choice text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.require_adult();
  if not public.is_guardian(p_learner) then
    raise exception 'only the child''s parent or guardian can answer' using errcode = '42501';
  end if;
  if p_choice not in ('keep', 'delete') then
    raise exception 'choose keep or delete' using errcode = '22023';
  end if;
  if not exists (select 1 from public.foundation_exit_choices
                  where learner_id = p_learner and choice is null
                    and (outcome is null or outcome = 'listed')) then
    raise exception 'nothing to answer' using errcode = '22023';
  end if;
  if p_choice = 'delete' then
    delete from public.learners where id = p_learner;
    return;
  end if;
  update public.foundation_exit_choices
     set choice = 'keep', answered_at = now(), outcome = 'kept', closed_at = now(),
         token_hash = null
   where learner_id = p_learner and choice is null;
end
$$;

/** The questions waiting for the signed-in parent (Children on the account page). */
create function public.my_foundation_exits()
returns table (learner_id uuid, nickname text, foundation_name text, asked_at timestamptz,
  decide_by timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select x.learner_id, l.nickname, x.foundation_name, x.asked_at, x.asked_at + interval '60 days'
    from public.foundation_exit_choices x
    join public.learners l on l.id = x.learner_id
    join public.learner_guardians g on g.learner_id = x.learner_id and g.user_id = auth.uid()
   where x.choice is null and (x.outcome is null or x.outcome = 'listed')
   order by x.asked_at
$$;

/** The email's one-time link (no sign-in): what it is about. */
create function public.foundation_exit_by_token(p_token text)
returns table (nickname text, foundation_name text, decide_by timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select l.nickname, x.foundation_name, x.asked_at + interval '60 days'
    from public.foundation_exit_choices x join public.learners l on l.id = x.learner_id
   where x.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and x.choice is null and (x.outcome is null or x.outcome = 'listed')
$$;

/** The email's one-time link: keep the profile. Deleting needs the parent to sign in, so the
 * portfolio is offered first and a forwarded link can't delete a child's work. */
create function public.keep_foundation_exit_by_token(p_token text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  update public.foundation_exit_choices
     set choice = 'keep', answered_at = now(), outcome = 'kept', closed_at = now(),
         token_hash = null
   where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and choice is null and (outcome is null or outcome = 'listed')
  returning id into v_id;
  return v_id is not null;
end
$$;

-- --- The data protection officer ---------------------------------------------------------------

/** Profiles nobody answered for in 60 days and nothing else uses (counts and nicknames only). */
create function public.foundation_exit_deletions_due()
returns table (id uuid, nickname text, foundation_name text, asked_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('data_protection_officer') then
    raise exception 'only the data protection officer sees this' using errcode = '42501';
  end if;
  return query
    select x.id, l.nickname, x.foundation_name, x.asked_at
      from public.foundation_exit_choices x join public.learners l on l.id = x.learner_id
     where x.outcome = 'listed' and x.closed_at is null
     order by x.asked_at;
end
$$;

/** The data protection officer confirms: delete these profiles (or keep one, with a reason). */
create function public.confirm_foundation_exit_deletions(p_ids uuid[]) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learners uuid[];
begin
  if not public.has_role('data_protection_officer') then
    raise exception 'only the data protection officer can confirm deletions' using errcode = '42501';
  end if;
  select coalesce(array_agg(learner_id), '{}') into v_learners
    from public.foundation_exit_choices
   where id = any (p_ids) and outcome = 'listed' and closed_at is null;
  if cardinality(v_learners) = 0 then return 0; end if;
  perform public.write_audit('foundations.exit_deleted', 'learners',
    null, jsonb_build_object('count', cardinality(v_learners)), null);
  delete from public.learners where id = any (v_learners);
  return cardinality(v_learners);
end
$$;

create function public.keep_foundation_exit(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('data_protection_officer') then
    raise exception 'only the data protection officer can do that' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
  update public.foundation_exit_choices
     set outcome = 'kept_by_dpo', closed_at = now(), token_hash = null
   where id = p_id and outcome = 'listed' and closed_at is null;
  if not found then raise exception 'not on the list' using errcode = '22023'; end if;
  perform public.write_audit('foundations.exit_kept', 'exit:' || p_id, null, null, btrim(p_reason));
end
$$;

/** The daily job (service role): the foundation's notices of who left are kept 30 days. */
create function public.purge_foundation_leaver_notices() returns int
language sql security definer
set search_path = ''
as $$
  with d as (delete from public.foundation_leaver_notices
              where left_at < now() - interval '30 days' returning 1)
  select count(*)::int from d
$$;

revoke all on function public.foundation_leaver_after_remove(), public.foundation_leaver_before_class_end(), public.foundation_exit_notice(uuid, text, boolean),
  public.foundation_agreements_end(), public.foundation_exit_emails_due(),
  public.foundation_exit_email_sent(uuid, text), public.foundation_exit_expire(),
  public.purge_foundation_leaver_notices(), public.foundation_leavers(uuid),
  public.answer_foundation_exit(uuid, text), public.my_foundation_exits(),
  public.foundation_exit_by_token(text), public.keep_foundation_exit_by_token(text),
  public.foundation_exit_deletions_due(), public.confirm_foundation_exit_deletions(uuid[]),
  public.keep_foundation_exit(uuid, text)
  from public, anon, authenticated;
grant execute on function public.foundation_agreements_end(), public.foundation_exit_emails_due(),
  public.foundation_exit_email_sent(uuid, text), public.foundation_exit_expire(),
  public.purge_foundation_leaver_notices()
  to service_role;
grant execute on function public.foundation_leavers(uuid), public.answer_foundation_exit(uuid, text),
  public.my_foundation_exits(), public.foundation_exit_deletions_due(),
  public.confirm_foundation_exit_deletions(uuid[]), public.keep_foundation_exit(uuid, text)
  to authenticated;
grant execute on function public.foundation_exit_by_token(text),
  public.keep_foundation_exit_by_token(text)
  to anon, authenticated;
