-- Community project library PL-c1 (docs/specs/project-library.md §4a, PL-6): reactions, like
-- WhatsApp. One emoji per person per project from 👍 ❤️ 💡 🤩 🛠️; tapping another changes it,
-- tapping the same one again removes it. Everyone sees the counts, nobody sees who reacted: a
-- reaction keeps only a hash of the account (to stop doubles and, with PL-e, to apply the
-- fairness rules), never the account itself. No comments and no messages, so nothing to moderate.
--   * Only signed-in people react; learners only while the community_projects_children legal
--     switch is on (the same switch that lets children's projects be public).
--   * Only published, public projects; never your own.
--   * At most 100 reaction taps an hour per account, so a script can't churn the counts.
-- Points from reactions (weights, account age, daily caps, rings) come with PL-e.

create table public.library_reactions (
  project text not null references public.library_projects (id) on delete cascade,
  -- sha256 of the account ("learner:<id>" or "adult:<id>"): one reaction per person per project.
  reactor text not null check (reactor ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('like', 'love', 'idea', 'wow', 'built')),
  reacted_at timestamptz not null default now(),
  primary key (project, reactor)
);
create index library_reactions_reactor on public.library_reactions (reactor, reacted_at);

alter table public.library_reactions enable row level security;
revoke all on public.library_reactions from public, anon, authenticated;

-- Every tap (add, change or remove), kept for an hour, only to limit taps per account.
create table public.library_reaction_taps (
  reactor text not null check (reactor ~ '^[0-9a-f]{64}$'),
  tapped_at timestamptz not null default now()
);
create index library_reaction_taps_reactor on public.library_reaction_taps (reactor, tapped_at);

alter table public.library_reaction_taps enable row level security;
revoke all on public.library_reaction_taps from public, anon, authenticated;

/** The signed-in account's reaction hash, or null when nobody is signed in. */
create function public.library_reactor() returns text
language sql stable
set search_path = ''
as $$
  select encode(sha256(convert_to(
           case when public.current_learner() is not null
                then 'learner:' || public.current_learner()::text
                when public.current_adult() is not null
                then 'adult:' || public.current_adult()::text
           end, 'UTF8')), 'hex')
$$;
revoke all on function public.library_reactor() from public, anon, authenticated;

/**
 * A project's reaction counts per kind (only kinds someone used) and the caller's own reaction.
 * Anyone may read a public project's counts; never who reacted.
 */
create function public.library_reactions_of(p_project text) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when p.id is null then null else jsonb_build_object(
    'counts', coalesce((select jsonb_object_agg(kind, n) from (
        select r.kind, count(*) as n from public.library_reactions r
         where r.project = p.id group by r.kind) c), '{}'::jsonb),
    'mine', (select r.kind from public.library_reactions r
              where r.project = p.id and r.reactor = public.library_reactor()),
    'can_react', (public.current_learner() is not null
                    and public.legal_switch_on('community_projects_children'))
                 or public.current_adult() is not null,
    'own', p.owner_learner is not distinct from public.current_learner() and p.owner_learner is not null
           or p.owner_adult is not distinct from public.current_adult() and p.owner_adult is not null)
  end
    from (select null) x
    left join public.library_projects p on p.id = p_project and public.library_is_public(p)
$$;

/**
 * React to a project: a new kind adds or changes the caller's reaction, the same kind (or null)
 * removes it. Returns the project's reactions as library_reactions_of does.
 */
create function public.library_react(p_project text, p_kind text) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_reactor text := public.library_reactor();
  p public.library_projects;
  v_was text;
begin
  if v_reactor is null then
    raise exception 'sign in to react' using errcode = '42501';
  end if;
  if public.current_learner() is not null
     and not public.legal_switch_on('community_projects_children') then
    raise exception 'reactions are not open to learners yet' using errcode = '42501';
  end if;
  if p_kind is not null and p_kind not in ('like', 'love', 'idea', 'wow', 'built') then
    raise exception 'not a reaction' using errcode = '22023';
  end if;
  select * into p from public.library_projects where id = p_project;
  if p.id is null or not public.library_is_public(p) then
    raise exception 'no such project' using errcode = 'P0002';
  end if;
  if (p.owner_learner is not null and p.owner_learner = public.current_learner())
     or (p.owner_adult is not null and p.owner_adult = public.current_adult()) then
    raise exception 'you cannot react to your own project' using errcode = '42501';
  end if;
  delete from public.library_reaction_taps where tapped_at < now() - interval '1 hour';
  if (select count(*) from public.library_reaction_taps t where t.reactor = v_reactor) >= 100 then
    raise exception 'too many reactions: try again later' using errcode = '54000';
  end if;
  insert into public.library_reaction_taps (reactor) values (v_reactor);

  select kind into v_was from public.library_reactions
   where project = p.id and reactor = v_reactor;
  if p_kind is null or p_kind = v_was then
    delete from public.library_reactions where project = p.id and reactor = v_reactor;
  else
    insert into public.library_reactions (project, reactor, kind) values (p.id, v_reactor, p_kind)
    on conflict (project, reactor) do update set kind = excluded.kind, reacted_at = now();
  end if;
  return public.library_reactions_of(p.id);
end
$$;

revoke all on function public.library_reactions_of(text) from public;
revoke all on function public.library_react(text, text) from public;
grant execute on function public.library_reactions_of(text) to anon, authenticated;
grant execute on function public.library_react(text, text) to authenticated;
