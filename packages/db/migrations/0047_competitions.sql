-- Competitions CPT-1 (docs/specs/competitions.md CP-1 to CP-3, §2, §3): competitions set up by
-- community organisers, invitations between organisers, who can see a competition, and
-- moderation. Entries, runs and leaderboards come in CPT-2 and CPT-3; official competitions are
-- set up in the back office (CPT-3) and are always public.
--
-- Who organises (§2):
--   * a school: its lead teacher (staff role admin), or a teacher the lead teacher gives the
--     organiser right (competition_organisers);
--   * a club: any of its coaches;
--   * a teacher: for their own classes (class_id set).
-- Only verified schools and clubs may show a competition to all users or the public (§7: no
-- stranger runs a public competition for children). A competition whose name or description
-- holds a blocked word waits for a moderator before anyone but its organisers sees it (CP-3).
-- Nothing here holds a learner: no names, no entries.

create type public.competition_format as enum (
  'sim_challenge', 'season_run', 'maze_day', 'robot_timed', 'robot_showcase', 'build_remote'
);
create type public.competition_visibility as enum (
  'entrants', 'organisation', 'invited', 'users', 'public'
);

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  official boolean not null default false,
  organisation_id uuid references public.organisations (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 3 and 80),
  description text check (char_length(description) between 1 and 600),
  format public.competition_format not null,
  -- The world or course (content/worlds) or season (content/seasons) a simulator format runs on.
  world_id text check (world_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  brackets text[] not null check (
    cardinality(brackets) between 1 and 6
    and brackets <@ array['R-3', '4-6', '7-9', 'adults', 'teachers', 'no_fee']
  ),
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  team_min smallint not null default 1 check (team_min between 1 and 4),
  team_max smallint not null default 1 check (team_max between 1 and 4),
  -- open: anyone the visibility lets see it; invited: accepted groups; own: the organiser's
  -- school, club or class.
  entry text not null default 'own' check (entry in ('open', 'invited', 'own')),
  visibility public.competition_visibility not null default 'entrants',
  invite_code text not null unique check (invite_code ~ '^[BCDFGHJKLMNPQRSTVWXZ2-9]{8}$'),
  status text not null default 'draft' check (status in ('draft', 'open', 'cancelled')),
  needs_check boolean not null default false,
  hidden_at timestamptz,
  hidden_reason text check (char_length(hidden_reason) between 3 and 300),
  created_at timestamptz not null default now(),
  constraint competitions_window check (
    opens_at < closes_at and closes_at - opens_at <= interval '366 days'
  ),
  constraint competitions_team check (team_min <= team_max),
  constraint competitions_owner check (official or organisation_id is not null),
  constraint competitions_official_public check (not official or visibility = 'public'),
  constraint competitions_world check (
    (format in ('sim_challenge', 'season_run', 'maze_day')) = (world_id is not null)
  )
);
create index competitions_organisation on public.competitions (organisation_id);
create index competitions_class on public.competitions (class_id);

-- Groups that accepted an invitation (CP-2): a school or club, or one class in it.
create table public.competition_groups (
  id bigint generated always as identity primary key,
  competition_id uuid not null references public.competitions (id) on delete cascade,
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  class_id uuid references public.classes (id) on delete cascade,
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz not null default now()
);
create unique index competition_groups_one on public.competition_groups
  (competition_id, organisation_id, coalesce(class_id, '00000000-0000-0000-0000-000000000000'));

-- Teachers a school's lead teacher lets organise competitions for the school.
create table public.competition_organisers (
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (organisation_id, user_id)
);

-- Words that send a name or description to a moderator first (lower case, whole words).
create table public.blocked_words (
  word text primary key check (word ~ '^[a-z]{3,30}$'),
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now()
);
insert into public.blocked_words (word) values
  ('fuck'), ('fucking'), ('shit'), ('bitch'), ('bastard'), ('cunt'), ('dick'), ('whore'),
  ('slut'), ('porn'), ('sex'), ('nazi'), ('kill'), ('poes'), ('naai');

alter table public.competitions enable row level security;
alter table public.competition_groups enable row level security;
alter table public.competition_organisers enable row level security;
alter table public.blocked_words enable row level security;
revoke all on public.competitions, public.competition_groups, public.competition_organisers,
  public.blocked_words from public, anon, authenticated;

