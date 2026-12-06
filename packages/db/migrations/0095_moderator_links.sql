-- Moderators outside the school (assessment ASM-6c2; FR-Q3, FR-Q5): the school's DH or principal
-- gives a cluster, district or provincial moderator a link (/moderate/#<secret>) to tasks the
-- school has moderated and signed off. The moderator sees, by Learner ID only, each learner's
-- mark, their locked work and the school's moderation; marks a sample in their own layer (the
-- school's marks never change there); and signs a report with their name and title. Links expire
-- (at most 30 days) and can be revoked. Everything waits for the `moderator_links` legal switch
-- (migration 0091), checked here on every call.

insert into public.legal_switches (key, about, review_ref) values
  ('moderator_links',
   'Formal assessment: cluster, district and provincial moderators outside the school see learners'' locked work and marks by Learner ID through expiring links, and print the moderation pack (assessment ASM-6c2).',
   'Moderation links outside the school (assessment §5.7)');

alter table public.moderations
  add column signer_name text check (length(btrim(signer_name)) between 2 and 80),
  add column signer_title text check (length(btrim(signer_title)) between 2 and 80),
  add column link_id uuid;

create table public.moderator_links (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  layer text not null check (layer in ('cluster', 'district', 'province')),
  allocations uuid[] not null check (cardinality(allocations) between 1 and 50),
  token_hash text not null unique,
  note text check (length(note) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  staff_code text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  last_opened_at timestamptz,
  check (expires_at <= created_at + interval '30 days')
);
alter table public.moderator_links enable row level security;
revoke all on public.moderator_links from public, anon, authenticated;
alter table public.moderations
  add constraint moderations_link foreign key (link_id) references public.moderator_links (id)
    on delete set null;

/** The link a secret opens, if it still works and the switch is on. */
create function public.moderator_link_by_token(p_token text) returns public.moderator_links
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.moderator_links;
begin
  if not public.legal_switch_on('moderator_links') then
    raise exception 'moderator links are switched off' using errcode = '42501';
  end if;
  select * into v from public.moderator_links l
   where l.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and l.revoked_at is null and l.expires_at > now();
  if v.id is null then
    raise exception 'this link has expired or was revoked' using errcode = '22023';
  end if;
  return v;
end
$$;
revoke all on function public.moderator_link_by_token(text) from public, anon, authenticated;

/**
 * The school's DH or principal makes a link for tasks it has moderated and signed off. Returns
 * the secret once; only its hash is kept.
 */
create function public.create_moderator_link(p_org uuid, p_layer text, p_allocations uuid[],
  p_days int, p_note text) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_token text := public.random_token() || public.random_token();
  v_staff text := public.my_staff_code();
  v_allocs uuid[] := (select array_agg(distinct x) from unnest(p_allocations) x);
  v_id uuid;
begin
  if not public.legal_switch_on('moderator_links') then
    raise exception 'moderator links are switched off' using errcode = '42501';
  end if;
  if not public.is_smt(p_org) then
    raise exception 'only a DH or the principal gives moderators a link' using errcode = '42501';
  end if;
  if v_staff is null then raise exception 'A Staff ID is needed' using errcode = '42501'; end if;
  if not public.formal_active(p_org) then
    raise exception 'formal mode is off' using errcode = '22023';
  end if;
  if p_days is null or p_days not between 1 and 30 then
    raise exception 'a link lasts 1 to 30 days' using errcode = '22023';
  end if;
  if coalesce(cardinality(v_allocs), 0) = 0 or exists (select 1 from unnest(v_allocs) x
      where public.allocation_org(x) is distinct from p_org
         or not exists (select 1 from public.task_signoffs s where s.allocation_id = x)) then
    raise exception 'choose tasks of this school that are signed off' using errcode = '22023';
  end if;
  insert into public.moderator_links (organisation_id, layer, allocations, token_hash, note,
      created_by, staff_code, expires_at)
    values (p_org, p_layer, v_allocs, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
      nullif(btrim(coalesce(p_note, '')), ''), public.current_adult(), v_staff,
      now() + make_interval(days => p_days))
    returning id into v_id;
  perform public.write_audit('moderation.link', v_id::text, null,
    jsonb_build_object('layer', p_layer, 'tasks', cardinality(v_allocs), 'days', p_days), null);
  return v_token;
end
$$;
revoke all on function public.create_moderator_link(uuid, text, uuid[], int, text) from public, anon;
grant execute on function public.create_moderator_link(uuid, text, uuid[], int, text)
  to authenticated;

/** The school's links, for its SMT (never the secret). */
create function public.school_moderator_links(p_org uuid)
returns table (id uuid, layer text, tasks int, note text, staff_code text, created_at timestamptz,
  expires_at timestamptz, revoked_at timestamptz, last_opened_at timestamptz, signed int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_smt(p_org) then
    raise exception 'only a DH or the principal sees this' using errcode = '42501';
  end if;
  return query
    select l.id, l.layer, cardinality(l.allocations), l.note, l.staff_code, l.created_at,
        l.expires_at, l.revoked_at, l.last_opened_at,
        (select count(*)::int from public.moderations m
          where m.link_id = l.id and m.signed_at is not null)
      from public.moderator_links l
     where l.organisation_id = p_org
     order by l.created_at desc;
end
$$;
revoke all on function public.school_moderator_links(uuid) from public, anon;
grant execute on function public.school_moderator_links(uuid) to authenticated;

/** The school's DH or principal revokes a link at once. */
create function public.revoke_moderator_link(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.moderator_links;
begin
  select * into v from public.moderator_links where id = p_id;
  if v.id is null or not public.is_smt(v.organisation_id) then
    raise exception 'only the school''s DH or principal revokes its links' using errcode = '42501';
  end if;
  update public.moderator_links set revoked_at = coalesce(revoked_at, now()) where id = p_id;
  perform public.write_audit('moderation.link_revoke', p_id::text, null, null, null);
end
$$;
revoke all on function public.revoke_moderator_link(uuid) from public, anon;
grant execute on function public.revoke_moderator_link(uuid) to authenticated;

/**
 * The moderator's page: the school, the layer and, per task, every learner by Learner ID with
 * their mark and locked work, the school's signed moderation, and this layer's moderation.
 */
create function public.moderation_pack(p_token text) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.moderator_links := public.moderator_link_by_token(p_token);
begin
  update public.moderator_links set last_opened_at = now() where id = v.id;
  return jsonb_build_object(
    'school', (select o.name from public.organisations o where o.id = v.organisation_id),
    'emis', (select o.emis from public.organisations o where o.id = v.organisation_id),
    'layer', v.layer,
    'expires_at', v.expires_at,
    'tasks', coalesce((select jsonb_agg(jsonb_build_object(
        'allocation_id', a.id,
        'title', public.task_approved(a.task_id)->>'title',
        'marks', (public.task_approved(a.task_id)->>'marks')::int,
        'grade', (select min(l.grade) from public.class_learners cl
            join public.learners l on l.id = cl.learner_id where cl.class_id = a.class_id),
        'learners', coalesce((select jsonb_agg(jsonb_build_object(
            'learner_code', l.learner_code,
            'status', tm.status,
            'percent', tm.percent,
            'feedback', tm.feedback,
            'items', coalesce((select jsonb_agg(jsonb_build_object(
                'type', i.type, 'body', i.body, 'sheet_code', i.sheet_code, 'runs', i.runs,
                'object_key', i.object_key, 'description', i.description) order by i.position)
              from public.submission_items i
             where i.submission_id = tm.submission_id and i.hidden_at is null), '[]'::jsonb))
            order by l.learner_code)
          from public.task_marks tm
          join public.learners l on l.id = tm.learner_id
         where tm.allocation_id = a.id and tm.status is not null), '[]'::jsonb),
        'school_moderation', (select jsonb_build_object('outcome', m.outcome, 'report', m.report,
            'staff_code', m.staff_code, 'signed_at', m.signed_at,
            'sample', (select jsonb_agg(jsonb_build_object('learner_code', l.learner_code,
                'moderated', mm.percent, 'note', mm.note) order by l.learner_code)
              from public.moderation_marks mm join public.learners l on l.id = mm.learner_id
             where mm.moderation_id = m.id))
          from public.moderations m
         where m.allocation_id = a.id and m.layer = 'school' and m.signed_at is not null
         order by m.signed_at desc limit 1),
        'this_layer', (select jsonb_build_object('outcome', m.outcome, 'report', m.report,
            'signed_at', m.signed_at, 'signer_name', m.signer_name,
            'marks', (select jsonb_object_agg(l.learner_code, jsonb_build_object(
                'moderated', mm.percent, 'note', mm.note))
              from public.moderation_marks mm join public.learners l on l.id = mm.learner_id
             where mm.moderation_id = m.id))
          from public.moderations m
         where m.allocation_id = a.id and m.link_id = v.id
         order by m.started_at desc limit 1))
        order by a.due_at)
      from public.task_allocations a where a.id = any (v.allocations)), '[]'::jsonb));
end
$$;
revoke all on function public.moderation_pack(text) from public;
grant execute on function public.moderation_pack(text) to anon, authenticated;

/** The open moderation of this layer for a task on the link, made when first needed. */
create function public.link_moderation(v public.moderator_links, p_allocation uuid,
  p_learner uuid) returns public.moderations
language plpgsql security definer
set search_path = ''
as $$
declare
  m public.moderations;
begin
  if not (p_allocation = any (v.allocations)) then
    raise exception 'not on this link' using errcode = '22023';
  end if;
  select * into m from public.moderations
   where allocation_id = p_allocation and link_id = v.id and signed_at is null;
  if m.id is null then
    if exists (select 1 from public.moderations x
        where x.allocation_id = p_allocation and x.link_id = v.id) then
      raise exception 'already signed' using errcode = '22023';
    end if;
    insert into public.moderations (allocation_id, layer, sample, link_id)
      values (p_allocation, v.layer, array[p_learner], v.id)
      returning * into m;
  end if;
  return m;
end
$$;
revoke all on function public.link_moderation(public.moderator_links, uuid, uuid)
  from public, anon, authenticated;

/** The moderator records their mark for a learner (by Learner ID); the sample grows with it. */
create function public.link_moderation_mark(p_token text, p_allocation uuid, p_learner_code text,
  p_percent double precision, p_note text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.moderator_links := public.moderator_link_by_token(p_token);
  m public.moderations;
  v_learner uuid;
begin
  select tm.learner_id into v_learner from public.task_marks tm
    join public.learners l on l.id = tm.learner_id
   where tm.allocation_id = p_allocation and l.learner_code = p_learner_code
     and tm.status is not null;
  if v_learner is null then raise exception 'no such learner on this task' using errcode = '22023'; end if;
  m := public.link_moderation(v, p_allocation, v_learner);
  update public.moderations set sample = array(select distinct x from unnest(sample || v_learner) x)
   where id = m.id;
  insert into public.moderation_marks (moderation_id, learner_id, percent, note)
    values (m.id, v_learner, p_percent, nullif(btrim(coalesce(p_note, '')), ''))
    on conflict (moderation_id, learner_id) do update
      set percent = excluded.percent, note = excluded.note, saved_at = now();
end
$$;
revoke all on function public.link_moderation_mark(text, uuid, text, double precision, text)
  from public;
grant execute on function public.link_moderation_mark(text, uuid, text, double precision, text)
  to anon, authenticated;

/** The moderator signs their layer's report with their name and title. */
create function public.link_sign_moderation(p_token text, p_allocation uuid, p_outcome text,
  p_report text, p_name text, p_title text) returns timestamptz
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.moderator_links := public.moderator_link_by_token(p_token);
  m public.moderations;
  v_at timestamptz;
begin
  select * into m from public.moderations
   where allocation_id = p_allocation and link_id = v.id and signed_at is null;
  if m.id is null or cardinality(m.sample) = 0 then
    raise exception 'moderate at least one learner first' using errcode = '22023';
  end if;
  if p_outcome is null or p_outcome not in ('accept', 'adjust', 'remark') then
    raise exception 'accept, adjust or re-mark' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_report, ''))) not between 10 and 3000 then
    raise exception 'write the report (10 to 3000 characters)' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_name, ''))) not between 2 and 80
      or length(btrim(coalesce(p_title, ''))) not between 2 and 80 then
    raise exception 'type your name and title' using errcode = '22023';
  end if;
  update public.moderations
     set outcome = p_outcome, report = btrim(p_report), signer_name = btrim(p_name),
         signer_title = btrim(p_title), signed_at = now()
   where id = m.id
   returning signed_at into v_at;
  perform public.write_audit('moderation.link_sign', m.id::text, null,
    jsonb_build_object('layer', v.layer, 'outcome', p_outcome, 'link', v.id), null);
  return v_at;
