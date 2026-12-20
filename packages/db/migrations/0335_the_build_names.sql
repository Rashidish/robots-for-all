-- The Build TB-f1: learners' first names with each parent's opt-in (docs/specs/the-build.md TB-7,
-- §6; owner, 2026-12-20: "Once is ok": one standing yes per child, not one per item).
--
-- The legal switch child_names_in_newsletter: off until the owner records the lawyer's sign-off.
--   While it is off no parent can say yes and no learner is named; switching it off stops every
--   name at once (newsletter_names_ok). A parent's no works at any time.
-- Each parent: a child is named only when every parent or guardian linked to the child said yes
--   (and the child has the name consent and a certificate name), checked again whenever an issue
--   is read, so a parent's no or a new guardian takes the name out of every issue, past ones too.
-- Nothing here stores a plain name. The editor names learners by id (DidItem.learners); the first
--   name is opened by the certificate service in memory when the issue is read (TB-f2).
-- Logged: every yes and no is in the audit log (newsletter.names_yes, newsletter.names_no).

insert into public.legal_switches (key, about, review_ref) values
  ('child_names_in_newsletter',
   'The Build: a learner''s first name in the learners'' edition, only when every parent said yes; team and school otherwise (The Build TB-7, §6).',
   'Children''s first names in The Build (see docs/next.md, legal questions)');

create table public.newsletter_name_answers (
  learner_id uuid not null references public.learners (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  yes boolean not null,
  answered_at timestamptz not null default now(),
  primary key (learner_id, user_id)
);
alter table public.newsletter_name_answers enable row level security;
revoke all on public.newsletter_name_answers from public, anon, authenticated;

/**
 * May this learner's first name show in The Build now? The switch is on, the child has the name
 * consent and a certificate name, and every parent or guardian linked to the child said yes.
 * Internal.
 */
create function public.newsletter_names_ok(p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.legal_switch_on('child_names_in_newsletter')
     and exists (select 1 from public.learners l
                  where l.id = p_learner and l.certificate_name is not null)
     and public.has_consent(p_learner, 'name')
     and exists (select 1 from public.learner_guardians g where g.learner_id = p_learner)
     and not exists (
       select 1 from public.learner_guardians g
         left join public.newsletter_name_answers a
           on a.learner_id = g.learner_id and a.user_id = g.user_id
        where g.learner_id = p_learner and coalesce(a.yes, false) = false)
$$;
revoke all on function public.newsletter_names_ok(uuid) from public, anon, authenticated;

/**
 * For a parent's Children page: each of their children with this parent's answer (null: not
 * answered, which means no) and whether every parent has said yes. Empty while the switch is off.
 */
create function public.my_children_newsletter_names()
returns table (learner_id uuid, yes boolean, named boolean)
language sql stable security definer
set search_path = ''
as $$
  select g.learner_id, a.yes, public.newsletter_names_ok(g.learner_id)
    from public.learner_guardians g
    left join public.newsletter_name_answers a
      on a.learner_id = g.learner_id and a.user_id = g.user_id
   where g.user_id = public.current_adult()
     and public.legal_switch_on('child_names_in_newsletter')
$$;
revoke all on function public.my_children_newsletter_names() from public, anon;
grant execute on function public.my_children_newsletter_names() to authenticated;

/** A parent or guardian says yes or no, once for all issues. Yes only while the switch is on. */
create function public.answer_newsletter_names(p_learner uuid, p_yes boolean) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_user uuid := public.require_adult();
begin
  if not public.is_guardian(p_learner) then
    raise exception 'only the child''s parent or guardian can answer' using errcode = '42501';
  end if;
  if coalesce(p_yes, false) and not public.legal_switch_on('child_names_in_newsletter') then
    raise exception 'The Build is not showing names now' using errcode = '22023';
  end if;
  insert into public.newsletter_name_answers (learner_id, user_id, yes)
  values (p_learner, v_user, coalesce(p_yes, false))
  on conflict (learner_id, user_id)
    do update set yes = excluded.yes, answered_at = now();
  perform public.write_audit(
    case when coalesce(p_yes, false) then 'newsletter.names_yes' else 'newsletter.names_no' end,
    'learners:' || p_learner, null, jsonb_build_object('learner', p_learner), null);
end
$$;
revoke all on function public.answer_newsletter_names(uuid, boolean) from public, anon;
grant execute on function public.answer_newsletter_names(uuid, boolean) to authenticated;

/**
 * For the issue editor (owner or communications): which of these learners may be named now. The
 * approval check (TB-7) blocks a story naming anyone else.
 */
create function public.newsletter_names_allowed(p_learners uuid[]) returns uuid[]
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return coalesce((select array_agg(x order by x) from unnest(p_learners) x
                    where public.newsletter_names_ok(x)), '{}'::uuid[]);
end
$$;
revoke all on function public.newsletter_names_allowed(uuid[]) from public, anon;
grant execute on function public.newsletter_names_allowed(uuid[]) to authenticated;

/**
 * For the issue editor: the learners who may be named now, by nickname and grade only (never a
 * name), to pick for a "Learners who did it" story.
 */
create function public.newsletter_name_candidates()
returns table (learner_id uuid, nickname text, grade int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query
    select l.id, l.nickname, l.grade from public.learners l
     where public.legal_switch_on('child_names_in_newsletter')
       and l.id in (select a.learner_id from public.newsletter_name_answers a where a.yes)
       and public.newsletter_names_ok(l.id)
     order by lower(l.nickname), l.id
     limit 500;
end
$$;
revoke all on function public.newsletter_name_candidates() from public, anon;
grant execute on function public.newsletter_name_candidates() to authenticated;
