-- Community project library PL-c4a (docs/specs/project-library.md PL-8, §6 "Featured shelf"):
-- the featured shelf, chosen automatically each month by the files service's hourly job. A
-- project's score is the AI judge's latest quality score (1 to 5) × 10 plus its reactions,
-- weighted as the reaction points (👍 1, ❤️ 2, 💡 3, 🤩 4, 🛠️ 5; makers can't react to their
-- own). One project per maker, nothing featured in the three months before, and some places kept
-- for no-fee schools (quintiles 1 to 3) whatever their score. The number of places and the places
-- kept are owners' settings (audited). The shelf shows only projects that are still public.

alter table public.library_settings
  add column featured_places int not null default 12 check (featured_places between 3 and 30),
  add column featured_no_fee int not null default 4 check (featured_no_fee between 0 and 30),
  add constraint library_settings_no_fee_places check (featured_no_fee <= featured_places);

create table public.library_featured (
  -- The first day of the month the shelf is for.
  month date not null check (extract(day from month) = 1),
  project_id text not null references public.library_projects (id) on delete cascade,
  place int not null check (place between 1 and 30),
  -- Chosen for a place kept for no-fee schools (it may not have had the score otherwise).
  kept_place boolean not null default false,
  score int not null check (score >= 0),
  chosen_at timestamptz not null default now(),
  primary key (month, project_id),
  unique (month, place)
);
create index library_featured_project on public.library_featured (project_id, month desc);

alter table public.library_featured enable row level security;
revoke all on public.library_featured from public, anon, authenticated;

/** Whether a project comes from a no-fee school (a school of quintile 1, 2 or 3). */
create function public.library_no_fee(p public.library_projects) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.organisations o
                  where o.id = p.credit_org and o.kind = 'school' and o.quintile between 1 and 3)
$$;

/** A project's shelf score: the judge's latest quality × 10 plus its weighted reactions. */
create function public.library_shelf_score(p public.library_projects) returns int
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select d.quality from public.library_decisions d
                    where d.project_id = p.id and d.quality is not null
                    order by d.decided_at desc, d.id desc limit 1), 0) * 10
       + coalesce((select sum(case r.kind when 'like' then 1 when 'love' then 2
                                          when 'idea' then 3 when 'wow' then 4 else 5 end)
                     from public.library_reactions r where r.project = p.id), 0)::int
$$;

revoke all on function public.library_no_fee(public.library_projects),
  public.library_shelf_score(public.library_projects) from public, anon, authenticated;

/**
 * Chooses a month's shelf (the service role only: the files service's hourly job, so a new month
 * gets its shelf within the hour). Does nothing when that month already has one. Returns how many
 * projects it chose.
 */
create function public.library_feature_month(p_month date default null) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, now()::date))::date;
  s public.library_settings;
  v_count int;
begin
  perform pg_advisory_xact_lock(hashtext('library_feature_month'));
  if exists (select 1 from public.library_featured where month = v_month) then
    return 0;
  end if;
  select * into s from public.library_settings where id = 1;
  with candidates as (
    select p.id, p.published_at, public.library_shelf_score(p) as score,
           public.library_no_fee(p) as no_fee,
           coalesce('learner:' || p.owner_learner::text, 'adult:' || p.owner_adult::text) as maker
      from public.library_projects p
     where public.library_is_public(p)
       and not exists (select 1 from public.library_featured f
                        where f.project_id = p.id and f.month < v_month
                          and f.month >= (v_month - interval '3 months')::date)
  ), best as (
    select c.*, row_number() over (partition by c.maker
                                   order by c.score desc, c.published_at desc) as nth
      from candidates c
  ), kept as (
    select b.id, b.score, b.published_at, true as kept_place from best b
     where b.nth = 1 and b.no_fee
     order by b.score desc, b.published_at desc
     limit s.featured_no_fee
  ), rest as (
    select b.id, b.score, b.published_at, false as kept_place from best b
     where b.nth = 1 and b.id not in (select k.id from kept k)
     order by b.score desc, b.published_at desc
     limit s.featured_places - (select count(*) from kept)
  ), chosen as (
    select * from kept union all select * from rest
  )
  insert into public.library_featured (month, project_id, place, kept_place, score)
  select v_month, c.id, row_number() over (order by c.score desc, c.published_at desc),
         c.kept_place, c.score
    from chosen c;
  get diagnostics v_count = row_count;
  return v_count;
