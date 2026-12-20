-- Children's names at events, EN-b (docs/specs/event-names.md EN-4 to EN-6, EN-8, EN-9; lawyer
-- review §3.7), on top of 0319's requests.
--
-- Parents opt in per child, per event (EN-4): once a request is approved, each parent or guardian
--   of a child entered in the event gets an inbox message and answers Yes or No on the Children
--   page. No answer means no. A parent can withdraw at any time; the name goes back to the
--   nickname at once. Answers are audited; the organiser sees who said Yes, never why not.
-- The children of an event: learners with an entry, or on a team, in it.
-- Where names show (EN-8): only through the certificate service, which asks
--   event_display_names for the encrypted names of children whose parent said Yes, for one place
--   the approval lists, while event_names_live holds; it decrypts them in memory and cuts them to
--   the approved level (EN-5). Results pages call it for adults who may see the leaderboard
--   (may_see_event_names). Nothing here or there stores a plain name.
-- Time-limited (EN-6): names stop at names_until (event_names_live); the certificate service's
--   daily job marks the request expired and logs it (expire_event_names). Certificates a family
--   already has are not affected.

alter type public.parent_message_kind add value if not exists 'event_names';

alter table public.event_name_requests drop constraint event_name_requests_status_check;
alter table public.event_name_requests add constraint event_name_requests_status_check
  check (status in ('asked', 'approved', 'refused', 'withdrawn', 'expired'));

create table public.event_name_answers (
  request_id uuid not null references public.event_name_requests (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  yes boolean not null,
  answered_at timestamptz not null default now(),
  primary key (request_id, learner_id)
);
alter table public.event_name_answers enable row level security;
revoke all on public.event_name_answers from public, anon, authenticated;

/** The children taking part in an event: an entry of their own, or a place on a team. Internal. */
create function public.event_name_learners(p_comp uuid) returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select e.learner_id from public.competition_entries e
   where e.competition_id = p_comp and e.learner_id is not null
  union
  select m.learner_id from public.competition_team_members m where m.competition_id = p_comp
$$;
revoke all on function public.event_name_learners(uuid) from public, anon, authenticated;

/** On approval, every parent of a child in the event gets an inbox message (EN-4). */
create function public.event_names_tell_parents() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.parent_messages (user_id, kind, learner_id, body, language)
  select g.user_id, 'event_names'::text::public.parent_message_kind, g.learner_id,
         left(coalesce(nullif(btrim(c.name), ''), 'An event'), 300), 'en'
    from public.competitions c
    join public.learner_guardians g
      on g.learner_id in (select public.event_name_learners(new.competition_id))
   where c.id = new.competition_id;
  return null;
end
$$;
revoke all on function public.event_names_tell_parents() from public, anon, authenticated;
create trigger event_names_tell_parents
  after update of status on public.event_name_requests
  for each row when (new.status = 'approved' and old.status is distinct from 'approved')
  execute function public.event_names_tell_parents();

/**
 * For a parent's Children page: each approved, unexpired request for an event one of their
 * children takes part in, with the child's answer (null: not answered, which means no). Empty
 * while the legal switch is off.
 */
create function public.my_children_event_names() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'request', r.id, 'learner', g.learner_id, 'event', c.name,
           'organiser', coalesce(o.name, 'Robots For All'), 'places', r.places,
           'name_level', r.name_level, 'names_until', r.names_until,
           'other_bodies', r.other_bodies, 'yes', a.yes)
           order by r.names_until, c.name), '[]'::jsonb)
    from public.learner_guardians g
    join public.event_name_requests r on r.status = 'approved' and r.names_until > now()
    join public.competitions c on c.id = r.competition_id
    left join public.organisations o on o.id = c.organisation_id
    left join public.event_name_answers a on a.request_id = r.id and a.learner_id = g.learner_id
   where g.user_id = public.current_adult()
     and public.legal_switch_on('child_names_at_events')
     and g.learner_id in (select public.event_name_learners(r.competition_id))
$$;
revoke all on function public.my_children_event_names() from public, anon;
grant execute on function public.my_children_event_names() to authenticated;

/**
 * A parent or guardian says Yes or No for their child at one event (EN-4). Yes only while the
 * switch is on and the request is approved and unexpired; No (withdrawing) always works.
 */
create function public.answer_event_names(p_request uuid, p_learner uuid, p_yes boolean)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_user uuid := public.require_adult();
  v_req public.event_name_requests;
