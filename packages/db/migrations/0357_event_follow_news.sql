-- Event builder EV-FO, second part, first step (EV-FO-b1; docs/specs/event-builder.md EV-71).
--
-- Announcements: the organiser's short text announcements on the Follow page ("Lunch until 13:00",
--   "Table 2 starts 10 minutes late"). Plain text, at most 280 characters, no links (the stream
--   link has its own place, marked as leaving our site) and nothing that looks like a card number.
--   Only those who confirm the event's results (its organiser; competition managers for official
--   events) post and remove them, while the event_follow module is on. Everyone who can see the
--   event reads the latest ten through event_follow(), so visibility is kept.
-- Follower counts: opening the Follow page adds one to event_follow_views, sent signed out like
--   the other view counters (CPT-6): the day and a number, no account, cookie or IP address. The
--   organiser's statistics gain views.follow (competition_statistics wraps the CPT-6 one).

create table public.event_announcements (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 280),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null
);
create index event_announcements_by_event on public.event_announcements (competition_id, created_at desc);
alter table public.event_announcements enable row level security;
revoke all on public.event_announcements from public, anon, authenticated;

create table public.event_follow_views (
  competition_id uuid not null references public.competitions (id) on delete cascade,
  day date not null default current_date,
  views int not null default 0 check (views >= 0),
  primary key (competition_id, day)
);
alter table public.event_follow_views enable row level security;
revoke all on public.event_follow_views from public, anon, authenticated;

/** At most this many announcements per event (the page shows the latest ten). */
create function public.event_announcements_max() returns int
language sql immutable as $$ select 100 $$;

/**
 * Posts an announcement on the event's Follow page (its organiser). Plain text only: links and
 * anything that looks like a card number are refused. Returns its id.
 */
create function public.post_event_announcement(p_comp uuid, p_body text) returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_body text := btrim(regexp_replace(coalesce(p_body, ''), '\s+', ' ', 'g'));
  v_id uuid;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser posts announcements' using errcode = '42501';
  end if;
  if not public.event_module_on(p_comp, 'event_follow') then
    raise exception 'following is switched off for this event' using errcode = '42501';
  end if;
  if char_length(v_body) = 0 or char_length(v_body) > 280 then
    raise exception 'an announcement is 1 to 280 characters' using errcode = '22023';
  end if;
  if v_body ~* '(https?://|www\.|[a-z0-9-]+\.(com|org|net|za|io|co|me|ly|tv|app|link)(/|\s|$))' then
    raise exception 'an announcement has no links; the stream link has its own place'
      using errcode = '22023';
  end if;
  if regexp_replace(v_body, '[ -]', '', 'g') ~ '[0-9]{13,19}' then
    raise exception 'an announcement has no card numbers' using errcode = '22023';
  end if;
  if (select count(*) from public.event_announcements a where a.competition_id = p_comp)
     >= public.event_announcements_max() then
    raise exception 'this event has as many announcements as it may; remove an old one'
      using errcode = '22023';
  end if;
  insert into public.event_announcements (competition_id, body, created_by)
  values (p_comp, v_body, auth.uid())
  returning id into v_id;
  perform public.write_audit('events.announcement_posted', 'competition:' || p_comp, null,
    jsonb_build_object('announcement', v_id), null);
  return v_id;
end
$$;

/** Removes one of the event's announcements (its organiser). */
create function public.delete_event_announcement(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser removes announcements' using errcode = '42501';
  end if;
  delete from public.event_announcements a where a.id = p_id and a.competition_id = p_comp;
  if not found then
    raise exception 'no such announcement' using errcode = '22023';
  end if;
  perform public.write_audit('events.announcement_removed', 'competition:' || p_comp, null,
    jsonb_build_object('announcement', p_id), null);
end
$$;

/**
 * Following an event remotely (0356), now with the organiser's latest ten announcements and
 * whether the caller may post them. Null when the event can't be seen.
 */
create or replace function public.event_follow(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_on boolean;
begin
  if not public.can_see_competition(p_comp) then return null; end if;
  v_on := public.event_module_on(p_comp, 'event_follow');
  return (select jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'on', v_on,
      'stream_url', case when public.event_module_on(c.id, 'event_stream') then c.stream_url end,
      'announcements', case when v_on then coalesce((
          select jsonb_agg(jsonb_build_object('id', a.id, 'body', a.body, 'at', a.created_at)
                           order by a.created_at desc)
            from (select * from public.event_announcements x where x.competition_id = c.id
                   order by x.created_at desc limit 10) a), '[]'::jsonb)
        else '[]'::jsonb end,
      'can_post', v_on and auth.uid() is not null and public.confirms_results(c.id))
    from public.competitions c where c.id = p_comp);
end
$$;

/**
 * One opening of an event's Follow page. Anonymous: only the day. Drafts, unknown events and
 * events that can't be followed aren't counted. Shares the counters' per-minute limit.
 */
create function public.count_event_follow(p_comp uuid) returns boolean
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if p_comp is null then return false; end if;
  if not exists (select 1 from public.competitions c where c.id = p_comp and c.status <> 'draft') then
    return false;
  end if;
  if not public.event_module_on(p_comp, 'event_follow') then return false; end if;
  if not public.counter_room() then return false; end if;
  insert into public.event_follow_views as v (competition_id, views) values (p_comp, 1)
  on conflict (competition_id, day) do update set views = v.views + 1;
  return true;
end
$$;

-- The organiser's statistics (CPT-6) gain views.follow: how often the Follow page was opened.
alter function public.competition_statistics(uuid) rename to competition_statistics_core;
revoke all on function public.competition_statistics_core(uuid) from public, anon, authenticated;

/** A competition's statistics for its organisers (0059), with the Follow page's openings. */
create function public.competition_statistics(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v jsonb := public.competition_statistics_core(p_id);
begin
  return jsonb_set(v, '{views,follow}', to_jsonb(
    (select coalesce(sum(f.views), 0)::bigint from public.event_follow_views f
      where f.competition_id = p_id)));
end
$$;

revoke all on function public.post_event_announcement(uuid, text),
  public.delete_event_announcement(uuid, uuid), public.count_event_follow(uuid),
  public.competition_statistics(uuid), public.event_announcements_max()
  from public, anon, authenticated;
grant execute on function public.post_event_announcement(uuid, text),
  public.delete_event_announcement(uuid, uuid), public.competition_statistics(uuid)
  to authenticated;
grant execute on function public.count_event_follow(uuid) to anon, authenticated;
