-- Event builder EV-ME, second part (EV-ME-b; docs/specs/event-builder.md EV-81; owner 2026-12-22).
--
-- EV-81: reminders to the learner, in the app only. When the learner's team comes on deck (no more
--   teams before it in the live queue than the organiser's on deck count, migration 0392) and
--   again when it is next (one team or none before it), each member of the team gets one notice in
--   their in-app inbox; the app shows the newest as a banner on any page while the learner is
--   signed in (sound and vibration where the phone allows). Never SMS, WhatsApp, email or web
--   push to a child: nothing here is sent anywhere, the learner's own app asks for it.
--   * Notices are made when a run is scored (the queue moves) and when the learner's app asks
--     (my_event_reminders), so a team first in the queue gets its notice without a score.
--   * One notice per learner, event, run and kind: a queue that moves back and forth never sends
--     the same reminder twice. A team that jumps straight to next gets only *You're next*.
--   * The notice holds no words and no names: the inbox reads the event's name and the table and
--     run it was about. Kept 30 days, then deleted.
--   * Module event_my_event (migration 0392): switched off, no notices are made or shown.
-- Threat notes:
--   * Only the signed-in learner (current_learner) reads or marks their own notices; adults get
--     null (their notices come with EV-ME-c). The table has no policies: functions only.
--   * Making notices can never stop a score being saved: the score trigger swallows its own errors.
--   * No location, no times kept beyond when the notice was made (EV-85).

create table public.learner_event_notices (
  id bigint generated always as identity primary key,
  learner_id uuid not null references public.learners (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  kind text not null check (kind in ('on_deck', 'next')),
  arena int not null,
  run int not null,
  at timestamptz not null default now(),
  shown_at timestamptz,
  read_at timestamptz,
  unique (learner_id, competition_id, run, kind)
);
create index learner_event_notices_learner on public.learner_event_notices (learner_id, at desc);
alter table public.learner_event_notices enable row level security;
revoke all on public.learner_event_notices from public, anon, authenticated;

/**
 * Makes the reminders a team is due now (EV-81): *On deck* when two or more teams but no more
 * than the on deck count are before its next run, *You're next* when one or none is. For each
 * member of the team, once per run and kind. Nothing while the event is off or My event is off.
 */
create function public.event_remind_team(p_comp uuid, p_team uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_next jsonb;
  v_before int;
  v_deck int;
  v_kind text;
begin
  if not public.event_is_on(p_comp) or not public.event_module_on(p_comp, 'event_my_event') then
    return;
  end if;
  v_next := public.event_team_next(p_comp, p_team);
  if v_next is null then
    return;
  end if;
  v_before := (v_next ->> 'before')::int;
  select c.on_deck_teams into v_deck from public.competitions c where c.id = p_comp;
  v_kind := case when v_before <= 1 then 'next'
                 when v_before <= greatest(1, v_deck) then 'on_deck' end;
  if v_kind is null then
    return;
  end if;
  insert into public.learner_event_notices (learner_id, competition_id, kind, arena, run)
  select m.learner_id, p_comp, v_kind, (v_next ->> 'arena')::int, (v_next ->> 'run')::int
    from public.competition_team_members m
   where m.team_id = p_team and m.competition_id = p_comp
  on conflict do nothing;
end
$$;

/** A scored run moves the queue: every team of the event with runs left gets what it is due. */
create function public.event_remind_after_score() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_team uuid;
begin
  begin
    for v_team in
      select distinct s.team_id from public.competition_schedule s
       where s.competition_id = new.competition_id and s.kind = 'run' and s.team_id is not null
    loop
      perform public.event_remind_team(new.competition_id, v_team);
    end loop;
  exception when others then
    -- A reminder is never worth losing a score for.
    null;
  end;
  return new;
end
$$;

create trigger competition_scores_event_reminders
  after insert on public.competition_scores
  for each row execute function public.event_remind_after_score();

/**
 * The learner's app asks while they are signed in (every 30 seconds while a page is shown):
 * whether any of their events is on, and the reminders not yet shown as a banner, newest first,
 * from the last 15 minutes only (an older one stays in the inbox). Marks those as shown.
 * Null for adults.
 */
create function public.my_event_reminders() returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_me uuid := public.current_learner();
  v_on boolean := false;
  v_row record;
  v_new jsonb;
begin
  if v_me is null then
    return null;
  end if;
  for v_row in
    select m.competition_id, m.team_id from public.competition_team_members m
     where m.learner_id = v_me
  loop
    if public.event_is_on(v_row.competition_id)
       and public.can_see_competition(v_row.competition_id)
       and public.event_module_on(v_row.competition_id, 'event_my_event') then
      v_on := true;
      perform public.event_remind_team(v_row.competition_id, v_row.team_id);
    end if;
  end loop;
  delete from public.learner_event_notices n
   where n.learner_id = v_me and n.at < now() - interval '30 days';
  with fresh as (
    update public.learner_event_notices n set shown_at = now()
     where n.learner_id = v_me and n.shown_at is null
       and n.at > now() - interval '15 minutes'
       and public.event_module_on(n.competition_id, 'event_my_event')
    returning n.id, n.competition_id, n.kind, n.arena, n.run, n.at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', f.id, 'event', f.competition_id, 'name', c.name, 'kind', f.kind,
           'arena', f.arena, 'run', f.run, 'at', f.at)
           order by f.at desc, f.id desc), '[]'::jsonb)
    into v_new
    from fresh f join public.competitions c on c.id = f.competition_id;
  -- Anything older than 15 minutes that was never shown stays unshown: the inbox has it.
  return jsonb_build_object('on', v_on, 'new', v_new);
end
$$;

/** The learner's event notices, newest first (the last 30 days, at most 50). Null for adults. */
create function public.my_event_notices() returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when public.current_learner() is null then null else coalesce((
    select jsonb_agg(x.r order by (x.r ->> 'at') desc, (x.r ->> 'id')::bigint desc)
      from (
        select jsonb_build_object('id', n.id, 'event', n.competition_id, 'name', c.name,
                 'kind', n.kind, 'arena', n.arena, 'run', n.run, 'at', n.at,
                 'read', n.read_at is not null) as r
          from public.learner_event_notices n
          join public.competitions c on c.id = n.competition_id
         where n.learner_id = public.current_learner()
           and n.at > now() - interval '30 days'
           and public.event_module_on(n.competition_id, 'event_my_event')
         order by n.at desc, n.id desc
         limit 50) x), '[]'::jsonb) end
$$;

/** Marks all the learner's event notices read (the inbox was opened). */
create function public.read_my_event_notices() returns void
language sql volatile security definer
set search_path = ''
as $$
  update public.learner_event_notices n set read_at = now()
   where n.learner_id = public.current_learner() and n.read_at is null
$$;

revoke all on function public.event_remind_team(uuid, uuid), public.event_remind_after_score(),
  public.my_event_reminders(), public.my_event_notices(), public.read_my_event_notices()
  from public, anon, authenticated;
grant execute on function public.my_event_reminders(), public.my_event_notices(),
  public.read_my_event_notices()
  to authenticated;
