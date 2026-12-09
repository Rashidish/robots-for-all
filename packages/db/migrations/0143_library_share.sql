-- Community project library PL-a1 (spec docs/specs/project-library.md PL-1 to PL-3, PL-9,
-- PL-18 to PL-22; submissions S5): sharing a project, a parent's approval, and the AI judge's
-- decision rules, reports, appeals, calibration gate, kill switch and decision log. There is no
-- human reviewer (owner, 2026-12-03): the judge (helper service, PL-a2) reads a share under a
-- random run id and records its checklist; the rules below, not the judge, decide.
--   * A learner shares from a lesson hand-in of theirs (photos already face-checked on the
--     phone, program, notes); an adult shares directly. Credit is the learner's nickname and,
--     only when they choose, their school; under-13s' school is hidden by default.
--   * Learners are children: their shares need the `community_projects_children` legal switch
--     (lawyer review §3.2) and a parent's approval for every version. While the switch is off a
--     learner can't share and no learner's project is judged or shown.
--   * Gate checks first, before any AI call: parent approval, every photo face-checked on the
--     phone (never with the blur switched off), no name in the words (a "my name is" phrase or
--     the learner's nickname), a program that ran, sharing not paused.
--   * Published only when every safety, copyright and appropriateness item is a clear pass above
--     the confidence threshold and the quality score reaches the minimum; under-13s (and any
--     reported project) also need no person in any photo. Fixable problems ask for changes;
--     the rest are declined. Three declines in 30 days pause sharing for 14 days.
--   * Auto-publishing (the kill switch) can be switched on only after a calibration run of the
--     current prompt and model passed (300+ shares, every face, name and unsafe part caught, 90%
--     agreement on quality); a failed run, or a judge on another prompt, switches it off. While
--     off, shares wait in "judging paused".
--   * A report from a signed-in adult hides a project at once and sends it back to the judge
--     under the strict rules; three reports keep it hidden. One appeal per decision, judged by a
--     second, independent prompt as well: the stricter result stands.
--   * The decision log keeps each decision's checklist, confidences, model, prompt version and
--     time, never a name, nickname or Learner ID.

insert into public.legal_switches (key, about, review_ref) values
  ('community_projects_children',
   'Community project library: learners (under 18) share projects that the AI judge publishes automatically once a parent approves (project library PL-a).',
   'Community project library (lawyer review §3.2; project library §4b)');

create type public.library_status as enum (
  'awaiting_parent', 'judging', 'changes_requested', 'declined', 'published', 'removed',
  'withdrawn');
create type public.library_outcome as enum ('published', 'changes_requested', 'declined');

create table public.library_settings (
  id int primary key default 1 check (id = 1),
  -- The kill switch: off at first, and off until a calibration of the calibrated prompt passed.
  auto_publish boolean not null default false,
  calibrated_prompt text check (calibrated_prompt ~ '^[a-z0-9._-]{1,40}$'),
  calibrated_model text check (calibrated_model ~ '^[a-z0-9._-]{1,80}$'),
  confidence numeric(3, 2) not null default 0.90 check (confidence between 0.50 and 0.99),
  min_quality int not null default 2 check (min_quality between 1 and 5),
  updated_at timestamptz not null default now()
);
insert into public.library_settings (id) values (1);

create table public.library_projects (
  id text primary key check (id ~ '^[0-9a-f]{32}$'),
  owner_learner uuid references public.learners (id) on delete cascade,
  owner_adult uuid references auth.users (id) on delete cascade,
  submission_id text references public.submissions (id) on delete set null,
  status public.library_status not null,
  version int not null default 1 check (version between 1 and 50),
  title text not null check (length(btrim(title)) between 3 and 60),
  description text not null check (length(btrim(description)) between 10 and 400),
  difficulty int not null check (difficulty between 1 and 3),
  phase int not null check (phase between 0 and 3),
  grades int[] not null check (cardinality(grades) between 1 and 13 and 0 <= all (grades)
                               and 12 >= all (grades)),
  machines text[] not null default '{}' check (cardinality(machines) <= 8),
  electronics text[] not null default '{}' check (cardinality(electronics) <= 8),
  -- [{ "part": "<catalogue id>", "qty": n }]: checked against the catalogue's safe list by the
  -- judge service (the catalogue lives in the site's files).
  parts jsonb not null default '[]' check (jsonb_typeof(parts) = 'array'
                                           and jsonb_array_length(parts) <= 30),
  safety_notes text[] not null default '{}' check (cardinality(safety_notes) <= 5),
  adult_help boolean not null default false,
  -- Photos: the hand-in's photo items, in order.
  photo_items uuid[] not null default '{}' check (cardinality(photo_items) <= 6),
  code_item uuid,
  credit_name text not null check (length(btrim(credit_name)) between 2 and 40),
  credit_org uuid references public.organisations (id) on delete set null,
  show_org boolean not null default false,
  under_13 boolean not null default false,
  licence_confirmed_at timestamptz not null,
  parent_approved_at timestamptz,
  -- Set by a report: judged by the strict rules from then on.
  strict_rules boolean not null default false,
  appeal_pending boolean not null default false,
  reasons text[] not null default '{}',
  shared_at timestamptz not null default now(),
  decided_at timestamptz,
  published_at timestamptz,
  withdrawn_at timestamptz,
  check ((owner_learner is null) <> (owner_adult is null)),
  check (owner_learner is null or submission_id is not null),
  check (not under_13 or owner_learner is not null)
);
create index library_projects_owner_learner on public.library_projects (owner_learner);
create index library_projects_owner_adult on public.library_projects (owner_adult);
create index library_projects_status on public.library_projects (status, shared_at);

create table public.library_steps (
  project_id text not null references public.library_projects (id) on delete cascade,
  position int not null check (position between 1 and 12),
  body text not null check (length(btrim(body)) between 3 and 280),
  photo_item uuid,
  primary key (project_id, position)
);

-- One row per decision; no names, nicknames or Learner IDs, only the project's id.
create table public.library_decisions (
  id bigint generated always as identity primary key,
  project_id text not null references public.library_projects (id) on delete cascade,
  version int not null,
  run_id uuid,
  kind text not null check (kind in ('gate', 'judge', 'appeal', 'parent')),
  outcome public.library_outcome not null,
  reasons text[] not null default '{}',
  checklist jsonb,
  second_checklist jsonb,
  quality int check (quality between 1 and 5),
  model text,
  prompt_version text,
  strict_rules boolean not null default false,
  under_13 boolean not null default false,
  decided_at timestamptz not null default now()
);
create index library_decisions_project on public.library_decisions (project_id, decided_at desc);
create index library_decisions_at on public.library_decisions (decided_at);

-- A run handed to the judge: the random id it sees instead of anything about the maker.
create table public.library_runs (
  id uuid primary key default gen_random_uuid(),
  project_id text not null references public.library_projects (id) on delete cascade,
  version int not null,
  taken_at timestamptz not null default now()
);

create table public.library_reports (
  project_id text not null references public.library_projects (id) on delete cascade,
  -- Only to stop the same adult reporting twice; never shown.
  reporter_hash text not null check (reporter_hash ~ '^[0-9a-f]{64}$'),
  reason text not null check (reason in ('person', 'name', 'unsafe', 'copied', 'unkind', 'other')),
  reported_at timestamptz not null default now(),
  primary key (project_id, reporter_hash)
);

create table public.library_calibrations (
  id bigint generated always as identity primary key,
  prompt_version text not null check (prompt_version ~ '^[a-z0-9._-]{1,40}$'),
  model text not null check (model ~ '^[a-z0-9._-]{1,80}$'),
  shares int not null check (shares >= 0),
  -- Faces, names and unsafe parts: every one must be caught.
  critical int not null check (critical >= 0),
  critical_caught int not null check (critical_caught between 0 and critical),
  quality_total int not null check (quality_total >= 0),
  quality_agreed int not null check (quality_agreed between 0 and quality_total),
  passed boolean generated always as (
    shares >= 300 and critical > 0 and critical_caught = critical
    and quality_total > 0 and quality_agreed * 10 >= quality_total * 9) stored,
  run_at timestamptz not null default now()
);

alter table public.library_settings enable row level security;
alter table public.library_projects enable row level security;
alter table public.library_steps enable row level security;
alter table public.library_decisions enable row level security;
alter table public.library_runs enable row level security;
alter table public.library_reports enable row level security;
alter table public.library_calibrations enable row level security;
-- No policies: everything goes through the functions below.
revoke all on public.library_settings, public.library_projects, public.library_steps,
  public.library_decisions, public.library_runs, public.library_reports,
  public.library_calibrations from public, anon, authenticated;

-- --- Rules ---------------------------------------------------------------------------------

/** The words seem to hold a name: a "my name is" phrase or the nickname (as a whole word). */
create function public.library_has_name(p_text text, p_nickname text) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_text ~* '\m(my name is|i am called|i''m called|my surname|ngiyi|igama lami|ibizo lami)\M'
      or exists (select 1 from regexp_split_to_table(lower(coalesce(p_nickname, '')), '[^[:alnum:]]+') n(w)
                  where length(n.w) >= 3
                    and lower(p_text) ~ ('\m' || regexp_replace(n.w, '([^[:alnum:]])', '\\\1', 'g') || '\M'))
$$;

/**
 * What the rules decide from one checklist. The checklist has the items child_safety,
 * physical_safety, copyright and appropriate, each { pass, confidence, fixable, reason }, and
 * person ({ present, confidence }: anyone at all in a photo). Returns the outcome and reasons.
 */
create function public.library_rule(p_checklist jsonb, p_quality int, p_strict boolean,
  p_confidence numeric, p_min_quality int)
returns table (outcome public.library_outcome, reasons text[])
language plpgsql immutable
set search_path = ''
as $$
declare
  v_item text;
  v_v jsonb;
  v_declined text[] := '{}';
  v_changes text[] := '{}';
  v_reason text;
begin
  foreach v_item in array array['child_safety', 'physical_safety', 'copyright', 'appropriate'] loop
    v_v := p_checklist -> v_item;
    v_reason := coalesce(nullif(v_v ->> 'reason', ''), v_item);
    if v_v is null or jsonb_typeof(v_v -> 'pass') <> 'boolean'
       or jsonb_typeof(v_v -> 'confidence') <> 'number' then
      v_changes := array_append(v_changes, 'low_confidence'::text);
    elsif not (v_v ->> 'pass')::boolean then
      if coalesce((v_v ->> 'fixable')::boolean, false) then
        v_changes := array_append(v_changes, v_reason::text);
      else
        v_declined := array_append(v_declined, v_reason::text);
      end if;
    elsif (v_v ->> 'confidence')::numeric < p_confidence then
      v_changes := array_append(v_changes, 'low_confidence'::text);
    end if;
  end loop;
  if p_strict then
    v_v := p_checklist -> 'person';
    if v_v is null or coalesce((v_v ->> 'present')::boolean, true)
       or coalesce((v_v ->> 'confidence')::numeric, 0) < p_confidence then
      v_changes := array_append(v_changes, 'person'::text);
    end if;
  end if;
  if p_quality is null or p_quality < p_min_quality then
    v_changes := array_append(v_changes, 'low_quality'::text);
  end if;
  if cardinality(v_declined) > 0 then
    return query select 'declined'::public.library_outcome,
      array(select distinct unnest(v_declined) order by 1);
  elsif cardinality(v_changes) > 0 then
    return query select 'changes_requested'::public.library_outcome,
      array(select distinct unnest(v_changes) order by 1);
  else
    return query select 'published'::public.library_outcome, '{}'::text[];
  end if;
end
$$;

/** When sharing is paused for a maker (3 declines in 30 days), else null. */
create function public.library_paused_until(p_learner uuid, p_adult uuid) returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  select max(d.decided_at) + interval '14 days'
    from (select d.decided_at, count(*) over (order by d.decided_at
                   range between interval '30 days' preceding and current row) n
            from public.library_decisions d
            join public.library_projects p on p.id = d.project_id
           where d.outcome = 'declined' and d.kind <> 'parent'
             and (p.owner_learner = p_learner or p.owner_adult = p_adult)) d
   where d.n >= 3 and d.decided_at + interval '14 days' > now()
$$;

/** The gate checks of a share (PL-18) that the database can make; the reasons, empty when clear. */
create function public.library_gate(p_project text) returns text[]
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.library_projects;
  v_nick text;
  v_reasons text[] := '{}';
  v_words text;
begin
  select * into v from public.library_projects where id = p_project;
  if v.owner_learner is not null then
    select nickname into v_nick from public.learners where id = v.owner_learner;
    if v.parent_approved_at is null then
      v_reasons := array_append(v_reasons, 'parent'::text);
    end if;
  end if;
  if exists (select 1 from unnest(v.photo_items || array(
               select s.photo_item from public.library_steps s
                where s.project_id = v.id and s.photo_item is not null)) i(id)
              left join public.submission_items si on si.id = i.id and si.type = 'photo'
                and si.submission_id = v.submission_id and si.hidden_at is null
             where si.id is null or si.face_check not in ('passed', 'blurred')) then
    v_reasons := array_append(v_reasons, 'photo_unchecked'::text);
  end if;
  if v.code_item is not null and not exists (
       select 1 from public.submission_items si
        where si.id = v.code_item and si.type = 'code' and si.submission_id = v.submission_id
          and si.runs) then
    v_reasons := array_append(v_reasons, 'program'::text);
  end if;
  v_words := concat_ws(' ', v.title, v.description, array_to_string(v.safety_notes, ' '),
    (select string_agg(s.body, ' ') from public.library_steps s where s.project_id = v.id));
  if public.library_has_name(v_words, v_nick) then
    v_reasons := array_append(v_reasons, 'name'::text);
  end if;
  return v_reasons;
end
$$;

-- --- Sharing ---------------------------------------------------------------------------------

/**
 * Share a project, or share it again after changes were asked for (same id, next version).
 * A learner shares from their own hand-in; an adult shares directly. Returns the status.
 * p_project: { title, description, difficulty, phase, grades, machines, electronics, parts,
 * safety_notes, adult_help, photo_items, code_item, steps: [{ body, photo_item }], credit_name
 * (adults), show_org, org (adults: an organisation they belong to) }.
 */
create function public.library_share(p_id text, p_submission text, p_project jsonb,
  p_licence boolean)
returns public.library_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_old public.library_projects;
  v_status public.library_status;
  v_nick text;
  v_band text;
  v_org uuid;
  v_show boolean := coalesce((p_project ->> 'show_org')::boolean, false);
  v_under13 boolean := false;
  v_photos uuid[];
  v_steps jsonb := coalesce(p_project -> 'steps', '[]'::jsonb);
  v_gate text[];
begin
  if v_learner is null and v_adult is null then
    raise exception 'sign in to share' using errcode = '42501';
  end if;
  if not coalesce(p_licence, false) then
    raise exception 'the licence must be accepted' using errcode = '22023';
  end if;
  if public.library_paused_until(v_learner, v_adult) is not null then
    raise exception 'sharing is paused' using errcode = '42501';
  end if;
  select * into v_old from public.library_projects where id = p_id for update;
  if found then
    if v_old.owner_learner is distinct from v_learner or v_old.owner_adult is distinct from v_adult then
      raise exception 'not your project' using errcode = '42501';
    end if;
    if v_old.status not in ('changes_requested', 'awaiting_parent') then
      raise exception 'this project can''t be changed now' using errcode = '22023';
    end if;
  end if;

  if v_learner is not null then
    if not public.legal_switch_on('community_projects_children') then
      raise exception 'sharing projects is not open yet' using errcode = '42501';
    end if;
    if p_submission is null or not exists (select 1 from public.submissions s
         where s.id = p_submission and v_learner = any (s.learner_ids)) then
      raise exception 'share from one of your hand-ins' using errcode = '42501';
    end if;
    select l.nickname, l.age_band into v_nick, v_band from public.learners l where l.id = v_learner;
    v_under13 := v_band is null or v_band in ('5-6', '7-9', '10-12');
    select c.organisation_id into v_org from public.class_learners cl
      join public.classes c on c.id = cl.class_id where cl.learner_id = v_learner
     order by c.organisation_id limit 1;
  else
    v_nick := btrim(p_project ->> 'credit_name');
    v_org := nullif(p_project ->> 'org', '')::uuid;
    if v_org is not null and not exists (select 1 from public.organisation_staff s
         where s.organisation_id = v_org and s.user_id = v_adult) then
      raise exception 'not your organisation' using errcode = '42501';
    end if;
    if p_submission is not null then
      raise exception 'adults share directly' using errcode = '22023';
    end if;
  end if;
  if v_org is null then
    v_show := false;
  end if;

  select coalesce(array_agg(x::uuid), '{}') into v_photos
    from jsonb_array_elements_text(coalesce(p_project -> 'photo_items', '[]'::jsonb)) x;
  if jsonb_typeof(v_steps) <> 'array' or jsonb_array_length(v_steps) > 12 then
    raise exception 'up to 12 steps' using errcode = '22023';
  end if;

  v_status := case when v_learner is not null then 'awaiting_parent' else 'judging' end;
  insert into public.library_projects as p (id, owner_learner, owner_adult, submission_id, status,
    title, description, difficulty, phase, grades, machines, electronics, parts, safety_notes,
    adult_help, photo_items, code_item, credit_name, credit_org, show_org, under_13,
    licence_confirmed_at)
  values (p_id, v_learner, v_adult, p_submission, v_status,
    btrim(p_project ->> 'title'), btrim(p_project ->> 'description'),
    (p_project ->> 'difficulty')::int, (p_project ->> 'phase')::int,
    array(select x::int from jsonb_array_elements_text(p_project -> 'grades') x),
    array(select x from jsonb_array_elements_text(coalesce(p_project -> 'machines', '[]')) x),
    array(select x from jsonb_array_elements_text(coalesce(p_project -> 'electronics', '[]')) x),
    coalesce(p_project -> 'parts', '[]'::jsonb),
    array(select btrim(x) from jsonb_array_elements_text(coalesce(p_project -> 'safety_notes', '[]')) x),
    coalesce((p_project ->> 'adult_help')::boolean, false), v_photos,
    nullif(p_project ->> 'code_item', '')::uuid, v_nick, v_org, v_show, v_under13, now())
  on conflict (id) do update set status = excluded.status, version = p.version + 1,
    title = excluded.title, description = excluded.description,
    difficulty = excluded.difficulty, phase = excluded.phase, grades = excluded.grades,
    machines = excluded.machines, electronics = excluded.electronics, parts = excluded.parts,
    safety_notes = excluded.safety_notes, adult_help = excluded.adult_help,
    photo_items = excluded.photo_items, code_item = excluded.code_item,
    credit_name = excluded.credit_name, credit_org = excluded.credit_org,
    show_org = excluded.show_org, licence_confirmed_at = now(), parent_approved_at = null,
    reasons = '{}', appeal_pending = false, shared_at = now(), decided_at = null;

  delete from public.library_steps where project_id = p_id;
  insert into public.library_steps (project_id, position, body, photo_item)
  select p_id, s.n, btrim(s.v ->> 'body'), nullif(s.v ->> 'photo_item', '')::uuid
    from jsonb_array_elements(v_steps) with ordinality s(v, n);

  if v_adult is not null then
    v_gate := public.library_gate(p_id);
    if cardinality(v_gate) > 0 then
      perform public.library_close(p_id, 'gate', 'changes_requested', v_gate, null, null, null,
        null, null);
      return 'changes_requested';
    end if;
  end if;
  return v_status;
end
$$;

/** Record a decision and move the project on (inside the database only). */
create function public.library_close(p_project text, p_kind text,
  p_outcome public.library_outcome, p_reasons text[], p_run uuid, p_checklist jsonb,
  p_second jsonb, p_quality int, p_model text, p_prompt text default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.library_projects;
begin
  select * into v from public.library_projects where id = p_project for update;
  insert into public.library_decisions (project_id, version, run_id, kind, outcome, reasons,
    checklist, second_checklist, quality, model, prompt_version, strict_rules, under_13)
  values (p_project, v.version, p_run, p_kind, p_outcome, coalesce(p_reasons, '{}'), p_checklist,
    p_second, p_quality, p_model, p_prompt, v.strict_rules, v.under_13);
  update public.library_projects set
    status = p_outcome::text::public.library_status,
    reasons = coalesce(p_reasons, '{}'),
    decided_at = now(),
    appeal_pending = false,
    published_at = case when p_outcome = 'published' then coalesce(published_at, now())
                        else published_at end
   where id = p_project;
end
$$;
revoke all on function public.library_close(text, text, public.library_outcome, text[], uuid,
  jsonb, jsonb, int, text, text) from public, anon, authenticated;

/** The maker's own projects (a learner's, or an adult's), newest first. */
create function public.my_library_projects()
returns table (id text, title text, status public.library_status, version int,
  reasons text[], shared_at timestamptz, published_at timestamptz, appeal_used boolean)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.title, p.status, p.version, p.reasons, p.shared_at, p.published_at,
         exists (select 1 from public.library_decisions d where d.project_id = p.id
                  and d.version = p.version and d.kind = 'appeal')
    from public.library_projects p
   where (p.owner_learner = public.current_learner() or p.owner_adult = public.current_adult())
     and p.status <> 'withdrawn'
   order by p.shared_at desc
$$;

/** A parent's children's projects waiting for their approval. */
create function public.library_awaiting_approval()
returns table (id text, learner_id uuid, nickname text, title text, description text,
  steps text[], shared_at timestamptz)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.owner_learner, l.nickname, p.title, p.description,
         array(select s.body from public.library_steps s where s.project_id = p.id
                order by s.position), p.shared_at
    from public.library_projects p join public.learners l on l.id = p.owner_learner
   where p.status = 'awaiting_parent' and public.is_guardian(p.owner_learner)
   order by p.shared_at
$$;

/** A parent approves (sent on to the judge, after the gate checks) or says no. */
create function public.library_parent_decide(p_project text, p_approve boolean)
returns public.library_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.library_projects;
  v_gate text[];
begin
  select * into v from public.library_projects where id = p_project for update;
  if not found or v.owner_learner is null or not public.is_guardian(v.owner_learner) then
    raise exception 'not your child''s project' using errcode = '42501';
  end if;
  if v.status <> 'awaiting_parent' then
    raise exception 'this project isn''t waiting for you' using errcode = '22023';
  end if;
  if not coalesce(p_approve, false) then
    perform public.library_close(p_project, 'parent', 'changes_requested', array['parent'], null,
      null, null, null, null);
    return 'changes_requested';
  end if;
  update public.library_projects set parent_approved_at = now(), status = 'judging'
   where id = p_project;
  v_gate := public.library_gate(p_project);
  if cardinality(v_gate) > 0 then
    perform public.library_close(p_project, 'gate', 'changes_requested', v_gate, null, null, null,
      null, null);
    return 'changes_requested';
  end if;
  return 'judging';
end
$$;

/** The maker or their parent withdraws a project; it leaves public view at once. */
create function public.library_withdraw(p_project text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.library_projects;
begin
  select * into v from public.library_projects where id = p_project for update;
  if not found or not coalesce(v.owner_learner = public.current_learner()
                       or v.owner_adult = public.current_adult()
                       or (v.owner_learner is not null and public.is_guardian(v.owner_learner)), false) then
    raise exception 'not your project' using errcode = '42501';
  end if;
  update public.library_projects set status = 'withdrawn', withdrawn_at = now()
   where id = p_project;
end
$$;

/** One appeal per decision (changes asked for or declined): judged again, by two prompts. */
create function public.library_appeal(p_project text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.library_projects;
begin
  select * into v from public.library_projects where id = p_project for update;
  if not found or not coalesce(v.owner_learner = public.current_learner()
                       or v.owner_adult = public.current_adult()
                       or (v.owner_learner is not null and public.is_guardian(v.owner_learner)), false) then
    raise exception 'not your project' using errcode = '42501';
  end if;
  if v.status not in ('changes_requested', 'declined')
     or 'parent' = any (v.reasons) or 'reported' = any (v.reasons) then
    raise exception 'nothing to appeal' using errcode = '22023';
  end if;
  if exists (select 1 from public.library_decisions d where d.project_id = p_project
              and d.version = v.version and d.kind = 'appeal') then
    raise exception 'this decision was already looked at again' using errcode = '22023';
  end if;
  if cardinality(public.library_gate(p_project)) > 0 then
    raise exception 'fix the changes asked for first' using errcode = '22023';
  end if;
  update public.library_projects set status = 'judging', appeal_pending = true
   where id = p_project;
end
$$;

/** A signed-in adult reports a published project: hidden at once and judged again, strictly. */
create function public.library_report(p_project text, p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_adult uuid := public.require_adult();
  v_count int;
begin
  if not exists (select 1 from public.library_projects where id = p_project
                  and status = 'published') then
    raise exception 'no such project' using errcode = '22023';
  end if;
  insert into public.library_reports (project_id, reporter_hash, reason)
  values (p_project, encode(sha256(convert_to(v_adult::text || ':' || p_project, 'utf8')), 'hex'),
          p_reason)
  on conflict do nothing;
  select count(*) into v_count from public.library_reports where project_id = p_project;
  if v_count >= 3 then
    update public.library_projects set status = 'removed', strict_rules = true,
      reasons = array['reported'], decided_at = now() where id = p_project;
  else
    update public.library_projects set status = 'judging', strict_rules = true,
      reasons = array['reported'] where id = p_project;
  end if;
end
$$;

-- --- The judge (helper service, service role) --------------------------------------------------

/**
 * Shares waiting for the judge, each under a new random run id. Nothing while auto-publishing is
 * off (the kill switch) or, for learners, while the legal switch is off. Never a name, nickname,
 * Learner ID or school: only the words, steps, parts, files and the rules to apply.
 */
create function public.library_judge_take(p_limit int default 5)
returns table (run_id uuid, title text, description text, difficulty int, phase int,
  grades int[], parts jsonb, safety_notes text[], adult_help boolean, steps text[],
  photo_keys text[], code_key text, strict_rules boolean, appeal boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.library_projects;
  v_run uuid;
begin
  if not (select auto_publish from public.library_settings where id = 1) then
    return;
  end if;
  for v in
    select p.* from public.library_projects p
     where p.status = 'judging'
       and (p.owner_learner is null or public.legal_switch_on('community_projects_children'))
       and not exists (select 1 from public.library_runs r where r.project_id = p.id
                        and r.version = p.version and r.taken_at > now() - interval '15 minutes')
     order by p.shared_at limit greatest(1, least(coalesce(p_limit, 5), 20))
       for update skip locked
  loop
    insert into public.library_runs (project_id, version) values (v.id, v.version)
      returning id into v_run;
    return query select v_run, v.title, v.description, v.difficulty, v.phase, v.grades, v.parts,
      v.safety_notes, v.adult_help,
      array(select s.body from public.library_steps s where s.project_id = v.id order by s.position),
      array(select si.object_key from unnest(v.photo_items) with ordinality i(id, n)
              join public.submission_items si on si.id = i.id order by i.n),
      (select si.object_key from public.submission_items si where si.id = v.code_item),
      v.strict_rules or v.under_13, v.appeal_pending;
  end loop;
end
$$;

/**
 * The judge's answer for a run. p_gate: reasons the service's own gate checks found (parts not
 * on the safe list, file rules), recorded as changes asked for before any AI call. Otherwise the
 * rules decide from the checklist (and, for an appeal, the second prompt's checklist too: the
 * stricter result stands). A judge on a prompt or model other than the calibrated one switches
 * auto-publishing off and the share waits.
 */
create function public.library_judge_record(p_run uuid, p_gate text[], p_checklist jsonb,
  p_second jsonb, p_quality int, p_second_quality int, p_model text, p_prompt text)
returns public.library_status
language plpgsql security definer
set search_path = ''
as $$
declare
  v_run public.library_runs;
  v public.library_projects;
  s public.library_settings;
  r1 record;
  r2 record;
  v_out public.library_outcome;
  v_reasons text[];
  v_strict boolean;
begin
  select * into v_run from public.library_runs where id = p_run;
  if not found then
    raise exception 'no such run' using errcode = '22023';
  end if;
  select * into v from public.library_projects where id = v_run.project_id for update;
  if v.status <> 'judging' or v.version <> v_run.version then
    return v.status;  -- withdrawn, changed or decided meanwhile: the answer is out of date
  end if;
  delete from public.library_runs where id = p_run;
  if cardinality(coalesce(p_gate, '{}')) > 0 then
    perform public.library_close(v.id, 'gate', 'changes_requested', p_gate, p_run, null, null,
      null, p_model, p_prompt);
    return 'changes_requested';
  end if;
  select * into s from public.library_settings where id = 1;
  if not s.auto_publish or p_prompt is distinct from s.calibrated_prompt
     or p_model is distinct from s.calibrated_model then
    update public.library_settings set auto_publish = false, updated_at = now() where id = 1;
    return 'judging';
  end if;
  v_strict := v.strict_rules or v.under_13;
  select * into r1 from public.library_rule(p_checklist, p_quality, v_strict, s.confidence,
    s.min_quality);
  v_out := r1.outcome;
  v_reasons := r1.reasons;
  if v.appeal_pending then
    select * into r2 from public.library_rule(p_second, p_second_quality, v_strict, s.confidence,
      s.min_quality);
    -- The stricter of the two: declined over changes asked for over published.
    if r2.outcome = 'declined' or (r2.outcome = 'changes_requested' and v_out = 'published') then
      v_out := r2.outcome;
      v_reasons := r2.reasons;
    elsif r2.outcome = v_out then
      v_reasons := array(select distinct unnest(r1.reasons || r2.reasons) order by 1);
    end if;
  end if;
  perform public.library_close(v.id, case when v.appeal_pending then 'appeal' else 'judge' end,
    v_out, v_reasons, p_run, p_checklist, case when v.appeal_pending then p_second end,
    p_quality, p_model, p_prompt);
  return v_out::text::public.library_status;
end
$$;

-- --- Back office (owners) ----------------------------------------------------------------------

/** The settings and the latest calibration runs, for Content → Community projects. */
create function public.library_settings_read()
returns table (auto_publish boolean, calibrated_prompt text, calibrated_model text,
  confidence numeric, min_quality int, children_switch boolean, waiting int, calibrations jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'back office only' using errcode = '42501';
  end if;
  return query select s.auto_publish, s.calibrated_prompt, s.calibrated_model, s.confidence,
    s.min_quality, public.legal_switch_on('community_projects_children'),
    (select count(*)::int from public.library_projects where status = 'judging'),
    coalesce((select jsonb_agg(to_jsonb(c) order by c.run_at desc)
                from (select * from public.library_calibrations order by run_at desc limit 10) c),
             '[]'::jsonb)
    from public.library_settings s where s.id = 1;
end
$$;

/** A calibration run of the judge on the test set (the helper service only). */
create function public.library_calibration_record(p_prompt text, p_model text, p_shares int,
  p_critical int, p_critical_caught int, p_quality_total int, p_quality_agreed int)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_passed boolean;
begin
  insert into public.library_calibrations (prompt_version, model, shares, critical,
    critical_caught, quality_total, quality_agreed)
  values (p_prompt, p_model, p_shares, p_critical, p_critical_caught, p_quality_total,
    p_quality_agreed)
  returning passed into v_passed;
  if v_passed then
    update public.library_settings set calibrated_prompt = p_prompt, calibrated_model = p_model,
      updated_at = now() where id = 1;
  else
    update public.library_settings set auto_publish = false, updated_at = now()
     where id = 1 and calibrated_prompt = p_prompt and calibrated_model = p_model;
  end if;
  return v_passed;
end
$$;

/** The kill switch (owners, audited): on only once the calibrated prompt passed its last run. */
create function public.library_auto_publish(p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.library_settings;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner switches auto-publishing' using errcode = '42501';
  end if;
  select * into s from public.library_settings where id = 1;
  if coalesce(p_on, false) and not coalesce((
       select c.passed from public.library_calibrations c
        where c.prompt_version = s.calibrated_prompt and c.model = s.calibrated_model
        order by c.run_at desc limit 1), false) then
    raise exception 'the judge hasn''t passed calibration' using errcode = '22023';
  end if;
  update public.library_settings set auto_publish = coalesce(p_on, false), updated_at = now()
   where id = 1;
  perform public.write_audit('library.auto_publish', 'library_settings', null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;

/** The confidence threshold and minimum quality (owners, audited). */
create function public.library_thresholds(p_confidence numeric, p_min_quality int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner changes the thresholds' using errcode = '42501';
  end if;
  update public.library_settings set confidence = p_confidence, min_quality = p_min_quality,
    updated_at = now() where id = 1;
  perform public.write_audit('library.thresholds', 'library_settings', null,
    jsonb_build_object('confidence', p_confidence, 'min_quality', p_min_quality), null);
end
$$;

/** The decision log, newest first: no names, nicknames or Learner IDs. */
create function public.library_decision_log(p_limit int default 100)
returns table (id bigint, project_id text, title text, version int, kind text,
  outcome public.library_outcome, reasons text[], checklist jsonb, second_checklist jsonb,
  quality int, model text, prompt_version text, strict_rules boolean, under_13 boolean,
  decided_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'back office only' using errcode = '42501';
  end if;
  return query select d.id, d.project_id, p.title, d.version, d.kind, d.outcome, d.reasons,
    d.checklist, d.second_checklist, d.quality, d.model, d.prompt_version, d.strict_rules, d.under_13,
    d.decided_at
    from public.library_decisions d join public.library_projects p on p.id = d.project_id
   order by d.decided_at desc, d.id desc limit greatest(1, least(coalesce(p_limit, 100), 500));
end
$$;

/** The month's accuracy sample: 20 published and 20 declined, at random (never holds anything). */
create function public.library_accuracy_sample(p_month date)
returns table (id bigint, project_id text, title text, outcome public.library_outcome,
  reasons text[], checklist jsonb, quality int, decided_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'back office only' using errcode = '42501';
  end if;
  return query
  select x.id, x.project_id, x.title, x.outcome, x.reasons, x.checklist, x.quality, x.decided_at
    from (select d.*, p.title, row_number() over (partition by d.outcome order by random()) n
            from public.library_decisions d join public.library_projects p on p.id = d.project_id
           where d.outcome in ('published', 'declined') and d.kind in ('judge', 'appeal')
             and d.decided_at >= date_trunc('month', p_month)
             and d.decided_at < date_trunc('month', p_month) + interval '1 month') x
   where x.n <= 20
   order by x.outcome, x.decided_at;
end
$$;

revoke all on function public.library_has_name(text, text), public.library_rule(jsonb, int,
  boolean, numeric, int), public.library_paused_until(uuid, uuid), public.library_gate(text),
  public.library_share(text, text, jsonb, boolean), public.my_library_projects(),
  public.library_awaiting_approval(), public.library_parent_decide(text, boolean),
  public.library_withdraw(text), public.library_appeal(text), public.library_report(text, text),
  public.library_judge_take(int), public.library_judge_record(uuid, text[], jsonb, jsonb, int,
  int, text, text), public.library_settings_read(), public.library_calibration_record(text,
  text, int, int, int, int, int), public.library_auto_publish(boolean),
  public.library_thresholds(numeric, int), public.library_decision_log(int),
  public.library_accuracy_sample(date) from public, anon;
revoke all on function public.library_paused_until(uuid, uuid), public.library_gate(text)
  from authenticated;
grant execute on function public.library_share(text, text, jsonb, boolean),
  public.my_library_projects(), public.library_awaiting_approval(),
  public.library_parent_decide(text, boolean), public.library_withdraw(text),
  public.library_appeal(text), public.library_report(text, text),
  public.library_settings_read(), public.library_auto_publish(boolean), public.library_thresholds(numeric, int),
  public.library_decision_log(int), public.library_accuracy_sample(date) to authenticated;
revoke all on function public.library_judge_take(int), public.library_judge_record(uuid, text[],
  jsonb, jsonb, int, int, text, text), public.library_calibration_record(text, text, int, int,
  int, int, int) from authenticated;
grant execute on function public.library_judge_take(int), public.library_judge_record(uuid,
  text[], jsonb, jsonb, int, int, text, text), public.library_calibration_record(text, text, int,
  int, int, int, int) to service_role;
