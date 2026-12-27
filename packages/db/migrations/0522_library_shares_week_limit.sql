-- Modules MOD-g4ay (docs/specs/modules.md §5.8, Community project library): shares per learner
-- per week. A maker could share as many new projects to the library as they liked (project
-- library PL-1, migrations 0143 and 0217). It is now a limit in the register,
-- community_projects.shares_per_week, a quota per person over the last 7 days, set from
-- Modules → Limits for the platform, a kind of organisation or one organisation (the
-- organisation the share is credited to: a learner's school or club, or the adult's chosen
-- organisation), between 0 and 50.
--   * Counted per maker (a learner, or an adult sharing directly), from the new projects they
--     first shared in the last 7 days. A re-share of the same project after changes were asked
--     for is not a new share and is never counted or refused, so nobody is stuck halfway.
--   * The default is 50, the ceiling, so nothing changes until someone sets a value; 0 takes no
--     new share for that level, like the sharing sub-switch (MOD-g4t) but for new projects only.
--   * Past it, the share is refused in plain words; projects already shared stay as they are.
--   * Nothing is deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values ('community_projects.shares_per_week', 'community_projects', null, 'quota', 'count',
    'person', 'week', 'max', 50, 0, 50, false, array['platform', 'kind', 'organisation'],
    'library_share (0217)');

-- When a project was first shared: shared_at moves with every re-share (migration 0217).
alter table public.library_projects
  add column first_shared_at timestamptz not null default now();
update public.library_projects set first_shared_at = shared_at;

create index library_projects_learner_week on public.library_projects (owner_learner, first_shared_at)
  where owner_learner is not null;
create index library_projects_adult_week on public.library_projects (owner_adult, first_shared_at)
  where owner_adult is not null;

/** The most new projects a maker may share in 7 days, for the organisation it is credited to. */
create function public.library_shares_week_limit(p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select least(50, greatest(0,
    public.module_limit_value('community_projects.shares_per_week', p_org)))::int
$$;
revoke all on function public.library_shares_week_limit(uuid) from public, anon;
grant execute on function public.library_shares_week_limit(uuid) to authenticated;

/** A new share counts the maker's new shares in the last 7 days (MOD-g4ay); re-shares pass. */
create function public.library_shares_week_guard() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_most int;
  v_made int;
begin
  -- BEFORE INSERT also fires for library_share's insert ... on conflict: a project already in
  -- the library is a re-share, which is never counted or refused.
  if exists (select 1 from public.library_projects p where p.id = new.id) then
    return new;
  end if;
  new.first_shared_at := now();
  v_most := public.library_shares_week_limit(new.credit_org);
  select count(*) into v_made
    from public.library_projects p
   where p.first_shared_at > now() - interval '7 days'
     and ((new.owner_learner is not null and p.owner_learner = new.owner_learner)
       or (new.owner_adult is not null and p.owner_adult = new.owner_adult));
  if v_most = 0 then
    raise exception 'new projects aren''t being taken this week: share this one in a few days'
      using errcode = '22023';
  end if;
  if v_made >= v_most then
    raise exception 'you can share % new projects a week and have shared them this week: share this one in a few days', v_most
      using errcode = '22023';
  end if;
  return new;
end
$$;
revoke all on function public.library_shares_week_guard() from public, anon, authenticated;

create trigger library_shares_week_guard before insert on public.library_projects
  for each row execute function public.library_shares_week_guard();
