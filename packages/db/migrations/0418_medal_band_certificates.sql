-- Event builder EV-SF-b3 (docs/specs/event-builder.md EV-87, EV-88): each project's medal band on
-- its certificates.
--
-- A learner's competition certificate (competitions CPT-5, migration 0055) now carries the medal
-- band of their team's project: the band the project's final mark reaches (stand_final, migration
-- 0412: the judges' weighted average or the head judge's moderated mark) on the event's bands
-- (medal_band, migration 0411). Only once the exhibition's results are published, only while the
-- medal bands module is on and bands are set, and only for a project a judge has scored. The
-- band is written on the certificate's code when the code is issued, so checking a code shows the
-- band that was printed; reopening the results takes the codes back as before. A special award's
-- certificate (CP-27) is for the award, so it carries no band.
-- Threat notes:
--   * The band is the only thing added: never the mark, so bands only (migration 0411) still
--     keeps the marks to the organiser. Who may print or see a certificate is unchanged.
--   * Checking a code (anyone) shows the band stored with the code, no names, as before.

alter table public.certificate_codes
  add column medal_band text check (medal_band in ('gold', 'silver', 'bronze', 'commended'));

/**
 * The medal band on a competition award's certificate: the band of the project (stand) of the
 * learner's team in that event, once the exhibition's results are published; null otherwise.
 */
create function public.award_medal_band(p_award uuid) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_learner uuid;
  v_final numeric;
begin
  select a.competition_id, a.learner_id into v_comp, v_learner
    from public.competition_awards a
    join public.competitions c on c.id = a.competition_id
   where a.id = p_award and a.revoked_at is null and c.stand_results_at is not null;
  if v_comp is null then return null; end if;
  select f.final into v_final
    from public.event_stands s
    join public.competition_teams t on t.id = s.team_id and t.competition_id = v_comp
    join public.competition_team_members m on m.team_id = t.id and m.learner_id = v_learner
    join public.stand_final(v_comp) f on f.stand_id = s.id
   where s.competition_id = v_comp and f.final is not null
   order by f.final desc
   limit 1;
  if v_final is null then return null; end if;
  return public.medal_band(v_comp, v_final);
end
$$;

create or replace function public.issue_competition_code(p_award uuid, p_label text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_name text;
  v_place smallint;
  v_kind text;
  v_award text;
begin
  select c.name, a.place, a.award_kind, a.award_name into v_name, v_place, v_kind, v_award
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
    (code, competition_award_id, competition, place, award_kind, award_name, issued_by_label,
     medal_band)
  values (v_code, p_award, v_name, v_place, v_kind, v_award, p_label,
          case when v_kind is null then public.award_medal_band(p_award) end);
  return v_code;
end
$$;

drop function public.competition_certificates_for(uuid, uuid, uuid, uuid);
create function public.competition_certificates_for(p_by uuid, p_award uuid default null,
  p_competition uuid default null, p_class uuid default null)
returns table (award_id uuid, learner_id uuid, competition text, place smallint, bracket text,
  team_name text, team_nicknames text[], awarded_at timestamptz, code text,
  certificate_name bytea, key_version int, language text, official boolean, award_kind text,
  award_name text, medal_band text)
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
    select q.id, q.learner, q.name, q.place, q.bracket, q.team_name, q.team_nicknames,
           q.awarded_at, q.code, q.certificate_name, q.key_version, q.language, q.official,
           q.award_kind, q.award_name,
           -- The band stored with the code once there is one (what verifying shows), else now's.
           case when q.award_kind is not null then null
                when q.code is not null then q.code_band
                else public.award_medal_band(q.id) end
      from (
        select a.id, l.id as learner, c.name, a.place, a.bracket, a.team_name, a.team_nicknames,
               a.awarded_at, x.code, x.medal_band as code_band,
               case when public.has_consent(l.id, 'name') then l.certificate_name end
                 as certificate_name,
               case when public.has_consent(l.id, 'name') then l.certificate_name_key_version end
                 as key_version,
               l.language, c.official, a.award_kind, a.award_name, l.nickname
          from public.competition_awards a
          join public.competitions c on c.id = a.competition_id
          join public.learners l on l.id = a.learner_id
          left join lateral (
            select y.code, y.medal_band from public.certificate_codes y
             where y.competition_award_id = a.id and y.revoked_at is null
             order by y.issued_on desc limit 1) x on true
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
      ) q
     order by q.award_kind nulls first, q.place nulls last, lower(q.nickname);
end
$$;

drop function public.my_children_competition_awards();
create function public.my_children_competition_awards()
returns table (id uuid, learner_id uuid, competition text, place smallint, awarded_at timestamptz,
  award_kind text, award_name text, medal_band text)
language sql stable security definer
set search_path = ''
as $$
  select a.id, a.learner_id, c.name, a.place, a.awarded_at, a.award_kind, a.award_name,
         case when a.award_kind is null then public.award_medal_band(a.id) end
    from public.competition_awards a
    join public.competitions c on c.id = a.competition_id
   where a.revoked_at is null and c.results_confirmed_at is not null
     and public.is_guardian(a.learner_id)
   order by a.awarded_at desc, a.award_kind nulls first
$$;

drop function public.verify_certificate(text);
create function public.verify_certificate(p_code text)
returns table (badge_id text, course_id text, competition text, place smallint, award_kind text,
  award_name text, issued_on date, issued_by_label text, valid boolean, medal_band text)
language sql stable security definer
set search_path = ''
as $$
  select badge_id, course_id, competition, place, award_kind, award_name, issued_on,
         issued_by_label, revoked_at is null, case when award_kind is null then medal_band end
    from public.certificate_codes where code = upper(btrim(p_code))
$$;

revoke all on function public.award_medal_band(uuid),
  public.competition_certificates_for(uuid, uuid, uuid, uuid),
  public.my_children_competition_awards(), public.verify_certificate(text)
  from public, anon, authenticated;
grant execute on function public.my_children_competition_awards() to authenticated;
grant execute on function public.verify_certificate(text) to anon, authenticated, service_role;
grant execute on function public.competition_certificates_for(uuid, uuid, uuid, uuid),
  public.award_medal_band(uuid) to service_role;
