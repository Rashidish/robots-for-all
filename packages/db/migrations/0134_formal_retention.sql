-- Formal records kept for 5 years (assessment ASM-6e2a; §5.10 FR-X2, owner decision 2026-12-06).
-- Behind the `formal_retention` legal switch, which waits for the lawyer (docs/next.md, *Legal
-- questions*: keeping records when the parent's account goes dormant, the parent notice, and who
-- at the school downloads the archive). While it is off, deletion and dormancy work as before.
--
-- While it is on:
--   * the dormancy deletion (the data protection officer's confirmation, or the lock running out)
--     keeps a child's profile while they have formal records under 5 years old (marks, locked
--     hand-ins). The child is linked to no adult and can't sign in; their records stay with the
--     school by Learner ID until they expire;
--   * a formal record expires 5 years after its task was due (or last marked, if later). The
--     school's principal can download the archive (`formal_archive`) for 90 days; then the daily
--     job deletes it (`expire_formal_records`), with a child's profile that has nothing left;
--   * a parent's or guardian's own deletion still deletes everything at once, as before.
--
-- Separately, and whether the switch is on or off: deleting a child now deletes their own locked
-- formal hand-ins too (before, only unlocked ones went), as the owner decided on 2026-12-06.

insert into public.legal_switches (key, about, review_ref) values
  ('formal_retention',
   'Formal assessment: a child''s formal records (marks, locked hand-ins) are kept for 5 years when their parent''s account is deleted for dormancy, then archived to the school (the principal downloads them) and deleted (assessment ASM-6e2, FR-X2). A parent''s own deletion still deletes everything.',
   'Formal records kept for 5 years (assessment §5.10)');

/** When a formal task's records count from: the due date, or the last mark if later. */
create function public.formal_record_at(p_allocation uuid) returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  select greatest(a.due_at, (select max(m.marked_at) from public.task_marks m
                              where m.allocation_id = a.id))
    from public.task_allocations a where a.id = p_allocation
$$;
revoke all on function public.formal_record_at(uuid) from public, anon, authenticated;

/** Does this child have formal records still under 5 years old (marks or locked hand-ins)? */
create function public.formal_kept(p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.task_marks m
                  where m.learner_id = p_learner
                    and public.formal_record_at(m.allocation_id) > now() - interval '5 years')
      or exists (select 1 from public.submissions s
                  where p_learner = any (s.learner_ids) and s.locked_at is not null
                    and s.allocation_id is not null
                    and public.formal_record_at(s.allocation_id) > now() - interval '5 years')
$$;
revoke all on function public.formal_kept(uuid) from public, anon, authenticated;

/**
 * Deletes these adults' accounts (the dormancy deletion only): with each, every learner profile
 * only they look after that is in no class, except, while `formal_retention` is on, a child with
 * formal records under 5 years old, who stays (linked to no adult) until the records expire.
 */
create or replace function public.delete_adult_accounts(p_users uuid[]) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_count int;
  v_keep boolean := public.legal_switch_on('formal_retention');
  v_kept int;
begin
  delete from public.learners l
   where exists (select 1 from public.learner_guardians g
                  where g.learner_id = l.id and g.user_id = any (p_users))
     and not exists (select 1 from public.learner_guardians g
                      where g.learner_id = l.id and g.user_id <> all (p_users))
     and not exists (select 1 from public.class_learners cl where cl.learner_id = l.id)
     and not (v_keep and public.formal_kept(l.id));
  if v_keep then
    select count(*) into v_kept from public.learners l
     where exists (select 1 from public.learner_guardians g
                    where g.learner_id = l.id and g.user_id = any (p_users))
       and not exists (select 1 from public.learner_guardians g
                        where g.learner_id = l.id and g.user_id <> all (p_users))
       and public.formal_kept(l.id);
    if v_kept > 0 then
      perform public.write_audit('privacy.formal_records_kept', null, null,
        jsonb_build_object('learners', v_kept), null);
    end if;
  end if;
  delete from auth.users where id = any (p_users);
  get diagnostics v_count = row_count;
  return v_count;
end
$$;
revoke all on function public.delete_adult_accounts(uuid[]) from public, anon, authenticated;