end
$$;
revoke all on function public.link_sign_moderation(text, uuid, text, text, text, text) from public;
grant execute on function public.link_sign_moderation(text, uuid, text, text, text, text)
  to anon, authenticated;

/** For the files service: which of these files a moderator's link may open. */
create function public.moderation_link_files(p_token text, p_keys text[]) returns setof text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.moderator_links := public.moderator_link_by_token(p_token);
begin
  return query
    select i.object_key from public.submission_items i
      join public.task_marks tm on tm.submission_id = i.submission_id
     where i.object_key = any (p_keys[1:50]) and i.hidden_at is null
       and tm.allocation_id = any (v.allocations);
end
$$;
revoke all on function public.moderation_link_files(text, text[]) from public, anon, authenticated;
grant execute on function public.moderation_link_files(text, text[]) to service_role;

-- The school sees every layer's reports (FR-Q4): task_moderations now carries the layer and who
-- signed outside the school (migration 0094).
drop function public.task_moderations(uuid);
create function public.task_moderations(p_allocation uuid)
returns table (id uuid, layer text, started_at timestamptz, outcome text, report text,
  staff_code text, signer text, signed_at timestamptz, teacher_done_at timestamptz,
  mine boolean, sample jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not (public.is_smt(public.allocation_org(p_allocation)) or exists (select 1
      from public.task_allocations a where a.id = p_allocation and public.is_class_staff(a.class_id))) then
    raise exception 'only the class''s teacher or the school''s SMT sees this' using errcode = '42501';
  end if;
  return query
    select m.id, m.layer, m.started_at, m.outcome, m.report, m.staff_code,
        case when m.signer_name is not null then m.signer_name || ', ' || m.signer_title end,
        m.signed_at, m.teacher_done_at,
        m.started_by = public.current_adult(),
        coalesce((select jsonb_agg(jsonb_build_object(
            'learner_id', l.id, 'nickname', l.nickname, 'learner_code', l.learner_code,
            'status', tm.status, 'percent', tm.percent, 'feedback', tm.feedback,
            'hand_in_id', tm.submission_id,
            'moderated', mm.percent, 'note', mm.note) order by l.learner_code)
          from unnest(m.sample) x
          join public.learners l on l.id = x
          left join public.task_marks tm on tm.allocation_id = m.allocation_id and tm.learner_id = x
          left join public.moderation_marks mm on mm.moderation_id = m.id and mm.learner_id = x),
          '[]'::jsonb)
      from public.moderations m
     where m.allocation_id = p_allocation and (m.layer = 'school' or m.signed_at is not null)
     order by m.started_at desc;
end;
$$;
revoke all on function public.task_moderations(uuid) from public, anon;
grant execute on function public.task_moderations(uuid) to authenticated;
