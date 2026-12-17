-- Remote build challenges, the gallery (submissions SUB-4d4; competitions spec §9): teams' builds
-- shown to the public only after a person reviews each entry.
--   * Behind the new `remote_build_gallery` legal switch, off until the lawyer signs off (children's
--     work shown publicly), and the organiser's own choice per challenge (`gallery_on`), which
--     needs public visibility: a gallery is never narrower or wider than the challenge itself.
--   * Every member of the team needs a parent's own consent to the gallery (a new consent
--     control, off by default; an adult's own learner profile gives its own). Withdrawing it
--     takes the entry down at once: the public read checks it every time.
--   * A person (the organiser, or for official challenges a competition manager) reviews each
--     team's latest hand-in after it closes and picks up to four photos that passed the face check
--     or were blurred, and whether the notes show, ticking that nothing in them names or shows a
--     person, a school or anything unsafe. Declined entries never show. Anyone of them, or a
--     moderator, can take an entry down again. Every decision is in the audit log.
--   * Nothing names the team or its members: entries show photos and, if chosen, the notes.

insert into public.legal_switches (key, about, review_ref) values
  ('remote_build_gallery',
   'Remote build challenges: a public gallery of teams'' builds (photos after the face check, notes if chosen), each entry reviewed by a person, with every member''s parent''s consent (submissions SUB-4d4).',
   'Remote build gallery (lawyer review §3.2; submissions SUB-4d4)');

alter type public.consent_control add value if not exists 'build_gallery';

alter table public.competitions add column gallery_on boolean not null default false;

create table public.competition_gallery (
  submission_id text primary key references public.submissions (id) on delete cascade,
  version int not null,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  team_id uuid not null references public.competition_teams (id) on delete cascade,
  shown boolean not null,
  photo_items uuid[] not null default '{}' check (cardinality(photo_items) <= 4),
  show_notes boolean not null default false,
  reviewed_by uuid not null,
  reviewed_at timestamptz not null default now(),
  removed_at timestamptz,
  constraint competition_gallery_shown_photos check (not shown or cardinality(photo_items) >= 1)
);
create index competition_gallery_competition on public.competition_gallery (competition_id);
alter table public.competition_gallery enable row level security;
revoke all on public.competition_gallery from public, anon, authenticated;

