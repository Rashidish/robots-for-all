-- Event templates (event builder spec EV-5, EV-6; ADR-0026): every competition records the template
-- it was created from and that template's version, so a newer version never changes an event
-- already open. Today's formats are the built-in templates in content/events (packages/events
-- FORMAT_TEMPLATES holds the same map, and its tests check it). build_remote has no template yet.

create function public.format_template(p_format public.competition_format) returns text
language sql immutable
set search_path = ''
as $$
  select case p_format
    when 'sim_challenge' then 'simulator-challenge'
    when 'season_run' then 'season-skills-run'
    when 'maze_day' then 'surprise-maze-day'
    when 'robot_timed' then 'timed-run'
    when 'robot_showcase' then 'showcase'
    when 'robot_match' then 'robot-matches'
  end
$$;

alter table public.competitions
  add column template_id text check (template_id ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add column template_version smallint check (template_version >= 1),
  add constraint competitions_template check ((template_id is null) = (template_version is null));

update public.competitions
   set template_id = public.format_template(format),
       template_version = case when public.format_template(format) is not null then 1 end;

/** Links a new competition (or a draft whose format changed) to its format's built-in template. */
create function public.competition_template() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.format is distinct from old.format then
    new.template_id := public.format_template(new.format);
    new.template_version := case when new.template_id is not null then 1 end;
  else
    -- Kept from creation (EV-5): only a new format links a new template.
    new.template_id := old.template_id;
    new.template_version := old.template_version;
  end if;
  return new;
end;
$$;

create trigger competitions_template
  before insert or update on public.competitions
  for each row execute function public.competition_template();

revoke all on function public.competition_template() from public, anon, authenticated;