begin
  if not public.is_guardian(p_learner) then
    raise exception 'only the child''s parent or guardian can answer' using errcode = '42501';
  end if;
  select * into v_req from public.event_name_requests where id = p_request;
  if v_req.id is null
     or p_learner not in (select public.event_name_learners(v_req.competition_id)) then
    raise exception 'your child is not taking part in this event' using errcode = '22023';
  end if;
  if coalesce(p_yes, false) and not (public.legal_switch_on('child_names_at_events')
       and v_req.status = 'approved' and v_req.names_until > now()) then
    raise exception 'this event is not showing names now' using errcode = '22023';
  end if;
  insert into public.event_name_answers (request_id, learner_id, user_id, yes)
  values (p_request, p_learner, v_user, coalesce(p_yes, false))
  on conflict (request_id, learner_id)
    do update set yes = excluded.yes, user_id = excluded.user_id, answered_at = now();
  perform public.write_audit(
    case when coalesce(p_yes, false) then 'events.names_yes' else 'events.names_no' end,
    'competitions:' || v_req.competition_id, null,
    jsonb_build_object('request', p_request, 'learner', p_learner), null);
end
$$;
revoke all on function public.answer_event_names(uuid, uuid, boolean) from public, anon;
grant execute on function public.answer_event_names(uuid, uuid, boolean) to authenticated;

/**
 * For the event's organiser (as 0319), now with how many children take part and who has a
 * parent's Yes, by nickname (EN-9); never who said no or why.
 */
create or replace function public.event_names_request(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v_req public.event_name_requests;
begin
  if public.current_adult() is null or not public.confirms_results(p_comp) then return null; end if;
  select * into v_req from public.event_name_requests
   where competition_id = p_comp order by asked_at desc, id limit 1;
  return jsonb_build_object(
    'id', p_comp,
    'name', (select c.name from public.competitions c where c.id = p_comp),
    'switch_on', public.legal_switch_on('child_names_at_events'),
    'live', public.event_names_live(p_comp),
    'request', case when v_req.id is null then null
                    else public.event_name_request_json(v_req) end,
    'children', (select count(*)::int from public.event_name_learners(p_comp)),
    'consented', case when v_req.status = 'approved' then
      (select coalesce(jsonb_agg(l.nickname order by lower(l.nickname)), '[]'::jsonb)
         from public.event_name_answers a
         join public.learners l on l.id = a.learner_id
        where a.request_id = v_req.id and a.yes
          and a.learner_id in (select public.event_name_learners(p_comp)))
      else '[]'::jsonb end);
end
$$;

/** May the signed-in person see this event's results (the leaderboard)? For the certificate service. */
create function public.may_see_event_names(p_comp uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.current_adult() is not null and public.can_see_leaderboard(p_comp)
$$;
revoke all on function public.may_see_event_names(uuid) from public, anon;
grant execute on function public.may_see_event_names(uuid) to authenticated;

/**
 * The encrypted names to show at one place of an event (EN-8): only children whose parent said
 * Yes, only while the event shows names and the approval lists the place. With each child's
 * nickname (to match the results; only nicknames used once in the event) and the approved name
 * level. Service only: the certificate
 * service decrypts in memory.
 */
create function public.event_display_names(p_comp uuid, p_place text)
returns table (learner_id uuid, nickname text, certificate_name bytea, key_version int,
  name_level text)
language sql stable security definer
set search_path = ''
as $$
  select l.id, l.nickname, l.certificate_name, l.certificate_name_key_version, r.name_level
    from public.event_name_requests r
    join public.event_name_answers a on a.request_id = r.id and a.yes
    join public.learners l on l.id = a.learner_id
   where r.competition_id = p_comp and r.status = 'approved'
     and p_place = any (r.places)
     and public.event_names_live(p_comp)
     and l.certificate_name is not null
     and public.has_consent(l.id, 'name')
     and l.id in (select public.event_name_learners(p_comp))
     -- A nickname two children share stays a nickname: the results can't tell them apart.
     and (select count(*) from public.learners o
           where o.id in (select public.event_name_learners(p_comp))
             and lower(o.nickname) = lower(l.nickname)) = 1
$$;
revoke all on function public.event_display_names(uuid, text) from public, anon, authenticated;
grant execute on function public.event_display_names(uuid, text) to service_role;

/** The daily job: approvals whose days have run out are marked expired and logged (EN-6, EN-9). */
create function public.expire_event_names() returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_row record; v_n integer := 0;
begin
  for v_row in
    update public.event_name_requests set status = 'expired'
     where status = 'approved' and names_until <= now()
     returning id, competition_id
  loop
    perform public.write_audit('events.names_expired', 'competitions:' || v_row.competition_id,
      null, jsonb_build_object('request', v_row.id), null);
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;
revoke all on function public.expire_event_names() from public, anon, authenticated;
grant execute on function public.expire_event_names() to service_role;