/** Whether this learner may be in public galleries: a parent's consent, or their own as an adult. */
create function public.has_build_gallery_consent(p_learner uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return exists (select 1 from public.consents c
    where c.learner_id = p_learner and c.control::text = 'build_gallery' and c.withdrawn_at is null);
end
$$;

/** A parent or guardian (or an adult for their own learner profile) turns the gallery on or off. */
create function public.set_build_gallery_consent(p_learner uuid, p_on boolean, p_notice text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not (public.is_guardian(p_learner)
          or exists (select 1 from public.learners l
                      where l.id = p_learner and l.self_user_id = v_user)) then
    raise exception 'only the child''s parent or guardian can change that' using errcode = '42501';
  end if;
  if p_on then
    if coalesce(p_notice, '') !~ '^[0-9]+(\.[0-9]+)*$' then
      raise exception 'notice version?' using errcode = '22023';
    end if;
    if not public.has_build_gallery_consent(p_learner) then
      insert into public.consents (learner_id, user_id, control, notice_version)
      values (p_learner, v_user, 'build_gallery'::text::public.consent_control, p_notice);
    end if;
  else
    update public.consents set withdrawn_at = now()
     where learner_id = p_learner and control::text = 'build_gallery' and withdrawn_at is null;
  end if;
end
$$;

/** Whether each of the parent's children may be in galleries (Your children). */
create function public.my_children_build_gallery()
returns table (learner_id uuid, gallery_on boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  return query
    select g.learner_id, public.has_build_gallery_consent(g.learner_id)
      from public.learner_guardians g where g.user_id = public.current_adult();
end
$$;

/** Who reviews a challenge's gallery: its organisers, or competition managers for official ones. */
create function public.reviews_gallery(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.organises_competition(p_id)
      or exists (select 1 from public.competitions c
                  where c.id = p_id and c.official and public.has_role('competition_manager'))
$$;

/** Every member of the team consents to the gallery. */
create function public.team_gallery_consent(p_team uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(bool_and(public.has_build_gallery_consent(m.learner_id)), false)
    from public.competition_team_members m where m.team_id = p_team
$$;

/** The organiser turns the gallery on or off for a remote build challenge with public visibility. */
create function public.set_competition_gallery(p_id uuid, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  select * into c from public.competitions where id = p_id;
  if not found or not public.reviews_gallery(p_id) then
    raise exception 'only the organisers can change the gallery' using errcode = '42501';
  end if;
  if c.format::text <> 'build_remote' then
    raise exception 'only remote build challenges have a gallery' using errcode = '22023';
  end if;
  if p_on and c.visibility <> 'public' then
    raise exception 'a gallery needs a challenge everyone can see' using errcode = '22023';
  end if;
  update public.competitions set gallery_on = coalesce(p_on, false) where id = p_id;
  perform public.write_audit('competition.gallery_switch', p_id::text,
    jsonb_build_object('gallery_on', c.gallery_on), jsonb_build_object('gallery_on', p_on), null);
end
$$;

/** For the organisers: whether the gallery is on, and whether it can show at all right now. */
create function public.competition_gallery_state(p_id uuid)
returns table (gallery_on boolean, public_challenge boolean, legal_on boolean, closed boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.reviews_gallery(p_id) then
    raise exception 'only the organisers review the gallery' using errcode = '42501';
  end if;
  return query
    select c.gallery_on, c.visibility = 'public', public.legal_switch_on('remote_build_gallery'),
      now() > c.closes_at
      from public.competitions c where c.id = p_id;
end
$$;

/** The latest hand-in of every team that handed in, for the gallery review (organisers only). */
create function public.competition_gallery_queue(p_id uuid)
returns table (team_id uuid, team text, submission_id text, version int, consent boolean,
  photos jsonb, notes text[], reviewed boolean, shown boolean, photo_items uuid[],
  show_notes boolean, removed boolean)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.reviews_gallery(p_id) then
    raise exception 'only the organisers review the gallery' using errcode = '42501';
  end if;
  return query
    select t.id, t.name, s.id, s.version, public.team_gallery_consent(t.id),
      coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'key', i.object_key)
                  order by i.position)
                  from public.submission_items i
                 where i.submission_id = s.id and i.type = 'photo' and i.hidden_at is null
                   and not i.is_test and i.object_key is not null
                   and i.face_check in ('passed', 'blurred')), '[]'::jsonb),
      array(select i.body from public.submission_items i
             where i.submission_id = s.id and i.type = 'notes' and i.hidden_at is null
             order by i.position),
      g.submission_id is not null and g.version = s.version,
      coalesce(g.shown and g.version = s.version, false),
      coalesce(g.photo_items, '{}'), coalesce(g.show_notes, false), g.removed_at is not null
      from public.competition_teams t
      join public.submissions s on s.context::text = 'competition' and s.context_ref = t.id::text
       and s.version = (select max(x.version) from public.submissions x
                         where x.context::text = 'competition' and x.context_ref = t.id::text)
      left join public.competition_gallery g on g.submission_id = s.id
     where t.competition_id = p_id
     order by t.name;
end
$$;

/**
 * A person reviews a team's latest hand-in for the gallery, after hand-ins close: show it with up
 * to four of its checked photos (and the notes if chosen), having checked them, or decline it.
 */
create function public.review_gallery_entry(p_id uuid, p_team uuid, p_show boolean,
  p_photos uuid[], p_notes boolean, p_checked boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  s public.submissions;
  v_photos uuid[] := coalesce(p_photos, '{}');
begin
  if not public.reviews_gallery(p_id) then
    raise exception 'only the organisers review the gallery' using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id;
  if c.format::text <> 'build_remote' then
    raise exception 'only remote build challenges have a gallery' using errcode = '22023';
  end if;
  if now() <= c.closes_at then
    raise exception 'review the gallery after hand-ins close' using errcode = '22023';
  end if;
  select x.* into s from public.submissions x
    join public.competition_teams t on t.id::text = x.context_ref and t.competition_id = p_id
   where x.context::text = 'competition' and x.context_ref = p_team::text
   order by x.version desc limit 1;
  if s.id is null then
    raise exception 'this team hasn''t handed in' using errcode = '22023';
  end if;
  if p_show then
    if not coalesce(p_checked, false) then
      raise exception 'check the photos and notes first' using errcode = '22023';
    end if;
    if cardinality(v_photos) not between 1 and 4 then
      raise exception 'choose one to four photos' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(v_photos) p
                where not exists (select 1 from public.submission_items i
                                   where i.id = p and i.submission_id = s.id and i.type = 'photo'
                                     and i.hidden_at is null and not i.is_test
                                     and i.object_key is not null
                                     and i.face_check in ('passed', 'blurred'))) then
      raise exception 'only checked photos from the latest hand-in' using errcode = '22023';
    end if;
    if not public.team_gallery_consent(p_team) then
      raise exception 'every member needs a parent''s consent to the gallery' using errcode = '22023';
    end if;
  end if;
  insert into public.competition_gallery as g (submission_id, version, competition_id, team_id,
    shown, photo_items, show_notes, reviewed_by)
  values (s.id, s.version, p_id, p_team, coalesce(p_show, false),
    case when p_show then v_photos else '{}' end, coalesce(p_show and p_notes, false),
    public.current_adult())
  on conflict (submission_id) do update set version = excluded.version, shown = excluded.shown,
    photo_items = excluded.photo_items, show_notes = excluded.show_notes,
    reviewed_by = excluded.reviewed_by, reviewed_at = now(), removed_at = null;
  perform public.write_audit('competition.gallery_review', s.id, null,
    jsonb_build_object('shown', coalesce(p_show, false), 'photos', cardinality(v_photos),
      'notes', coalesce(p_show and p_notes, false)), null);
end
$$;

/** Take an entry down again: the organisers, competition managers or a moderator. */
create function public.remove_gallery_entry(p_id uuid, p_team uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not (public.reviews_gallery(p_id) or public.has_role('moderator')) then
    raise exception 'only the organisers or a moderator can take it down' using errcode = '42501';
  end if;
  update public.competition_gallery set removed_at = now()
   where competition_id = p_id and team_id = p_team and removed_at is null;
  perform public.write_audit('competition.gallery_remove', p_team::text, null, null, null);
end
$$;

/** Whether an entry shows now: every rule, checked on every read. */
create function public.gallery_entry_public(g public.competition_gallery) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select g.shown and g.removed_at is null
     and public.legal_switch_on('remote_build_gallery')
     and exists (select 1 from public.competitions c
                  where c.id = g.competition_id and c.gallery_on and c.visibility = 'public'
                    and c.status::text <> 'draft' and c.hidden_at is null and not c.needs_check
                    and public.competition_running(c.id))
     and g.version = (select max(x.version) from public.submissions x
                       where x.context::text = 'competition' and x.context_ref = g.team_id::text)
     and public.team_gallery_consent(g.team_id)
$$;

/** The gallery of a challenge, for anyone: photos (by item id) and notes if chosen, no names. */
create function public.competition_gallery_public(p_id uuid)
returns table (entry text, photos uuid[], notes text[])
language sql stable security definer
set search_path = ''
as $$
  select g.submission_id,
    array(select p from unnest(g.photo_items) p
           where exists (select 1 from public.submission_items i
                          where i.id = p and i.submission_id = g.submission_id
                            and i.hidden_at is null)),
    case when g.show_notes then
      array(select i.body from public.submission_items i
             where i.submission_id = g.submission_id and i.type = 'notes'
               and i.hidden_at is null order by i.position)
    else '{}'::text[] end
    from public.competition_gallery g
   where g.competition_id = p_id and public.gallery_entry_public(g)
   order by g.reviewed_at
$$;

/** The stored key of a shown gallery photo, for the files service only. */
create function public.gallery_public_file(p_entry text, p_item uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select i.object_key
    from public.competition_gallery g
    join public.submission_items i on i.id = p_item and i.submission_id = g.submission_id
   where g.submission_id = p_entry and p_item = any (g.photo_items)
     and public.gallery_entry_public(g) and i.type = 'photo' and i.hidden_at is null
     and i.object_key is not null and i.face_check in ('passed', 'blurred')
$$;

revoke all on function public.has_build_gallery_consent(uuid), public.reviews_gallery(uuid),
  public.team_gallery_consent(uuid), public.gallery_entry_public(public.competition_gallery),
  public.gallery_public_file(text, uuid) from public, anon, authenticated;
grant execute on function public.gallery_public_file(text, uuid) to service_role;
revoke all on function public.set_build_gallery_consent(uuid, boolean, text),
  public.my_children_build_gallery(), public.set_competition_gallery(uuid, boolean),
  public.competition_gallery_state(uuid), public.competition_gallery_queue(uuid),
  public.review_gallery_entry(uuid, uuid, boolean, uuid[], boolean, boolean),
  public.remove_gallery_entry(uuid, uuid) from public, anon;
grant execute on function public.set_build_gallery_consent(uuid, boolean, text),
  public.my_children_build_gallery(), public.set_competition_gallery(uuid, boolean),
  public.competition_gallery_state(uuid), public.competition_gallery_queue(uuid),
  public.review_gallery_entry(uuid, uuid, boolean, uuid[], boolean, boolean),
  public.remove_gallery_entry(uuid, uuid) to authenticated;
revoke all on function public.competition_gallery_public(uuid) from public;
grant execute on function public.competition_gallery_public(uuid) to anon, authenticated;
