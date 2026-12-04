-- Competitions CPT-5 (docs/specs/competitions.md §4.4, CP-11 to CP-13): confirming results,
-- certificates and appeals.
--
-- Results (CP-11): once a competition has closed, its organisers confirm the results (official
-- competitions: a competition manager). Not while a judged run is flagged for the head judge, or
-- an appeal waits for a decision. Confirming fixes the places and awards a certificate to every
-- learner who entered: "took part", or a place (1st to 3rd in their bracket). A team's members
-- each get one, with the team's name and their nicknames. Leaderboards stop saying
-- "provisional". Results can be reopened (audited), which takes back the certificates' codes.
-- No competition is AI-scored yet; when one is, the assessment spec's checks come first.
--
-- Appeals (CP-13): a teacher or coach of a class with an entrant appeals with one tap and a
-- reason, until 3 days after the competition closes; an organiser (or a competition manager)
-- decides and the outcome is recorded. An appeal names no learner beyond what the organiser
-- already sees (the team or nickname).
--
-- Certificates (CP-12) come from the certificate service, like badge certificates: the name is
-- drawn only with consent, the code is checkable on /verify/ and shows the competition and place,
-- never a name.

alter table public.competitions
  add column results_confirmed_by uuid references auth.users (id) on delete set null;

create table public.competition_awards (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  learner_id uuid not null references public.learners (id) on delete cascade,
  -- Null: took part; 1 to 3: a place in the bracket.
  place smallint check (place between 1 and 3),
  bracket text not null,
  team_name text,
  team_nicknames text[],
  awarded_at timestamptz not null default now(),
  revoked_at timestamptz,
  unique (competition_id, learner_id)
);
create index competition_awards_learner on public.competition_awards (learner_id);

create table public.competition_appeals (
  id uuid primary key default gen_random_uuid(),
  competition_id uuid not null references public.competitions (id) on delete cascade,
  team_id uuid references public.competition_teams (id) on delete cascade,
  learner_id uuid references public.learners (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 10 and 500),
  lodged_by uuid references auth.users (id) on delete set null,
  lodged_at timestamptz not null default now(),
  outcome text check (outcome in ('upheld', 'dismissed')),
  decision text check (char_length(decision) between 3 and 500),
  decided_by uuid references auth.users (id) on delete set null,
  decided_at timestamptz,
  constraint competition_appeals_one check (num_nonnulls(team_id, learner_id) = 1),
  constraint competition_appeals_decided check ((outcome is null) = (decided_at is null))
);
create unique index competition_appeals_open on public.competition_appeals
  (competition_id, coalesce(team_id, learner_id)) where outcome is null;

alter table public.certificate_codes
  add column competition_award_id uuid references public.competition_awards (id) on delete set null,
  add column competition text check (char_length(competition) between 3 and 80),
  add column place smallint check (place between 1 and 3);
alter table public.certificate_codes drop constraint certificate_codes_one_kind;
alter table public.certificate_codes add constraint certificate_codes_one_kind
  check (num_nonnulls(badge_id, course_id, competition) = 1);

alter table public.competition_awards enable row level security;
alter table public.competition_appeals enable row level security;
revoke all on public.competition_awards, public.competition_appeals from public, anon, authenticated;
grant select on public.competition_awards to service_role;

/** May the signed-in adult confirm this competition's results (and decide its appeals)? */
create function public.confirms_results(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.competitions c
     where c.id = p_id
       and case when c.official then public.has_role('competition_manager')
                else public.organises_competition(p_id) end
  )
$$;

/**
 * Each entrant's place in their bracket: the same order as the leaderboard (finished first, then
 * points, then time, then the earlier run). Internal: no access check, not granted to anyone.
 */
create function public.competition_standings(p_id uuid)
returns table (team_id uuid, learner_id uuid, user_id uuid, bracket text, place int)
language sql stable security definer
set search_path = ''
as $$
  with results as (
    select e.team_id, e.learner_id, e.user_id, e.status, e.score, e.time_ms, e.saved_at
      from public.competition_entries e
     where e.competition_id = p_id
    union all
    select r.team_id, null::uuid, null::uuid, r.status, r.score, r.time_ms, r.judged_at
      from public.judged_runs(p_id) r
  ), best as (
    select distinct on (coalesce(r.team_id, r.learner_id, r.user_id)) r.*
      from results r
     order by coalesce(r.team_id, r.learner_id, r.user_id),
              (r.status = 'done') desc, r.score desc nulls last, r.time_ms, r.saved_at
  ), bracketed as (
    select b.*,
           case
             when b.team_id is not null then
               (select public.grade_bracket(max(l.grade)) from public.competition_team_members m
                  join public.learners l on l.id = m.learner_id where m.team_id = b.team_id)
             when b.learner_id is not null then
               (select public.grade_bracket(l.grade) from public.learners l where l.id = b.learner_id)
             when exists (select 1 from public.organisation_staff st where st.user_id = b.user_id)
               then 'teachers'
             else 'adults'
           end as bracket
      from best b
  )
  select x.team_id, x.learner_id, x.user_id, x.bracket,
         (row_number() over (
            partition by x.bracket
            order by (x.status = 'done') desc, x.score desc nulls last, x.time_ms, x.saved_at
          ))::int
    from bracketed x
