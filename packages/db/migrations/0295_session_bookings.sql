-- Event builder EV-58 (EV-k2b): booking sessions with seats, and Now and next on the big screen.
--
-- A session has seats when it, or its room, has a capacity. Ticket holders book a seat in it, one
-- seat per ticket: an adult holding three tickets can book three seats. A cancelled booking, a
-- refunded or handed-on ticket and a deleted session all free their seats. A ticket holds one
-- session at a time (no two booked sessions overlap). The organiser can't cut a session's seats
-- below what is booked. Only counts are shown to anyone else; who booked stays with the holder.

create table public.event_session_bookings (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.event_sessions (id) on delete cascade,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  pass_id uuid not null references public.event_passes (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (session_id, pass_id)
);
create index event_session_bookings_pass on public.event_session_bookings (pass_id);
create index event_session_bookings_competition on public.event_session_bookings (competition_id);
alter table public.event_session_bookings enable row level security;
revoke all on public.event_session_bookings from public, anon, authenticated;

/** A session's seats: its own capacity, or its room's; null when it takes no bookings. */
create function public.session_seats(p_session uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce(s.capacity, r.capacity)
    from public.event_sessions s left join public.event_rooms r on r.id = s.room_id
   where s.id = p_session
$$;

create function public.session_booked(p_session uuid) returns integer
language sql stable security definer
set search_path = ''
as $$
  select count(*)::int from public.event_session_bookings b where b.session_id = p_session
$$;

/** The organiser can't cut a session's seats below the seats already booked. */
create function public.session_seats_check() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_seats int;
  v_booked int;
begin
  if tg_table_name = 'event_sessions' then
    v_seats := public.session_seats(new.id);
    v_booked := public.session_booked(new.id);
    if v_booked > 0 and (v_seats is null or v_seats < v_booked) then
      raise exception '% seats are booked in this session already', v_booked
        using errcode = '22023';
    end if;
  else
    if exists (select 1 from public.event_sessions s
                where s.room_id = new.id and s.capacity is null
                  and public.session_booked(s.id) > coalesce(new.capacity, 0)) then
      raise exception 'more seats are booked in this room''s sessions than that'
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;
create trigger event_sessions_seats after update of capacity, room_id on public.event_sessions
  for each row execute function public.session_seats_check();
create trigger event_rooms_seats after update of capacity on public.event_rooms
  for each row execute function public.session_seats_check();

-- Deleting a room sets its sessions' room to null; a session that took its seats from the room
-- then has none, so its bookings go with them (the organiser sees the count before deleting).
create function public.session_room_gone() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.event_session_bookings b
   using public.event_sessions s
   where b.session_id = s.id and s.room_id = old.id and s.capacity is null;
  return old;
end
$$;
create trigger event_rooms_gone before delete on public.event_rooms
  for each row execute function public.session_room_gone();

/** A cancelled pass (refund, hand-on, cancelled order) frees its booked seats. */
create function public.pass_bookings_free() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.cancelled_at is not null and old.cancelled_at is null then
    delete from public.event_session_bookings b where b.pass_id = new.id;
  end if;
  return new;
end
$$;
create trigger event_passes_bookings after update of cancelled_at on public.event_passes
  for each row execute function public.pass_bookings_free();

/** The caller's own ticket pass for this event, or an error. */
create function public.my_ticket_pass(p_pass uuid, p_comp uuid) returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not exists (select 1 from public.event_passes e
                  join public.tickets k on k.pass_id = e.id and k.cancelled_at is null
                 where e.id = p_pass and e.kind = 'ticket' and e.user_id = v_user
                   and e.competition_id = p_comp and e.cancelled_at is null) then
    raise exception 'book with a ticket of your own for this event' using errcode = '42501';
  end if;
end
$$;

/** Books a seat in a session with one of the caller's tickets. */
create function public.book_event_session(p_session uuid, p_pass uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  s public.event_sessions;
  v_seats int;
begin
  -- The row lock makes two people booking the last seat take turns.
  select * into s from public.event_sessions where id = p_session for update;
  if s.id is null then raise exception 'no such session' using errcode = '22023'; end if;
  perform public.my_ticket_pass(p_pass, s.competition_id);
  if not public.event_module_on(s.competition_id, 'event_programme') then
    raise exception 'event programme is switched off for this event' using errcode = '42501';
  end if;
  if s.ends_at <= now() then
    raise exception 'this session is over' using errcode = '22023';
  end if;
  v_seats := public.session_seats(s.id);
  if v_seats is null then
    raise exception 'this session takes no bookings: come along' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_session_bookings b
              where b.session_id = s.id and b.pass_id = p_pass) then
    return;
  end if;
  if public.session_booked(s.id) >= v_seats then
    raise exception 'this session is full' using errcode = '22023';
  end if;
  if exists (select 1 from public.event_session_bookings b
               join public.event_sessions o on o.id = b.session_id
              where b.pass_id = p_pass and o.starts_at < s.ends_at and s.starts_at < o.ends_at) then
    raise exception 'this ticket has another session booked then' using errcode = '22023';
  end if;
  insert into public.event_session_bookings (session_id, competition_id, pass_id)
  values (s.id, s.competition_id, p_pass);
end
$$;

/** Gives up the seat a ticket booked in a session. */
create function public.cancel_session_booking(p_session uuid, p_pass uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  select competition_id into v_comp from public.event_sessions where id = p_session;
  if v_comp is null then raise exception 'no such session' using errcode = '22023'; end if;
  perform public.my_ticket_pass(p_pass, v_comp);
  delete from public.event_session_bookings b where b.session_id = p_session and b.pass_id = p_pass;
end
$$;

/** The caller's tickets for this event and the sessions each has booked. */
create function public.my_session_bookings(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v_user uuid := public.current_adult();
begin
  if v_user is null then
    return jsonb_build_object('passes', '[]'::jsonb, 'bookings', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'passes', (select coalesce(jsonb_agg(jsonb_build_object('pass', e.id, 'ticket', y.name)
                 order by e.created_at, e.id), '[]')
                 from public.event_passes e
                 join public.tickets k on k.pass_id = e.id and k.cancelled_at is null
                 join public.ticket_orders o on o.id = k.order_id
                 join public.ticket_types y on y.id = o.ticket_type_id
                where e.competition_id = p_comp and e.kind = 'ticket' and e.user_id = v_user
                  and e.cancelled_at is null),
    'bookings', (select coalesce(jsonb_agg(jsonb_build_object('session', b.session_id,
                   'pass', b.pass_id)), '[]')
                   from public.event_session_bookings b
                   join public.event_passes e on e.id = b.pass_id
                  where b.competition_id = p_comp and e.user_id = v_user));
end
$$;

/** As 0294, plus each session's booked seats (a count only). */
create or replace function public.event_programme(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_prog boolean;
  v_stream boolean;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  v_prog := public.event_module_on(p_comp, 'event_programme');
  v_stream := public.event_module_on(p_comp, 'event_stream');
  return jsonb_build_object(
    'id', p_comp,
    'name', (select c.name from public.competitions c where c.id = p_comp),
    'can_edit', public.confirms_results(p_comp),
    'programme_on', v_prog,
    'stream_on', v_stream,
    'stream_url', case when v_stream then
                    (select c.stream_url from public.competitions c where c.id = p_comp) end,
    'rooms', case when v_prog then (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', r.id, 'name', r.name, 'capacity', r.capacity) order by r.name), '[]')
                    from public.event_rooms r where r.competition_id = p_comp)
                  else '[]'::jsonb end,
    'sessions', case when v_prog then (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', s.id, 'title', s.title, 'about', s.about, 'starts_at', s.starts_at,
                    'ends_at', s.ends_at, 'room_id', s.room_id, 'room', r.name,
                    'own_capacity', s.capacity,
                    'capacity', coalesce(s.capacity, r.capacity), 'speakers', s.speakers,
                    'booked', (select count(*) from public.event_session_bookings b
                                where b.session_id = s.id))
                    order by s.starts_at, s.title), '[]')
                    from public.event_sessions s
                    left join public.event_rooms r on r.id = s.room_id
                   where s.competition_id = p_comp)
                  else '[]'::jsonb end);
end
$$;

/**
 * Now and next for the big screen: the sessions still to finish today (the venue's day), in time
 * order, at most twelve. Null when the event can't be seen or has no programme.
 */
create function public.event_now_next(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_see_competition(p_id) or not public.event_module_on(p_id, 'event_programme') then
    return null;
  end if;
  return (select coalesce(jsonb_agg(x.j order by x.starts_at, x.title), '[]')
            from (select s.starts_at, s.title, jsonb_build_object('id', s.id, 'title', s.title,
                    'room', r.name, 'starts_at', s.starts_at, 'ends_at', s.ends_at) as j
                    from public.event_sessions s
                    left join public.event_rooms r on r.id = s.room_id
                   where s.competition_id = p_id and s.ends_at > now()
                     and public.venue_day(s.starts_at) = public.venue_day(now())
                   order by s.starts_at, s.title
                   limit 12) x);
end
$$;

revoke all on function public.session_seats(uuid), public.session_booked(uuid),
  public.session_seats_check(), public.session_room_gone(), public.pass_bookings_free(),
  public.my_ticket_pass(uuid, uuid), public.book_event_session(uuid, uuid),
  public.cancel_session_booking(uuid, uuid), public.my_session_bookings(uuid),
  public.event_now_next(uuid)
  from public, anon, authenticated;
grant execute on function public.event_now_next(uuid) to anon, authenticated;
grant execute on function public.book_event_session(uuid, uuid),
  public.cancel_session_booking(uuid, uuid), public.my_session_bookings(uuid) to authenticated;
