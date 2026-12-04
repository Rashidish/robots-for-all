-- Competitions CPT-7 part 1 (docs/specs/competitions.md §4.6, CP-32, CP-33, CP-35): sponsors and
-- prizes. Both sit behind site switches (`sponsors`, `prizes`, off by default): the front office
-- shows nothing while a switch is off; the database keeps the records either way.
--
-- Sponsors are kept by competition managers in the back office: a name, a one-line message, a
-- link and a small logo (PNG or SVG, kept here and served from our own domain as an image, so it
-- can't run code). Each sponsor is checked against the rule list (no alcohol, gambling, tobacco,
-- weapons, political parties, or products aimed at children's data): the manager confirms it, and
-- a name or message with a blocked word is refused. An official competition can name one sponsor.
-- Sponsors never see who entered: no personal data goes to them.
--
-- Prizes are listed by the organiser (or a competition manager): what, a value band and who
-- provides it, for a place (1st to 3rd) or a special award. Prizes go **through the school or
-- club**, never to a child's address: once results are confirmed, a teacher of a winning learner's
-- class (or staff of its school or club) confirms "handed over". Every change is audited.

create table public.sponsors (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  message text check (message is null or char_length(btrim(message)) between 3 and 120),
  link text check (link is null or (link ~ '^https://[a-z0-9.-]+\.[a-z]{2,}(/[^\s<>"]*)?$'
                                     and char_length(link) <= 300)),
  -- A small logo as a data URL: PNG up to about 30 KB, or SVG. Shown only in an <img>.
  logo text check (logo is null or (char_length(logo) <= 40000
                   and logo ~ '^data:image/(png|svg\+xml);base64,[A-Za-z0-9+/=]+$')),
  -- The rule list (CP-35): the manager confirms the sponsor sells none of these.
  rules_checked boolean not null check (rules_checked),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  retired_at timestamptz
);
alter table public.sponsors enable row level security;
revoke all on public.sponsors from public, anon, authenticated;

alter table public.competitions
  add column sponsor_id uuid references public.sponsors (id) on delete set null;

create type public.prize_value as enum ('under_100', '100_to_500', '500_to_2000', 'over_2000');

create table public.competition_prizes (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  -- A place (1 to 3, in every grade group) or a special award (migration 0055).
  place smallint check (place between 1 and 3),
  award_id uuid references public.competition_special_awards (id) on delete cascade,
  what text not null check (char_length(btrim(what)) between 2 and 120),
  value public.prize_value not null,
  provided_by text not null check (char_length(btrim(provided_by)) between 2 and 80),
  check ((place is null) <> (award_id is null))
);
create index competition_prizes_competition on public.competition_prizes (competition_id);
alter table public.competition_prizes enable row level security;
revoke all on public.competition_prizes from public, anon, authenticated;

-- One hand-over per prize, grade group and winner (a team's name, or a learner's award row).
create table public.prize_handovers (
  prize_id uuid not null references public.competition_prizes (id) on delete cascade,
  bracket text not null,
  winner text not null,
  confirmed_by uuid references auth.users (id) on delete set null,
  confirmed_at timestamptz not null default now(),
  primary key (prize_id, bracket, winner)
);
alter table public.prize_handovers enable row level security;
revoke all on public.prize_handovers from public, anon, authenticated;

/** Who may list a competition's prizes: its organiser, or a competition manager. */
create function public.runs_prizes(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.organises_competition(p_id) or public.has_role('competition_manager')
$$;

/** Sponsors, newest first (competition managers). */
create function public.list_sponsors()
returns table (id uuid, name text, message text, link text, logo text, retired boolean,
               competitions uuid[])
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  return query
    select s.id, s.name, s.message, s.link, s.logo, s.retired_at is not null,
           array(select c.id from public.competitions c where c.sponsor_id = s.id)
      from public.sponsors s
     order by s.retired_at is not null, s.created_at desc;
end $$;

/** Adds or changes a sponsor (competition managers; the rule list confirmed; audited). */
create function public.save_sponsor(p_id uuid, p_name text, p_message text, p_link text,
  p_logo text, p_rules_checked boolean) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid; v_before jsonb;
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  if not coalesce(p_rules_checked, false) then
    raise exception 'confirm the sponsor keeps the sponsor rules first' using errcode = '22023';
  end if;
  if public.words_flagged(coalesce(p_name, '') || ' ' || coalesce(p_message, '')) then
    raise exception 'that wording isn''t allowed: please rewrite it' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.sponsors (name, message, link, logo, rules_checked, created_by)
    values (btrim(p_name), nullif(btrim(p_message), ''), nullif(btrim(p_link), ''), p_logo, true,
            auth.uid())
    returning id into v_id;
  else
    select to_jsonb(s) - 'logo' into v_before from public.sponsors s where s.id = p_id;
    update public.sponsors
       set name = btrim(p_name), message = nullif(btrim(p_message), ''),
           link = nullif(btrim(p_link), ''), logo = p_logo, rules_checked = true
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'no such sponsor' using errcode = 'P0002'; end if;
  end if;
  perform public.write_audit('competitions.sponsor', 'sponsor:' || v_id, v_before,
    jsonb_build_object('name', btrim(p_name), 'message', p_message, 'link', p_link,
                       'logo', p_logo is not null), null);
  return v_id;
end $$;

/** Retires a sponsor (or brings one back): it leaves every competition it named. Audited. */
create function public.retire_sponsor(p_id uuid, p_retire boolean, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  update public.sponsors set retired_at = case when p_retire then now() end where id = p_id;
  if not found then raise exception 'no such sponsor' using errcode = 'P0002'; end if;
  if p_retire then
    update public.competitions set sponsor_id = null where sponsor_id = p_id;
  end if;
  perform public.write_audit('competitions.sponsor_' || case when p_retire then 'retired'
    else 'back' end, 'sponsor:' || p_id, null, null, nullif(btrim(p_reason), ''));
end $$;

/** Names an official competition's sponsor, or none (competition managers; audited). */
create function public.set_competition_sponsor(p_id uuid, p_sponsor uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_before uuid;
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  select sponsor_id into v_before from public.competitions where id = p_id and official;
  if not found then
    raise exception 'only official competitions have sponsors' using errcode = '22023';
  end if;
  if p_sponsor is not null and not exists (
    select 1 from public.sponsors where id = p_sponsor and retired_at is null) then
    raise exception 'no such sponsor' using errcode = 'P0002';
  end if;
  update public.competitions set sponsor_id = p_sponsor where id = p_id;
  perform public.write_audit('competitions.sponsor_set', 'competition:' || p_id,
    jsonb_build_object('sponsor', v_before), jsonb_build_object('sponsor', p_sponsor), null);
end $$;

/** A competition's sponsor, for its pages: to whoever may see the competition. */
create function public.competition_sponsor(p_id uuid)
returns table (name text, message text, link text, logo text)
language sql stable security definer
set search_path = ''
as $$
  select s.name, s.message, s.link, s.logo
    from public.competitions c join public.sponsors s on s.id = c.sponsor_id
   where c.id = p_id and c.official and s.retired_at is null and public.can_see_competition(p_id)
$$;

/** Adds or changes a prize (the organiser or a competition manager; audited). */
create function public.save_prize(p_id uuid, p_competition uuid, p_place int, p_award uuid,
  p_what text, p_value public.prize_value, p_provided_by text) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare v_id uuid; v_comp uuid;
begin
  v_comp := coalesce((select competition_id from public.competition_prizes where id = p_id),
                     p_competition);
  if v_comp is null or not public.runs_prizes(v_comp) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  if exists (select 1 from public.competitions where id = v_comp and results_confirmed_at is not null) then
    raise exception 'results are confirmed: reopen them first' using errcode = '22023';
  end if;
  if p_award is not null and not exists (
    select 1 from public.competition_special_awards a
     where a.id = p_award and a.competition_id = v_comp) then
    raise exception 'no such award' using errcode = 'P0002';
  end if;
  if public.words_flagged(coalesce(p_what, '') || ' ' || coalesce(p_provided_by, '')) then
    raise exception 'that wording isn''t allowed: please rewrite it' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.competition_prizes (competition_id, place, award_id, what, value, provided_by)
    values (v_comp, p_place, p_award, btrim(p_what), p_value, btrim(p_provided_by))
    returning id into v_id;
  else
    update public.competition_prizes
       set place = p_place, award_id = p_award, what = btrim(p_what), value = p_value,
           provided_by = btrim(p_provided_by)
     where id = p_id
    returning id into v_id;
  end if;
  perform public.write_audit('competitions.prize', 'competition:' || v_comp, null,
    jsonb_build_object('prize', v_id, 'place', p_place, 'award', p_award, 'what', p_what,
                       'value', p_value, 'provided_by', p_provided_by), null);
  return v_id;
end $$;

create function public.remove_prize(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  select competition_id into v_comp from public.competition_prizes where id = p_id;
  if v_comp is null or not public.runs_prizes(v_comp) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  if exists (select 1 from public.prize_handovers where prize_id = p_id) then
    raise exception 'this prize has been handed over' using errcode = '22023';
  end if;
  delete from public.competition_prizes where id = p_id;
  perform public.write_audit('competitions.prize_removed', 'competition:' || v_comp, null,
    jsonb_build_object('prize', p_id), null);
end $$;

/** May the caller confirm a hand-over to these learners: their class's teacher, or staff of
 *  their school or club? */
create function public.hands_over_to(p_learners uuid[]) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.class_learners cl join public.classes k on k.id = cl.class_id
     where cl.learner_id = any (p_learners)
       and (public.is_class_staff(k.id) or public.is_org_staff(k.organisation_id)))
$$;

/**
 * A competition's prizes, and once results are confirmed, who won each and whether it has been
 * handed over. Anyone who may see the competition sees the prizes and the winners' team names or
 * nicknames (as on the leaderboard); `mine` marks the winners the caller hands prizes to.
 */
create function public.prizes_for(p_id uuid)
returns table (prize uuid, place int, award_kind text, award_name text, what text,
               value public.prize_value, provided_by text, bracket text, winner text,
               handed_over_at timestamptz, mine boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare v_confirmed boolean;
begin
  if not (public.can_see_competition(p_id) or public.runs_prizes(p_id)) then
    raise exception 'you can''t see this competition' using errcode = '42501';
  end if;
  select results_confirmed_at is not null into v_confirmed from public.competitions where id = p_id;
  return query
    with winners as (
      select a.bracket, a.place, a.award_kind, a.award_name,
             coalesce(a.team_name, l.nickname) as winner, array_agg(a.learner_id) as learners
        from public.competition_awards a join public.learners l on l.id = a.learner_id
       where a.competition_id = p_id and a.revoked_at is null and v_confirmed
         and (a.place is not null or a.award_kind is not null)
       group by a.bracket, a.place, a.award_kind, a.award_name, coalesce(a.team_name, l.nickname)
    )
    select p.id, p.place::int, sa.kind, sa.name, p.what, p.value, p.provided_by, w.bracket,
           w.winner, h.confirmed_at,
           coalesce(public.hands_over_to(w.learners), false)
      from public.competition_prizes p
      left join public.competition_special_awards sa on sa.id = p.award_id
      left join winners w
        on (p.place is not null and w.place = p.place and w.award_kind is null)
        or (p.award_id is not null and w.award_kind = sa.kind
            and coalesce(w.award_name, '') = coalesce(sa.name, ''))
      left join public.prize_handovers h
        on h.prize_id = p.id and h.bracket = w.bracket and h.winner = w.winner
     where p.competition_id = p_id
     order by p.place nulls last, sa.kind, w.bracket, w.winner;
end $$;

/** A teacher (or the school's or club's staff) confirms a prize was handed over. Audited. */
create function public.confirm_prize_handover(p_prize uuid, p_bracket text, p_winner text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_comp uuid; v_learners uuid[];
begin
  select competition_id into v_comp from public.competition_prizes where id = p_prize;
  if v_comp is null then raise exception 'no such prize' using errcode = 'P0002'; end if;
  select array_agg(a.learner_id) into v_learners
    from public.competition_prizes p
    left join public.competition_special_awards sa on sa.id = p.award_id
    join public.competition_awards a on a.competition_id = p.competition_id
    join public.learners l on l.id = a.learner_id
    join public.competitions c on c.id = p.competition_id
   where p.id = p_prize and c.results_confirmed_at is not null and a.revoked_at is null
     and a.bracket = p_bracket and coalesce(a.team_name, l.nickname) = p_winner
     and ((p.place is not null and a.place = p.place and a.award_kind is null)
          or (p.award_id is not null and a.award_kind = sa.kind
              and coalesce(a.award_name, '') = coalesce(sa.name, '')));
  if v_learners is null then
    raise exception 'that team didn''t win this prize' using errcode = '22023';
  end if;
  if not public.hands_over_to(v_learners) then
    raise exception 'only their teacher, school or club can confirm this' using errcode = '42501';
  end if;
  insert into public.prize_handovers (prize_id, bracket, winner, confirmed_by)
  values (p_prize, p_bracket, p_winner, public.current_adult())
  on conflict do nothing;
  perform public.write_audit('competitions.prize_handed_over', 'competition:' || v_comp, null,
    jsonb_build_object('prize', p_prize, 'bracket', p_bracket, 'winner', p_winner), null);
end $$;

revoke all on function public.runs_prizes(uuid), public.list_sponsors(),
  public.save_sponsor(uuid, text, text, text, text, boolean),
  public.retire_sponsor(uuid, boolean, text), public.set_competition_sponsor(uuid, uuid),
  public.competition_sponsor(uuid),
  public.save_prize(uuid, uuid, int, uuid, text, public.prize_value, text),
  public.remove_prize(uuid), public.hands_over_to(uuid[]), public.prizes_for(uuid),
  public.confirm_prize_handover(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.list_sponsors(),
  public.save_sponsor(uuid, text, text, text, text, boolean),
  public.retire_sponsor(uuid, boolean, text), public.set_competition_sponsor(uuid, uuid),
  public.save_prize(uuid, uuid, int, uuid, text, public.prize_value, text),
  public.remove_prize(uuid), public.confirm_prize_handover(uuid, text, text)
  to authenticated;
grant execute on function public.competition_sponsor(uuid), public.prizes_for(uuid)
  to anon, authenticated;