$$;

/** Confirms the results and awards the certificates (CP-11, CP-12). Audited. */
create function public.confirm_competition_results(p_id uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_count int;
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser (or a competition manager, for official competitions) confirms results'
      using errcode = '42501';
  end if;
  select * into c from public.competitions where id = p_id for update;
  if c.status <> 'open' or now() <= c.closes_at then
    raise exception 'results are confirmed after the competition closes' using errcode = '22023';
  end if;
  if c.results_confirmed_at is not null then
    raise exception 'these results are already confirmed' using errcode = '22023';
  end if;
  if exists (select 1 from public.judged_runs(p_id) r where r.flagged) then
    raise exception 'a judged run is waiting for the head judge' using errcode = '22023';
  end if;
  if exists (select 1 from public.competition_appeals a
              where a.competition_id = p_id and a.outcome is null) then
    raise exception 'an appeal is waiting for a decision' using errcode = '22023';
  end if;
  delete from public.competition_awards where competition_id = p_id;
  insert into public.competition_awards
    (competition_id, learner_id, place, bracket, team_name, team_nicknames)
  select p_id, coalesce(m.learner_id, s.learner_id),
         case when s.place <= 3 then s.place end, s.bracket,
         t.name,
         case when s.team_id is not null then
           (select array_agg(l.nickname order by l.nickname)
              from public.competition_team_members tm
              join public.learners l on l.id = tm.learner_id
             where tm.team_id = s.team_id) end
    from public.competition_standings(p_id) s
    left join public.competition_teams t on t.id = s.team_id
    left join public.competition_team_members m on m.team_id = s.team_id
   where coalesce(m.learner_id, s.learner_id) is not null;
  get diagnostics v_count = row_count;
  update public.competitions
     set results_confirmed_at = now(), results_confirmed_by = public.current_adult()
   where id = p_id;
  perform public.write_audit('competitions.results_confirmed', 'competition:' || p_id, null,
    jsonb_build_object('awards', v_count), null);
  return v_count;
end
$$;

/** Reopens confirmed results (a mistake found): the certificates' codes are revoked. Audited. */
create function public.reopen_competition_results(p_id uuid, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_id) then
    raise exception 'only the organiser (or a competition manager) can reopen results'
      using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'say why the results are reopened' using errcode = '22023';
  end if;
  update public.certificate_codes set revoked_at = now()
   where revoked_at is null and competition_award_id in (
     select id from public.competition_awards where competition_id = p_id);
  update public.competition_awards set revoked_at = now()
   where competition_id = p_id and revoked_at is null;
  update public.competitions set results_confirmed_at = null, results_confirmed_by = null
   where id = p_id;
  perform public.write_audit('competitions.results_reopened', 'competition:' || p_id, null,
    jsonb_build_object('reason', btrim(p_reason)), null);
end
$$;

/** Where a competition's results stand, for those who confirm them. */
create function public.competition_results_state(p_id uuid)
returns table (closed boolean, confirmed_at timestamptz, flagged int, appeals_waiting int,
  awards int)
language sql stable security definer
set search_path = ''
as $$
  select now() > c.closes_at, c.results_confirmed_at,
         (select count(*)::int from public.judged_runs(p_id) r where r.flagged),
         (select count(*)::int from public.competition_appeals a
           where a.competition_id = p_id and a.outcome is null),
         (select count(*)::int from public.competition_awards a
           where a.competition_id = p_id and a.revoked_at is null)
    from public.competitions c
   where c.id = p_id and public.confirms_results(p_id)
$$;

-- --- Appeals (CP-13) ----------------------------------------------------------------------------

/** A teacher or coach's entrants in a competition (teams from their classes, or learners). */
create function public.my_class_entrants(p_id uuid)
returns table (class_id uuid, class_name text, team_id uuid, learner_id uuid, name text)
language sql stable security definer
set search_path = ''
as $$
  select distinct k.id, k.name, t.id, null::uuid, t.name
    from public.competition_teams t
    join public.classes k on k.id = t.class_id
   where t.competition_id = p_id and public.is_class_staff(t.class_id)
     and (exists (select 1 from public.competition_entries e where e.team_id = t.id)
          or exists (select 1 from public.competition_scores s where s.team_id = t.id))
  union
  select distinct k.id, k.name, null::uuid, l.id, l.nickname
    from public.competition_entries e
    join public.learners l on l.id = e.learner_id
    join public.class_learners cl on cl.learner_id = l.id
    join public.classes k on k.id = cl.class_id
   where e.competition_id = p_id and e.team_id is null and public.is_class_staff(k.id)
$$;

/** Competitions with entrants from the caller's classes (results, appeals and certificates). */
create function public.my_class_competitions()
returns table (id uuid, name text, closes_at timestamptz, appeals_until timestamptz,
  confirmed boolean, class_id uuid, class_name text, entrants jsonb)
language sql stable security definer
set search_path = ''
as $$
  select c.id, c.name, c.closes_at, c.closes_at + interval '3 days',
         c.results_confirmed_at is not null, x.class_id, x.class_name,
         jsonb_agg(jsonb_build_object('team', x.team_id, 'learner', x.learner_id, 'name', x.name)
                   order by x.name)
    from public.competitions c
    cross join lateral public.my_class_entrants(c.id) x
   where c.status = 'open' and c.closes_at > now() - interval '1 year'
   group by c.id, x.class_id, x.class_name
   order by c.closes_at desc
   limit 50
$$;

/** A teacher or coach appeals for an entrant from their class, until 3 days after the close. */
create function public.lodge_competition_appeal(
  p_id uuid, p_team uuid, p_learner uuid, p_reason text
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
  v_id uuid;
begin
  select * into c from public.competitions where id = p_id;
  if not found then
    raise exception 'no such competition' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.my_class_entrants(p_id) x
                  where x.team_id is not distinct from p_team
                    and x.learner_id is not distinct from p_learner) then
    raise exception 'appeal for an entrant from your own class' using errcode = '42501';
  end if;
  if now() > c.closes_at + interval '3 days' then
    raise exception 'appeals close 3 days after the competition' using errcode = '22023';
  end if;
  if c.results_confirmed_at is not null then
    raise exception 'these results are confirmed: ask the organiser to reopen them'
      using errcode = '22023';
  end if;
  begin
    insert into public.competition_appeals (competition_id, team_id, learner_id, reason, lodged_by)
    values (p_id, p_team, p_learner, btrim(p_reason), public.current_adult())
    returning id into v_id;
  exception when unique_violation then
    raise exception 'an appeal for this entrant is already waiting' using errcode = '22023';
  end;
  perform public.write_audit('competitions.appeal_lodged', 'competition:' || p_id, null,
    jsonb_build_object('appeal', v_id), null);
  return v_id;
end
$$;

/** The organiser (or a competition manager) decides an appeal; the outcome is recorded. */
create function public.decide_competition_appeal(p_appeal uuid, p_outcome text, p_decision text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare v_comp uuid;
begin
  select competition_id into v_comp from public.competition_appeals where id = p_appeal;
  if v_comp is null or not public.confirms_results(v_comp) then
    raise exception 'only the organiser (or a competition manager) decides appeals'
      using errcode = '42501';
  end if;
  update public.competition_appeals
     set outcome = p_outcome, decision = btrim(p_decision), decided_by = public.current_adult(),
         decided_at = now()
   where id = p_appeal and outcome is null;
  if not found then
    raise exception 'this appeal is already decided' using errcode = '22023';
  end if;
  perform public.write_audit('competitions.appeal_' || p_outcome, 'competition:' || v_comp, null,
    jsonb_build_object('appeal', p_appeal), null);
end
$$;

/** Appeals for a competition: every one for its organisers, the caller's own for teachers. */
create function public.competition_appeals_list(p_id uuid)
returns table (id uuid, entrant text, reason text, lodged_at timestamptz, outcome text,
  decision text, decided_at timestamptz, mine boolean)
language sql stable security definer
set search_path = ''
as $$
  select a.id, coalesce(t.name, l.nickname), a.reason, a.lodged_at, a.outcome, a.decision,
         a.decided_at, a.lodged_by = public.current_adult()
    from public.competition_appeals a
    left join public.competition_teams t on t.id = a.team_id
    left join public.learners l on l.id = a.learner_id
   where a.competition_id = p_id
     and (public.confirms_results(p_id) or a.lodged_by = public.current_adult())
   order by a.outcome nulls first, a.lodged_at
$$;

-- --- Certificates (CP-12) -----------------------------------------------------------------------

/**
 * What the certificate service may draw (service role): one award for the learner's parent or
 * guardian or a teacher of their class, or a class's awards for its teachers. With consents a
 * and c, like badge certificates; the encrypted name only with consent b.
 */
create function public.competition_certificates_for(p_by uuid, p_award uuid default null,
  p_competition uuid default null, p_class uuid default null)
returns table (award_id uuid, learner_id uuid, competition text, place smallint, bracket text,
  team_name text, team_nicknames text[], awarded_at timestamptz, code text,
  certificate_name bytea, key_version int, language text, official boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if (p_award is null) = (p_class is null or p_competition is null) then
    raise exception 'ask for one award, or one competition and class' using errcode = '22023';
  end if;
  if p_class is not null and not exists (
       select 1 from public.class_staff where class_id = p_class and user_id = p_by) then
    raise exception 'only the class''s teachers and coaches can print its certificates'
      using errcode = '42501';
  end if;
  return query
    select a.id, l.id, c.name, a.place, a.bracket, a.team_name, a.team_nicknames, a.awarded_at,
           (select x.code from public.certificate_codes x
             where x.competition_award_id = a.id and x.revoked_at is null
             order by x.issued_on desc limit 1),
           case when public.has_consent(l.id, 'name') then l.certificate_name end,
           case when public.has_consent(l.id, 'name') then l.certificate_name_key_version end,
           l.language, c.official
      from public.competition_awards a
      join public.competitions c on c.id = a.competition_id
      join public.learners l on l.id = a.learner_id
     where a.revoked_at is null and c.results_confirmed_at is not null
       and public.has_consent(l.id, 'record')
       and (
         (p_award is not null and a.id = p_award and (
            exists (select 1 from public.learner_guardians g
                     where g.learner_id = l.id and g.user_id = p_by)
            or exists (select 1 from public.class_learners cl
                         join public.class_staff s on s.class_id = cl.class_id
                        where cl.learner_id = l.id and s.user_id = p_by
                          and public.has_consent(l.id, 'class', cl.class_id))))
         or (p_class is not null and a.competition_id = p_competition
             and exists (select 1 from public.class_learners cl
                          where cl.class_id = p_class and cl.learner_id = l.id)
             and public.has_consent(l.id, 'class', p_class))
       )
     order by a.place nulls last, lower(l.nickname);
end
$$;

/** The certificate service records a competition certificate's code (service role). */
create function public.issue_competition_code(p_award uuid, p_label text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_name text;
  v_place smallint;
begin
  select c.name, a.place into v_name, v_place
    from public.competition_awards a join public.competitions c on c.id = a.competition_id
   where a.id = p_award and a.revoked_at is null;
  if v_name is null then
    raise exception 'no such award, or it was taken back' using errcode = 'P0002';
  end if;
  loop
    v_code := 'RFA-';
    for i in 1..6 loop
      if i = 5 then v_code := v_code || '-'; end if;
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.certificate_codes where code = v_code);
  end loop;
  insert into public.certificate_codes
    (code, competition_award_id, competition, place, issued_by_label)
  values (v_code, p_award, v_name, v_place, p_label);
  return v_code;
end
$$;

/** A parent's children's competition certificates (to print one). */
create function public.my_children_competition_awards()
returns table (id uuid, learner_id uuid, competition text, place smallint, awarded_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select a.id, a.learner_id, c.name, a.place, a.awarded_at
    from public.competition_awards a
    join public.competitions c on c.id = a.competition_id
   where a.revoked_at is null and c.results_confirmed_at is not null
     and public.is_guardian(a.learner_id)
   order by a.awarded_at desc
$$;

-- Anyone can check a code: the badge, course or competition and place, the date and the issuer;
-- never a name.
drop function public.verify_certificate(text);
create function public.verify_certificate(p_code text)
returns table (badge_id text, course_id text, competition text, place smallint, issued_on date,
  issued_by_label text, valid boolean)
language sql stable security definer
set search_path = ''
as $$
  select badge_id, course_id, competition, place, issued_on, issued_by_label, revoked_at is null
    from public.certificate_codes where code = upper(btrim(p_code))
$$;

revoke all on function public.confirms_results(uuid), public.competition_standings(uuid),
  public.competition_results_state(uuid),
  public.confirm_competition_results(uuid), public.reopen_competition_results(uuid, text),
  public.my_class_entrants(uuid), public.my_class_competitions(),
  public.lodge_competition_appeal(uuid, uuid, uuid, text),
  public.decide_competition_appeal(uuid, text, text), public.competition_appeals_list(uuid),
  public.competition_certificates_for(uuid, uuid, uuid, uuid),
  public.issue_competition_code(uuid, text), public.my_children_competition_awards(),
  public.verify_certificate(text)
  from public, anon, authenticated;
grant execute on function public.verify_certificate(text) to anon, authenticated, service_role;
grant execute on function public.confirm_competition_results(uuid),
  public.competition_results_state(uuid),
  public.reopen_competition_results(uuid, text), public.my_class_competitions(),
  public.lodge_competition_appeal(uuid, uuid, uuid, text),
  public.decide_competition_appeal(uuid, text, text), public.competition_appeals_list(uuid),
  public.my_children_competition_awards()
  to authenticated;
grant execute on function public.competition_certificates_for(uuid, uuid, uuid, uuid),
  public.issue_competition_code(uuid, text)
  to service_role;
