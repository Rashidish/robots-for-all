-- Electronics lab EL-i3a (electronics lab spec EL-31, EL-32; project library PL-4): a community
-- project a learner shares from a lesson hand-in can carry that hand-in's lab circuit (the file
-- at position 14, migration 0084 and EL-d3), so a reader opens it live in the lab. The circuit
-- file holds parts, holes and wires only: no name, no words. The gate checks it is the
-- hand-in's own circuit; the judge service reads it and checks it is a circuit; the public files
-- route serves it like the program. Adults share without a hand-in, so without a circuit.

alter table public.library_projects add column circuit_item uuid;

create or replace function public.library_gate(p_project text) returns text[]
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
  -- The circuit: the lab circuit the hand-in itself carries (a file at position 14), never another
  -- file. What's inside is checked by the judge service, which reads it.
  if v.circuit_item is not null and not exists (
       select 1 from public.submission_items si
        where si.id = v.circuit_item and si.type = 'file' and si.position = 14
          and si.submission_id = v.submission_id and si.hidden_at is null
          and si.object_key is not null) then
    v_reasons := array_append(v_reasons, 'circuit'::text);
  end if;
  v_words := concat_ws(' ', v.title, v.description, array_to_string(v.safety_notes, ' '),
    (select string_agg(s.body, ' ') from public.library_steps s where s.project_id = v.id));
  if public.library_has_name(v_words, v_nick) then
    v_reasons := array_append(v_reasons, 'name'::text);
  end if;
  return v_reasons;
end
$$;

create or replace function public.library_share(p_id text, p_submission text, p_project jsonb,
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
    adult_help, photo_items, code_item, circuit_item, credit_name, credit_org, show_org,
    under_13, licence_confirmed_at)
  values (p_id, v_learner, v_adult, p_submission, v_status,
    btrim(p_project ->> 'title'), btrim(p_project ->> 'description'),
    (p_project ->> 'difficulty')::int, (p_project ->> 'phase')::int,
    array(select x::int from jsonb_array_elements_text(p_project -> 'grades') x),
    array(select x from jsonb_array_elements_text(coalesce(p_project -> 'machines', '[]')) x),
    array(select x from jsonb_array_elements_text(coalesce(p_project -> 'electronics', '[]')) x),
    coalesce(p_project -> 'parts', '[]'::jsonb),
    array(select btrim(x) from jsonb_array_elements_text(coalesce(p_project -> 'safety_notes', '[]')) x),
    coalesce((p_project ->> 'adult_help')::boolean, false), v_photos,
    nullif(p_project ->> 'code_item', '')::uuid,
    case when v_learner is not null then nullif(p_project ->> 'circuit_item', '')::uuid end, v_nick, v_org, v_show, v_under13, now())
  on conflict (id) do update set status = excluded.status, version = p.version + 1,
    title = excluded.title, description = excluded.description,
    difficulty = excluded.difficulty, phase = excluded.phase, grades = excluded.grades,
    machines = excluded.machines, electronics = excluded.electronics, parts = excluded.parts,
    safety_notes = excluded.safety_notes, adult_help = excluded.adult_help,
    photo_items = excluded.photo_items, code_item = excluded.code_item,
    circuit_item = excluded.circuit_item,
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


-- The hand-ins a learner can share from, now with the hand-in's circuit. The return type
-- changes, so the function is made again.
drop function public.my_library_handins();
create function public.my_library_handins()
returns table (id text, lesson text, handed_in_at timestamptz, photos jsonb, code_item uuid,
  circuit_item uuid)
language sql stable security definer
set search_path = ''
as $$
  select s.id, s.context_ref, s.handed_in_at,
         coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'description', i.description,
                     'shot', i.shot) order by i.position)
                     from public.submission_items i
                    where i.submission_id = s.id and i.type = 'photo' and i.hidden_at is null
                      and i.face_check in ('passed', 'blurred')), '[]'::jsonb),
         (select i.id from public.submission_items i
           where i.submission_id = s.id and i.type = 'code' and i.hidden_at is null and i.runs
           order by i.position limit 1),
         (select i.id from public.submission_items i
           where i.submission_id = s.id and i.type = 'file' and i.position = 14
             and i.hidden_at is null and i.object_key is not null
           limit 1)
    from public.submissions s
   where public.current_learner() is not null and public.current_learner() = any (s.learner_ids)
     and s.context::text <> 'challenge'
   order by s.handed_in_at desc
   limit 30
$$;
revoke all on function public.my_library_handins() from public, anon;
grant execute on function public.my_library_handins() to authenticated;

