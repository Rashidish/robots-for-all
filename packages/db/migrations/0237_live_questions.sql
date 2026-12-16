-- Live help sessions LS-3a (spec docs/specs/live-sessions.md FR-12, FR-15, FR-22, §8): raised
-- hands and moderated text Q&A. Learners ask; only the host and co-hosts see questions until the
-- host shows one to the group (without the asker's nickname). Questions that look like contact
-- details or a move to another app are held back and flagged for the back office (LS-7), never
-- shown to the coach. Rate-limited. Kept with the session's log and purged with it (12 months).

/** Raised hands: when the hand went up, and when it last changed (for the rate limit). */
alter table public.live_people add column hand_up_at timestamptz,
  add column hand_changed_at timestamptz;

create table public.live_questions (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.live_sessions (id) on delete cascade,
  /** The asker's session identity, never a learner id. */
  asker text not null,
  body text not null check (char_length(body) between 1 and 280),
  /** Held back (FR-22): looks like contact details, or asks to move to another app. */
  flag text check (flag in ('contact', 'other_app')),
  shown_at timestamptz,
  answered_at timestamptz,
  hidden_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (session_id, asker) references public.live_people (session_id, identity)
    on delete cascade
);
create index live_questions_session on public.live_questions (session_id, created_at);
create index live_questions_flagged on public.live_questions (created_at) where flag is not null;
alter table public.live_questions enable row level security;
revoke all on public.live_questions from public, anon, authenticated;

alter table public.live_log drop constraint live_log_action_check;
alter table public.live_log add constraint live_log_action_check check (action in ('scheduled',
  'cancelled', 'joined', 'admitted', 'removed', 'left', 'locked', 'unlocked', 'cohost', 'ended',
  'settings', 'flagged', 'shown', 'hidden'));

/**
 * Why a question is held back (FR-22), or null. Contact details: an email address, a phone
 * number (9 or more digits, spaces and dashes allowed) or a web link; another app: the names of
 * messaging and social apps, or "add me", "dm me", "inbox me".
 */
create function public.live_flag_reason(p_text text) returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_text ~* '[a-z0-9._%+-]+@[a-z0-9-]+\.[a-z0-9.-]+'
      or p_text ~ '(\+?[0-9][ .-]?){9,}'
      or p_text ~* '(https?://|www\.|\m[a-z0-9-]+\.(com|co\.za|org|net|me|ly|io|gg)\M)'
      then 'contact'
    when p_text ~* '(\mwhats ?app\M|\mwa\.me\M|\mtelegram\M|\msignal app\M|\minsta(gram)?\M|\msnap ?chat\M|\mtik ?tok\M|\mfacebook\M|\mmessenger\M|\mdiscord\M|\m(add|dm|inbox|text|call) me\M)'
      then 'other_app'
  end
$$;

/** The caller's own admitted place in a running session (learners only), or an error. */
create function public.live_admitted_learner(p_session uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare v_id text;
begin
  select x.identity into v_id from public.live_people x
    join public.live_sessions s on s.id = x.session_id
   where x.session_id = p_session and x.learner_id = public.current_learner()
     and x.status = 'admitted' and s.ended_at is null and s.cancelled_at is null
     and public.live_open(public.live_org(s));
  if v_id is null then
    raise exception 'live sessions: you aren''t in this session' using errcode = '42501';
  end if;
  return v_id;
end
$$;

/** A learner raises or lowers their hand (FR-12); at most once every 3 seconds. */
create function public.live_hand(p_session uuid, p_up boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_id text := public.live_admitted_learner(p_session);
begin
  update public.live_people x
     set hand_up_at = case when p_up then coalesce(x.hand_up_at, now()) end,
         hand_changed_at = now()
   where x.session_id = p_session and x.identity = v_id
     and (x.hand_changed_at is null or x.hand_changed_at < now() - interval '3 seconds');
  if not found then raise exception 'live sessions: wait a moment'; end if;
end
$$;

/**
 * A learner asks a question (FR-12): 1 to 280 characters, one every 20 seconds, 10 a session.
 * A held question looks sent to the learner, and goes to the back office instead of the coach.
 */
create function public.live_ask(p_session uuid, p_body text) returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id text := public.live_admitted_learner(p_session);
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_flag text := public.live_flag_reason(v_body);
  v_q bigint;
begin
  if char_length(v_body) not between 1 and 280 then
    raise exception 'live sessions: a question is 1 to 280 characters';
  end if;
  if exists (select 1 from public.live_questions q where q.session_id = p_session
              and q.asker = v_id and q.created_at > now() - interval '20 seconds') then
    raise exception 'live sessions: wait a moment';
  end if;
  if (select count(*) from public.live_questions q
       where q.session_id = p_session and q.asker = v_id) >= 10 then
    raise exception 'live sessions: that''s the most questions for one session';
  end if;
  insert into public.live_questions (session_id, asker, body, flag)
    values (p_session, v_id, v_body, v_flag) returning id into v_q;
  if v_flag is not null then
    insert into public.live_log (session_id, actor, action, detail)
      values (p_session, v_id, 'flagged', jsonb_build_object('question', v_q, 'why', v_flag));
  end if;
  return v_q;
end
$$;

/**
 * The questions the caller may see: the host and co-hosts see every question not held back or
 * hidden, with the asker's nickname; a learner sees their own and the ones shown to the group,
 * never who asked another.
 */
create function public.live_questions_for(p_session uuid) returns table (id bigint, asker text,
  name text, body text, mine boolean, shown boolean, answered boolean, created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare v_me text;
begin
  if public.live_runs(p_session) then
    return query select q.id, q.asker, l.nickname, q.body, false, q.shown_at is not null,
        q.answered_at is not null, q.created_at
      from public.live_questions q
      join public.live_people x on x.session_id = q.session_id and x.identity = q.asker
      join public.learners l on l.id = x.learner_id
     where q.session_id = p_session and q.flag is null and q.hidden_at is null
     order by q.created_at;
    return;
  end if;
  v_me := public.live_admitted_learner(p_session);
  return query select q.id, null::text, null::text, q.body, q.asker = v_me,
      q.shown_at is not null and q.flag is null and q.hidden_at is null,
      q.answered_at is not null, q.created_at
    from public.live_questions q
   where q.session_id = p_session
     and (q.asker = v_me or (q.shown_at is not null and q.flag is null and q.hidden_at is null))
   order by q.created_at;
end
$$;

/** The host or a co-host shows a question to the group, marks it answered, or hides it. */
create function public.live_question_set(p_session uuid, p_question bigint, p_action text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_me text;
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  select y.identity into v_me from public.live_people y
   where y.session_id = p_session and y.user_id = public.current_adult();
  update public.live_questions q set
      shown_at = case p_action when 'show' then coalesce(q.shown_at, now())
                               when 'unshow' then null else q.shown_at end,
      answered_at = case when p_action = 'answered' then coalesce(q.answered_at, now())
                         else q.answered_at end,
      hidden_at = case when p_action = 'hide' then now() else q.hidden_at end
   where q.session_id = p_session and q.id = p_question and q.flag is null
     and p_action in ('show', 'unshow', 'answered', 'hide');
  if not found then raise exception 'No such question'; end if;
  if p_action in ('show', 'hide') then
    insert into public.live_log (session_id, actor, action, detail)
      values (p_session, v_me, case p_action when 'show' then 'shown' else 'hidden' end,
              jsonb_build_object('question', p_question));
  end if;
end
$$;

/** Raised hands, first up first (host and co-hosts); lower one, or all with null. */
create function public.live_hands(p_session uuid) returns table (identity text, name text,
  up_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  return query select x.identity, l.nickname, x.hand_up_at
    from public.live_people x join public.learners l on l.id = x.learner_id
   where x.session_id = p_session and x.status = 'admitted' and x.hand_up_at is not null
   order by x.hand_up_at;
end
$$;

create function public.live_hand_down(p_session uuid, p_identity text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.live_runs(p_session) then raise exception 'Not your session' using errcode = '42501'; end if;
  update public.live_people x set hand_up_at = null
   where x.session_id = p_session and (p_identity is null or x.identity = p_identity);
end
$$;

/** My own hand (the learner's page shows it after a reload). */
create function public.live_my_hand(p_session uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select x.hand_up_at is not null from public.live_people x
    where x.session_id = p_session and x.learner_id = public.current_learner()), false)
$$;

revoke all on function public.live_flag_reason(text), public.live_admitted_learner(uuid),
  public.live_hand(uuid, boolean), public.live_ask(uuid, text), public.live_questions_for(uuid),
  public.live_question_set(uuid, bigint, text), public.live_hands(uuid),
  public.live_hand_down(uuid, text), public.live_my_hand(uuid)
  from public, anon, authenticated;
grant execute on function public.live_hand(uuid, boolean), public.live_ask(uuid, text),
  public.live_questions_for(uuid), public.live_question_set(uuid, bigint, text),
  public.live_hands(uuid), public.live_hand_down(uuid, text), public.live_my_hand(uuid)
  to authenticated;

-- LS-3b: the module follows the site's live_sessions feature switch too.
update public.modules set feature = 'live_sessions' where id = 'live_sessions';