end
$$;
revoke all on function public.library_feature_month(date) from public, anon, authenticated;
grant execute on function public.library_feature_month(date) to service_role;

/** The month whose shelf shows now: the newest one chosen. */
create function public.library_shelf_month() returns date
language sql stable security definer
set search_path = ''
as $$
  select max(month) from public.library_featured where month <= now()::date
$$;
revoke all on function public.library_shelf_month() from public, anon, authenticated;

/** The shelf's places and the places kept for no-fee schools (owners, audited). */
create function public.library_featured_settings(p_places int, p_no_fee int) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sets the featured shelf' using errcode = '42501';
  end if;
  if p_places is null or p_no_fee is null or p_places not between 3 and 30
     or p_no_fee not between 0 and p_places then
    raise exception 'places 3 to 30, and no more kept places than places' using errcode = '22023';
  end if;
  update public.library_settings
     set featured_places = p_places, featured_no_fee = p_no_fee, updated_at = now()
   where id = 1;
  perform public.write_audit('library.featured_settings', 'library_settings', null,
    jsonb_build_object('places', p_places, 'no_fee', p_no_fee), null);
end
$$;
revoke all on function public.library_featured_settings(int, int) from public, anon;
grant execute on function public.library_featured_settings(int, int) to authenticated;

/** The back office's view of the shelf: the settings and the shelf showing now (staff only). */
create function public.library_featured_read()
returns table (places int, no_fee int, month date, shelf jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'back office only' using errcode = '42501';
  end if;
  return query
  select s.featured_places, s.featured_no_fee, public.library_shelf_month(),
         coalesce((select jsonb_agg(jsonb_build_object('project_id', f.project_id,
                     'title', p.title, 'place', f.place, 'kept_place', f.kept_place,
                     'score', f.score, 'public', public.library_is_public(p))
                     order by f.place)
                     from public.library_featured f
                     join public.library_projects p on p.id = f.project_id
                    where f.month = public.library_shelf_month()), '[]'::jsonb)
    from public.library_settings s where s.id = 1;
end
$$;
revoke all on function public.library_featured_read() from public, anon;
grant execute on function public.library_featured_read() to authenticated;

/** Published projects, newest first (as in 0147), with their place on the shelf showing now. */
drop function public.library_public_list(int);
create function public.library_public_list(p_limit int default 200)
returns table (id text, title text, description text, difficulty int, phase int, grades int[],
  machines text[], electronics text[], parts jsonb, adult_help boolean, photo uuid,
  has_program boolean, credit_name text, credit_org text, published_at timestamptz,
  featured int)
language sql stable security definer
set search_path = ''
as $$
  select p.id, p.title, p.description, p.difficulty, p.phase, p.grades, p.machines,
         p.electronics, p.parts, p.adult_help, p.photo_items[1], p.code_item is not null,
         p.credit_name, public.library_credit_org(p), p.published_at,
         (select f.place from public.library_featured f
           where f.project_id = p.id and f.month = public.library_shelf_month())
    from public.library_projects p
   where public.library_is_public(p)
   order by p.published_at desc
   limit greatest(1, least(coalesce(p_limit, 200), 500))
$$;
revoke all on function public.library_public_list(int) from public, anon, authenticated;
grant execute on function public.library_public_list(int) to anon, authenticated;

/** One published project for its page (as in 0150), with the newest month it was featured. */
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
           'program', p.code_item, 'credit_name', p.credit_name,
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
                         where f.project_id = p.id and f.month <= now()::date))
    from public.library_projects p
   where p.id = p_id and public.library_is_public(p)
$$;