create or replace function public.my_library_project(p_id text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'submission_id', p.submission_id, 'status', p.status,
           'title', p.title, 'description', p.description, 'difficulty', p.difficulty,
           'phase', p.phase, 'grades', to_jsonb(p.grades), 'machines', to_jsonb(p.machines),
           'electronics', to_jsonb(p.electronics), 'parts', p.parts,
           'safety_notes', to_jsonb(p.safety_notes), 'adult_help', p.adult_help,
           'photo_items', to_jsonb(p.photo_items), 'code_item', p.code_item,
           'circuit_item', p.circuit_item,
           'credit_name', case when p.owner_adult is not null then p.credit_name end,
           'show_org', p.show_org, 'reasons', to_jsonb(p.reasons),
           'steps', coalesce((select jsonb_agg(jsonb_build_object('body', s.body,
                      'photo_item', s.photo_item) order by s.position)
                      from public.library_steps s where s.project_id = p.id), '[]'::jsonb))
    from public.library_projects p
   where p.id = p_id
     and (p.owner_learner = public.current_learner() or p.owner_adult = public.current_adult())
$$;

create or replace function public.library_public_project(p_id text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', p.id, 'title', p.title, 'description', p.description,
           'difficulty', p.difficulty, 'phase', p.phase, 'grades', to_jsonb(p.grades),
           'machines', to_jsonb(p.machines), 'electronics', to_jsonb(p.electronics),
           'parts', p.parts, 'safety_notes', to_jsonb(p.safety_notes),
           'adult_help', p.adult_help, 'photos', to_jsonb(p.photo_items),
           'program', p.code_item, 'circuit', p.circuit_item, 'credit_name', p.credit_name,
           'credit_org', public.library_credit_org(p), 'published_at', p.published_at,
           'version', p.version,
           'steps', coalesce((select jsonb_agg(jsonb_build_object('body', s.body,
                      'photo', s.photo_item) order by s.position)
                      from public.library_steps s where s.project_id = p.id), '[]'::jsonb),
           'remix_of', (select public.library_credit_of(o) from public.library_projects o
                         where o.id = p.remix_of and public.library_is_public(o)),
           'remixes', coalesce((select jsonb_agg(public.library_credit_of(r)
                         order by r.published_at desc)
                         from public.library_projects r
                        where r.remix_of = p.id and public.library_is_public(r)), '[]'::jsonb),
           'featured', (select max(f.month) from public.library_featured f
                         where f.project_id = p.id and f.month <= now()::date),
           'maker', (select jsonb_build_object('level', c -> 'level', 'title', c -> 'title')
                       from public.library_maker_card(p.owner_learner, p.owner_adult) c))
    from public.library_projects p
   where p.id = p_id and public.library_is_public(p)
$$;


/** A published project's file: its photos, its program and now its circuit (service role). */
create or replace function public.library_public_file(p_project text, p_item uuid) returns text
language sql stable security definer
set search_path = ''
as $$
  select si.object_key
    from public.library_projects p
    join public.submission_items si on si.id = p_item and si.submission_id = p.submission_id
   where p.id = p_project and public.library_is_public(p) and si.hidden_at is null
     and si.object_key is not null
     and ((si.type = 'photo' and si.face_check in ('passed', 'blurred')
           and (p_item = any (p.photo_items)
                or exists (select 1 from public.library_steps s
                            where s.project_id = p.id and s.photo_item = p_item)))
          or (si.type = 'code' and p_item = p.code_item)
          or (si.type = 'file' and si.position = 14 and p_item = p.circuit_item))
$$;

/** The files of a run still being judged, now with the circuit (the files service). */
create or replace function public.library_run_keys(p_run uuid) returns setof text
language sql stable security definer
set search_path = ''
as $$
  select si.object_key
    from public.library_runs r
    join public.library_projects p on p.id = r.project_id and p.version = r.version
                                  and p.status = 'judging'
    join public.submission_items si on si.submission_id = p.submission_id
                                   and (si.id = any (p.photo_items) or si.id = p.code_item
                                        or si.id = p.circuit_item)
   where r.id = p_run and r.taken_at > now() - interval '15 minutes'
     and si.object_key is not null and si.hidden_at is null
$$;

-- The judge's runs now carry the circuit's key; the return type changes, so it is made again.
drop function public.library_judge_take(int);
create function public.library_judge_take(p_limit int default 5)
returns table (run_id uuid, title text, description text, difficulty int, phase int,
  grades int[], parts jsonb, safety_notes text[], adult_help boolean, steps text[],
  photo_keys text[], code_key text, circuit_key text, strict_rules boolean, appeal boolean)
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
      (select si.object_key from public.submission_items si where si.id = v.circuit_item),
      v.strict_rules or v.under_13, v.appeal_pending;
  end loop;
end
$$;
revoke all on function public.library_judge_take(int) from public, anon, authenticated;
grant execute on function public.library_judge_take(int) to service_role;