/** Privacy → Due for deletion: learners kept for their formal records don't count as going. */
create or replace function public.deletion_due_list()
returns table (user_id uuid, display_name text, account_kind text, linked_to text,
  last_seen_at timestamptz, learners_to_go int, due_since timestamptz, locked_until timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
declare v_keep boolean := public.legal_switch_on('formal_retention');
begin
  if not public.has_role('data_protection_officer') then
    raise exception 'only the data protection officer can see accounts due for deletion' using errcode = '42501';
  end if;
  return query
    select a.user_id, a.display_name,
           coalesce(
             (select string_agg(distinct s.role::text, ', ' order by s.role::text)
                from public.organisation_staff s where s.user_id = a.user_id),
             case when exists (select 1 from public.learner_guardians g where g.user_id = a.user_id)
                  then 'parent' else 'adult' end),
           coalesce(
             (select string_agg(distinct o.name, ', ' order by o.name)
                from public.organisation_staff s join public.organisations o on o.id = s.organisation_id
               where s.user_id = a.user_id),
             a.display_name),
           a.last_seen_at,
           (select count(*)::int from public.learners l
             where exists (select 1 from public.learner_guardians g
                            where g.learner_id = l.id and g.user_id = a.user_id)
               and not exists (select 1 from public.learner_guardians g
                                where g.learner_id = l.id and g.user_id <> a.user_id)
               and not exists (select 1 from public.class_learners cl where cl.learner_id = l.id)
               and not (v_keep and public.formal_kept(l.id))),
           a.deletion_due_at, a.locked_until
      from public.adults a
     where a.deletion_due_at is not null
     order by a.deletion_due_at, a.display_name;
end
$$;

-- A child's deletion takes their own hand-ins, locked formal ones included; a team's keep the
-- others (owner decision 2026-12-06: a parent's deletion overrides retention).
create or replace function public.drop_learner_submissions() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.submissions where learner_ids = array[old.id];
  update public.submissions set learner_ids = array_remove(learner_ids, old.id)
    where old.id = any (learner_ids) and cardinality(learner_ids) > 1;
  return old;
end;
$$;

/**
 * The school's archive (the principal, while `formal_retention` is on): every formal record of
 * the school's classes that is over 5 years old and is deleted within 90 days. By Learner ID only.
 * Each download is in the audit log.
 */
create function public.formal_archive(p_org uuid)
returns table (task text, class text, due_at timestamptz, delete_after date, learner_id text,
  status text, percent numeric, marked_at timestamptz, hand_in_locked boolean)
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.legal_switch_on('formal_retention') then
    raise exception 'formal records are not archived yet' using errcode = '42501';
  end if;
  if coalesce(auth.jwt() ->> 'kind', '') = 'learner' or not public.is_principal(p_org) then
    raise exception 'only the school''s principal downloads the archive' using errcode = '42501';
  end if;
  perform public.write_audit('assessment.archive_downloaded', 'organisations:' || p_org, null,
    null, null);
  return query
    select t.title, c.name, a.due_at,
           (public.formal_record_at(a.id) + interval '5 years' + interval '90 days')::date,
           l.learner_code, m.status::text, m.percent, m.marked_at,
           exists (select 1 from public.submissions s
                    where s.allocation_id = a.id and l.id = any (s.learner_ids)
                      and s.locked_at is not null)
      from public.task_allocations a
      join public.classes c on c.id = a.class_id
      join public.assessment_tasks t on t.id = a.task_id
      join public.task_marks m on m.allocation_id = a.id
      join public.learners l on l.id = m.learner_id
     where c.organisation_id = p_org
       and public.formal_record_at(a.id) <= now() - interval '5 years'
     order by a.due_at, c.name, t.title, l.learner_code;
end
$$;
revoke all on function public.formal_archive(uuid) from public, anon;
grant execute on function public.formal_archive(uuid) to authenticated;

/**
 * The daily job (service role, while `formal_retention` is on): deletes formal records 90 days
 * after they turn 5 years old (the archive window), the school's intervention notes as old, and
 * profiles kept only for their formal records that now have none. Returns the tasks deleted.
 */
create function public.expire_formal_records() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_learners int;
begin
  if not public.legal_switch_on('formal_retention') then return 0; end if;
  select coalesce(array_agg(a.id), '{}') into v_ids
    from public.task_allocations a
   where public.formal_record_at(a.id) <= now() - interval '5 years' - interval '90 days';
  if cardinality(v_ids) > 0 then
    delete from public.irregularities where allocation_id = any (v_ids);
    delete from public.moderations where allocation_id = any (v_ids);
    delete from public.mark_changes where allocation_id = any (v_ids);
    delete from public.task_signoffs where allocation_id = any (v_ids);
    delete from public.task_marks where allocation_id = any (v_ids);
    delete from public.submissions where allocation_id = any (v_ids);
    delete from public.task_allocations where id = any (v_ids);
  end if;
  delete from public.intervention_notes
   where written_at <= now() - interval '5 years' - interval '90 days';
  -- Kept only for formal records (no adult, no class) and nothing left to keep.
  delete from public.learners l
   where not exists (select 1 from public.learner_guardians g where g.learner_id = l.id)
     and not exists (select 1 from public.class_learners cl where cl.learner_id = l.id)
     and not public.formal_kept(l.id)
     and not exists (select 1 from public.task_marks m where m.learner_id = l.id);
  get diagnostics v_learners = row_count;
  if cardinality(v_ids) + v_learners > 0 then
    perform public.write_audit('assessment.formal_records_expired', null, null,
      jsonb_build_object('tasks', cardinality(v_ids), 'learners', v_learners), null);
  end if;
  return cardinality(v_ids);
end
$$;
revoke all on function public.expire_formal_records() from public, anon, authenticated;
grant execute on function public.expire_formal_records() to service_role;