-- --- Checks ------------------------------------------------------------------------------

/** True when the text holds a blocked word (whole words, any case). */
create function public.words_flagged(p_text text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocked_words b
     where lower(coalesce(p_text, '')) ~ ('(^|[^a-z])' || b.word || '([^a-z]|$)')
  )
$$;

/** May the signed-in adult organise competitions for this school or club? */
create function public.can_organise(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_org_staff(p_org, true)
      or exists (select 1 from public.organisations o
                  where o.id = p_org and o.kind = 'club' and public.is_org_staff(p_org))
      or (public.is_org_staff(p_org) and exists (
            select 1 from public.competition_organisers c
             where c.organisation_id = p_org and c.user_id = public.current_adult()))
$$;

/** The competition's organisers: its school or club's organisers, or the class's teachers. */
create function public.organises_competition(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c
     where c.id = p_id and not c.official
       and (case when c.class_id is not null then public.is_class_staff(c.class_id)
                 else public.can_organise(c.organisation_id) end)
  )
$$;

/** The signed-in adult or learner belongs to this school or club (staff, or a learner in it). */
create function public.in_organisation(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_org_staff(p_org)
      or exists (select 1 from public.class_learners l
                   join public.classes k on k.id = l.class_id
                  where k.organisation_id = p_org and l.learner_id = public.current_learner())
$$;

/** The signed-in adult or learner belongs to this class (its teacher, or a learner in it). */
create function public.in_class(p_class uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_class_staff(p_class)
      or exists (select 1 from public.class_learners l
                  where l.class_id = p_class and l.learner_id = public.current_learner())
$$;

/** Who sees a competition (spec §3). Moderators see everything. */
create function public.can_see_competition(p_id uuid) returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare c public.competitions;
begin
  select * into c from public.competitions where id = p_id;
  if not found then return false; end if;
  if public.has_role('moderator') or public.has_role('competition_manager') then return true; end if;
  if public.organises_competition(p_id) then return true; end if;
  if c.status = 'draft' or c.hidden_at is not null or c.needs_check then return false; end if;
  return case c.visibility
    when 'public' then true
    when 'users' then auth.uid() is not null
    when 'organisation' then
      case when c.class_id is not null then public.in_class(c.class_id)
           else public.in_organisation(c.organisation_id) end
    else
      -- invited and entrants: the organiser's own group and every accepted group. (Entrants
      -- narrows to teams that entered once entries exist, CPT-2.)
      (case when c.class_id is not null then public.in_class(c.class_id)
            else public.in_organisation(c.organisation_id) end)
      or exists (
        select 1 from public.competition_groups g
         where g.competition_id = p_id
           and (case when g.class_id is not null then public.in_class(g.class_id)
                     else public.in_organisation(g.organisation_id) end))
  end;
end
$$;

-- --- Organiser rights ----------------------------------------------------------------------

/** The lead teacher of a verified school gives (or takes away) a teacher's organiser right. */
create function public.set_competition_organiser(p_org uuid, p_user uuid, p_on boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the school''s lead teacher can do this' using errcode = '42501';
  end if;
  if not exists (select 1 from public.organisations o
                  where o.id = p_org and o.verified_at is not null) then
    raise exception 'the school must be verified first' using errcode = '42501';
  end if;
  if p_on then
    if not exists (select 1 from public.organisation_staff s
                    where s.organisation_id = p_org and s.user_id = p_user) then
      raise exception 'that person is not staff here' using errcode = '22023';
    end if;
    insert into public.competition_organisers (organisation_id, user_id, granted_by)
    values (p_org, p_user, public.current_adult())
    on conflict do nothing;
  else
    delete from public.competition_organisers
     where organisation_id = p_org and user_id = p_user;
  end if;
end
$$;

/** Staff of a school who may organise competitions (for its lead teacher). */
create function public.competition_organisers_list(p_org uuid) returns setof uuid
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the school''s lead teacher can see this' using errcode = '42501';
  end if;
  return query select c.user_id from public.competition_organisers c where c.organisation_id = p_org;
end
$$;

-- --- Setting up (CP-1) --------------------------------------------------------------------

create function public.new_invite_code() returns text
language sql volatile
set search_path = ''
as $$
  select string_agg(substr('BCDFGHJKLMNPQRSTVWXZ23456789', 1 + floor(random() * 28)::int, 1), '')
    from generate_series(1, 8)
$$;

/**
 * Create (p_id null) or change a community competition. The organiser is a school or club
 * (p_org) or one of the teacher's classes (p_class). Changes only while it is a draft. Returns
 * its id.
 */
create function public.save_competition(
  p_id uuid, p_org uuid, p_class uuid, p_name text, p_description text,
  p_format public.competition_format, p_world text, p_brackets text[],
  p_opens timestamptz, p_closes timestamptz, p_team_min int, p_team_max int,
  p_entry text, p_visibility public.competition_visibility
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org uuid := p_org;
  v_id uuid;
  v_name text := btrim(coalesce(p_name, ''));
  v_desc text := nullif(btrim(coalesce(p_description, '')), '');
  v_verified boolean;
  v_code text;
begin
  if public.current_adult() is null then
    raise exception 'sign in as a teacher or coach' using errcode = '42501';
  end if;
  if p_class is not null then
    if not public.is_class_staff(p_class) then
      raise exception 'you don''t teach this class' using errcode = '42501';
    end if;
    select k.organisation_id into v_org from public.classes k where k.id = p_class;
  elsif v_org is null or not public.can_organise(v_org) then
    raise exception 'you can''t organise competitions for this school or club' using errcode = '42501';
  end if;
  select o.verified_at is not null into v_verified from public.organisations o where o.id = v_org;
  if p_visibility in ('users', 'public') and not coalesce(v_verified, false) then
    raise exception 'only a verified school or club can show a competition to everyone' using errcode = '42501';
  end if;
  if p_entry = 'invited' and p_visibility = 'organisation' then
    raise exception 'invited groups can''t see a competition shown only to your school or club' using errcode = '22023';
  end if;

  if p_id is null then
    loop
      v_code := public.new_invite_code();
      exit when not exists (select 1 from public.competitions where invite_code = v_code);
    end loop;
    insert into public.competitions
      (organisation_id, class_id, created_by, name, description, format, world_id, brackets,
       opens_at, closes_at, team_min, team_max, entry, visibility, invite_code, needs_check)
    values
      (v_org, p_class, public.current_adult(), v_name, v_desc, p_format, p_world, p_brackets,
       p_opens, p_closes, p_team_min, p_team_max, p_entry, p_visibility, v_code,
       public.words_flagged(v_name || ' ' || coalesce(v_desc, '')))
    returning id into v_id;
  else
    if not public.organises_competition(p_id) then
      raise exception 'you don''t organise this competition' using errcode = '42501';
    end if;
    update public.competitions c
       set name = v_name, description = v_desc, format = p_format, world_id = p_world,
           brackets = p_brackets, opens_at = p_opens, closes_at = p_closes,
           team_min = p_team_min, team_max = p_team_max, entry = p_entry,
           visibility = p_visibility,
           -- A cleared competition is checked again only if its words change to blocked ones.
           needs_check = c.needs_check or public.words_flagged(v_name || ' ' || coalesce(v_desc, ''))
     where c.id = p_id and c.status = 'draft'
     returning c.id into v_id;
    if v_id is null then
      raise exception 'only a draft can be changed' using errcode = '22023';
    end if;
  end if;
  return v_id;
end
$$;

/** Open a draft (it then shows to whoever the visibility allows), cancel, or back to draft. */
create function public.set_competition_status(p_id uuid, p_status text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  if p_status not in ('draft', 'open', 'cancelled') then
    raise exception 'draft, open or cancelled' using errcode = '22023';
  end if;
  update public.competitions set status = p_status where id = p_id;
end
$$;

-- --- Invitations (CP-2) -------------------------------------------------------------------

/** What an invitation code is for, so the invited organiser knows before accepting. */
create function public.competition_for_code(p_code text)
returns table (id uuid, name text, organiser text, format public.competition_format,
  opens_at timestamptz, closes_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if public.current_adult() is null then
    raise exception 'sign in as a teacher or coach' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, o.name, c.format, c.opens_at, c.closes_at
    from public.competitions c join public.organisations o on o.id = c.organisation_id
   where c.invite_code = upper(btrim(coalesce(p_code, ''))) and not c.official
     and c.status <> 'cancelled' and c.hidden_at is null and c.entry = 'invited';
end
$$;

/** The invited organiser accepts for their school or club (p_org) or one class (p_class). */
create function public.accept_competition_invitation(p_code text, p_org uuid, p_class uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_comp uuid; v_org uuid := p_org;
begin
  select c.id into v_comp from public.competitions c
   where c.invite_code = upper(btrim(coalesce(p_code, ''))) and not c.official
     and c.status <> 'cancelled' and c.hidden_at is null and c.entry = 'invited';
  if v_comp is null then
    raise exception 'that code is not for an open invitation' using errcode = 'P0002';
  end if;
  if p_class is not null then
    if not public.is_class_staff(p_class) then
      raise exception 'you don''t teach this class' using errcode = '42501';
    end if;
    select k.organisation_id into v_org from public.classes k where k.id = p_class;
  elsif v_org is null or not public.can_organise(v_org) then
    raise exception 'you can''t accept for this school or club' using errcode = '42501';
  end if;
  insert into public.competition_groups (competition_id, organisation_id, class_id, accepted_by)
  values (v_comp, v_org, p_class, public.current_adult())
  on conflict do nothing;
  return v_comp;
end
$$;

/** The organiser removes a group, or a group's organiser leaves. */
create function public.remove_competition_group(p_group bigint) returns void
language plpgsql security definer
set search_path = ''
as $$
declare g public.competition_groups;
begin
  select * into g from public.competition_groups where id = p_group;
  if not found then
    raise exception 'no such group' using errcode = 'P0002';
  end if;
  if not (public.organises_competition(g.competition_id)
          or (g.class_id is not null and public.is_class_staff(g.class_id))
          or (g.class_id is null and public.can_organise(g.organisation_id))) then
    raise exception 'you can''t remove this group' using errcode = '42501';
  end if;
  delete from public.competition_groups where id = p_group;
end
$$;

-- --- Reading --------------------------------------------------------------------------------

/**
 * Competitions the caller may see (anyone, signed in or not), newest window first, with the
 * organiser's school or club name, never a person.
 */
create function public.competitions_list()
returns table (
  id uuid, official boolean, name text, description text, format public.competition_format,
  world_id text, brackets text[], opens_at timestamptz, closes_at timestamptz,
  team_min smallint, team_max smallint, entry text, visibility public.competition_visibility,
  organiser text, province text, state text, groups int
)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.official, c.name, c.description, c.format, c.world_id, c.brackets, c.opens_at,
         c.closes_at, c.team_min, c.team_max, c.entry, c.visibility,
         case when c.official then 'Robots For All' else o.name end,
         case when c.official then null else o.province end,
         case when c.status = 'cancelled' then 'cancelled'
              when c.status = 'draft' then 'draft'
              when now() < c.opens_at then 'upcoming'
              when now() <= c.closes_at then 'open'
              else 'closed' end,
         (select count(*)::int from public.competition_groups g where g.competition_id = c.id)
    from public.competitions c
    left join public.organisations o on o.id = c.organisation_id
   where public.can_see_competition(c.id)
   order by c.closes_at desc
   limit 200
$$;

/** The caller's own competitions, with what only organisers see. */
create function public.my_competitions()
returns table (
  id uuid, organisation_id uuid, class_id uuid, name text, description text,
  format public.competition_format, world_id text, brackets text[], opens_at timestamptz,
  closes_at timestamptz, team_min smallint, team_max smallint, entry text,
  visibility public.competition_visibility, invite_code text, status text,
  needs_check boolean, hidden_reason text
)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.organisation_id, c.class_id, c.name, c.description, c.format, c.world_id,
         c.brackets, c.opens_at, c.closes_at, c.team_min, c.team_max, c.entry, c.visibility,
         c.invite_code, c.status, c.needs_check, c.hidden_reason
    from public.competitions c
   where public.organises_competition(c.id)
   order by c.created_at desc
$$;

/** The groups in one competition: school or club names and class names (its organisers). */
create function public.competition_groups_list(p_id uuid)
returns table (id bigint, organisation text, class text, accepted_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  return query
  select g.id, o.name, k.name, g.accepted_at
    from public.competition_groups g
    join public.organisations o on o.id = g.organisation_id
    left join public.classes k on k.id = g.class_id
   where g.competition_id = p_id
   order by g.accepted_at;
end
$$;

-- --- Moderation (CP-3) --------------------------------------------------------------------

/** Community competitions for moderators: ones waiting for a check first. */
create function public.competitions_to_moderate()
returns table (id uuid, name text, description text, organiser text, visibility
  public.competition_visibility, status text, needs_check boolean, hidden_reason text,
  created_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not public.has_role('moderator') then
    raise exception 'only a moderator can see this' using errcode = '42501';
  end if;
  return query
  select c.id, c.name, c.description, o.name, c.visibility, c.status, c.needs_check,
         c.hidden_reason, c.created_at
    from public.competitions c join public.organisations o on o.id = c.organisation_id
   where not c.official
   order by c.needs_check desc, c.created_at desc
   limit 200;
end
$$;

/** A moderator clears a flagged competition, hides one (with a reason) or shows it again. */
create function public.moderate_competition(p_id uuid, p_action text, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.has_role('moderator') then
    raise exception 'only a moderator can do this' using errcode = '42501';
  end if;
  if p_action = 'clear' then
    update public.competitions set needs_check = false where id = p_id;
  elsif p_action = 'hide' then
    if v_reason is null or char_length(v_reason) < 3 then
      raise exception 'give a reason' using errcode = '22023';
    end if;
    update public.competitions set hidden_at = now(), hidden_reason = v_reason where id = p_id;
  elsif p_action = 'show' then
    update public.competitions set hidden_at = null, hidden_reason = null where id = p_id;
  else
    raise exception 'clear, hide or show' using errcode = '22023';
  end if;
  if not found then
    raise exception 'no such competition' using errcode = 'P0002';
  end if;
  perform public.write_audit('competitions.' || p_action, 'competition:' || p_id, null,
    case when v_reason is null then null else jsonb_build_object('reason', v_reason) end, null);
end
$$;

/** Moderators add or remove a blocked word. */
create function public.set_blocked_word(p_word text, p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_word text := lower(btrim(coalesce(p_word, '')));
begin
  if not public.has_role('moderator') then
    raise exception 'only a moderator can do this' using errcode = '42501';
  end if;
  if p_on then
    insert into public.blocked_words (word, added_by) values (v_word, auth.uid())
    on conflict do nothing;
  else
    delete from public.blocked_words where word = v_word;
  end if;
  perform public.write_audit(case when p_on then 'competitions.word_added' else 'competitions.word_removed' end,
    'blocked_words', null, null, null);
end
$$;

create function public.blocked_word_list() returns setof text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('moderator') then
    raise exception 'only a moderator can see this' using errcode = '42501';
  end if;
  return query select b.word from public.blocked_words b order by b.word;
end
$$;

revoke all on function public.words_flagged(text), public.can_organise(uuid),
  public.organises_competition(uuid), public.in_organisation(uuid), public.in_class(uuid),
  public.can_see_competition(uuid), public.new_invite_code(),
  public.set_competition_organiser(uuid, uuid, boolean), public.competition_organisers_list(uuid),
  public.save_competition(uuid, uuid, uuid, text, text, public.competition_format, text, text[],
    timestamptz, timestamptz, int, int, text, public.competition_visibility),
  public.set_competition_status(uuid, text), public.competition_for_code(text),
  public.accept_competition_invitation(text, uuid, uuid), public.remove_competition_group(bigint),
  public.competitions_list(), public.my_competitions(), public.competition_groups_list(uuid),
  public.competitions_to_moderate(), public.moderate_competition(uuid, text, text),
  public.set_blocked_word(text, boolean), public.blocked_word_list()
  from public, anon;
grant execute on function public.competitions_list() to anon, authenticated;
grant execute on function
  public.set_competition_organiser(uuid, uuid, boolean), public.competition_organisers_list(uuid),
  public.save_competition(uuid, uuid, uuid, text, text, public.competition_format, text, text[],
    timestamptz, timestamptz, int, int, text, public.competition_visibility),
  public.set_competition_status(uuid, text), public.competition_for_code(text),
  public.accept_competition_invitation(text, uuid, uuid), public.remove_competition_group(bigint),
  public.my_competitions(), public.competition_groups_list(uuid),
  public.competitions_to_moderate(), public.moderate_competition(uuid, text, text),
  public.set_blocked_word(text, boolean), public.blocked_word_list()
  to authenticated;
