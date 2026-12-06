-- Event builder EV-c part 3 (docs/specs/event-builder.md EV-30, EV-5; owner decision 2026-12-06):
-- external organisers are a new kind of organisation, 'organiser' (a provincial body, an NGO, a
-- chapter of an outside competition). Owner rule: nobody runs an event or takes part until they
-- are verified and their consent is received:
--   * an organiser organisation can be registered only while the guest_teams legal switch is on;
--     it runs events only once the back office verifies it, never holds classes, and runs events
--     only from templates published to organisers;
--   * a guest team is approved (and so takes part) only once every member's consents are
--     recorded; an event without list approval approves a team when its last consent arrives.
-- Templates published in the back office are recorded in event_templates (id, version and the
-- format they run on), so an event can be made from one and keeps its version (EV-5).
-- Note: 'organiser' is compared as text in this file; a new enum value can't be used as a literal
-- in the transaction that adds it.

alter type public.organisation_kind add value if not exists 'organiser';

create function public.is_organiser_org(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.organisations where id = p_org and kind::text = 'organiser')
$$;

-- --- Organiser organisations ----------------------------------------------------------------

/** A new organiser organisation needs the guest_teams legal switch (EV-30 waits for the lawyer). */
create function public.organiser_guard_org() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind::text = 'organiser' then
    if tg_op = 'INSERT' or old.kind::text <> 'organiser' then
      perform public.guest_switch_check();
    end if;
  elsif tg_op = 'UPDATE' and old.kind::text = 'organiser' then
    raise exception 'an event organiser stays an event organiser' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger organisations_organiser_guard
  before insert or update of kind on public.organisations
  for each row execute function public.organiser_guard_org();

/** Event organisers run events; they never hold classes of learners. */
create function public.organiser_guard_class() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_organiser_org(new.organisation_id) then
    raise exception 'an event organiser doesn''t hold classes' using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger classes_organiser_guard
  before insert or update of organisation_id on public.classes
  for each row execute function public.organiser_guard_class();

/**
 * An event organiser's competitions: only once the organisation is verified, and only from a
 * template published to organisers (every format but remote builds has one).
 */
create function public.organiser_guard_competition() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_organiser_org(new.organisation_id) then
    -- Verified before it makes or opens an event.
    if (tg_op = 'INSERT' or (new.status = 'open' and old.status <> 'open'))
       and not exists (select 1 from public.organisations
                        where id = new.organisation_id and verified_at is not null) then
      raise exception 'an event organiser runs events once Robots For All has verified it'
        using errcode = '42501';
    end if;
    -- A published template when the event is made or its template changes (an open event keeps
    -- its version even if the template is later withdrawn, EV-5).
    if (tg_op = 'INSERT' or (new.template_id, new.template_version)
          is distinct from (old.template_id, old.template_version))
       and (new.template_id is null or not exists (
         select 1 from public.event_templates t
          where t.id = new.template_id and t.version = new.template_version and t.available)) then
      raise exception 'an event organiser runs events from a published template'
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$$;

-- Organisers organise their own events, as a club's staff do.
create or replace function public.can_organise(p_org uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.is_org_staff(p_org, true)
      or exists (select 1 from public.organisations o
                  where o.id = p_org and o.kind::text in ('club', 'organiser')
                    and public.is_org_staff(p_org))
      or (public.is_org_staff(p_org) and exists (
            select 1 from public.competition_organisers c
             where c.organisation_id = p_org and c.user_id = public.current_adult()))
$$;

-- --- Templates published to organisers --------------------------------------------------------

create table public.event_templates (
  id text not null check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 60),
  version smallint not null check (version >= 1),
  format public.competition_format not null,
  available boolean not null default true,
  recorded_at timestamptz not null default now(),
  recorded_by uuid references auth.users (id) on delete set null,
  primary key (id, version)
);
alter table public.event_templates enable row level security;
revoke all on public.event_templates from anon, authenticated;
create policy read on public.event_templates for select to authenticated using (true);
grant select on public.event_templates to authenticated;

-- Today's six formats are built-in templates at version 1 (EV-6, migration 0101).
insert into public.event_templates (id, version, format)
select public.format_template(f), 1, f
  from unnest(enum_range(null::public.competition_format)) f
 where public.format_template(f) is not null;

/**
 * A competition manager records a template version published in the back office (after its
 * approval merges), or takes it away from new events (existing events keep it, EV-5).
 */
create function public.record_event_template(p_id text, p_version int,
  p_format public.competition_format, p_available boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only competition managers publish event templates' using errcode = '42501';
  end if;
  insert into public.event_templates (id, version, format, available, recorded_by)
    values (p_id, p_version, p_format, p_available, auth.uid())
    on conflict (id, version) do update
      set available = excluded.available, recorded_at = now(), recorded_by = excluded.recorded_by
      where public.event_templates.format = excluded.format;
  if not found then
    raise exception 'that template version runs as another format' using errcode = '22023';
  end if;
  perform public.write_audit('events.template_' || case when p_available then 'published'
    else 'withdrawn' end, 'event_template:' || p_id,
    null, jsonb_build_object('version', p_version, 'format', p_format), null);
end
$$;

-- A draft's template can change to another published template of its format (the trigger from
-- 0101 otherwise keeps the template it was created with).
create or replace function public.competition_template() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- A new competition starts from its format's built-in template (set_competition_template
    -- changes it while it is a draft).
    new.template_id := public.format_template(new.format);
    new.template_version := case when new.template_id is not null then 1 end;
  elsif new.format is distinct from old.format then
    new.template_id := public.format_template(new.format);
    new.template_version := case when new.template_id is not null then 1 end;
  elsif old.status = 'draft' and (new.template_id, new.template_version)
        is distinct from (old.template_id, old.template_version)
        and exists (select 1 from public.event_templates t
                     where t.id = new.template_id and t.version = new.template_version
                       and t.format = new.format and t.available) then
    null; -- set_competition_template checked it
  else
    -- Kept from creation (EV-5).
    new.template_id := old.template_id;
    new.template_version := old.template_version;
  end if;
  return new;
end;
$$;

-- After the template trigger (alphabetical order: competitions_template runs first).
create trigger competitions_up_organiser_guard
  before insert or update on public.competitions
  for each row execute function public.organiser_guard_competition();

/** The organiser chooses the published template a draft runs from (EV-30, EV-5). */
create function public.set_competition_template(p_id uuid, p_template text, p_version int)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  c public.competitions;
begin
  select * into c from public.competitions where id = p_id;
  if c.id is null or not public.organises_competition(p_id) then
    raise exception 'you don''t organise this competition' using errcode = '42501';
  end if;
  if c.status <> 'draft' then
    raise exception 'only a draft can change its template' using errcode = '22023';
  end if;
  if not exists (select 1 from public.event_templates t where t.id = p_template
                   and t.version = p_version and t.format = c.format and t.available) then
    raise exception 'that template isn''t published for this kind of competition'
      using errcode = '22023';
  end if;
  update public.competitions set template_id = p_template, template_version = p_version
   where id = p_id;
  perform public.write_audit('events.template_chosen', 'competition:' || p_id, null,
    jsonb_build_object('template', p_template, 'version', p_version), null);
end
$$;

-- --- Consent before taking part -----------------------------------------------------------------

/** A guest team is approved only once every member's consents are recorded (owner rule). */
create function public.guest_team_consent_guard() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    -- Never approved on registration: its consents come after.
    new.status := 'waiting';
  elsif new.status = 'approved' and old.status <> 'approved'
        and public.guest_consents_missing(new.id) > 0 then
    raise exception 'a team takes part once every member''s consents are recorded'
      using errcode = '22023';
  end if;
  return new;
end
$$;
create trigger guest_teams_consent_guard
  before insert or update of status on public.guest_teams
  for each row execute function public.guest_team_consent_guard();

/** Without list approval, a team is approved when its last consent is recorded. */
create function public.guest_consent_approves() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  g public.guest_teams;
begin
  select t.* into g from public.guest_teams t
    join public.guest_members m on m.team_id = t.id where m.id = new.member_id;
  if g.status = 'waiting' and not g.needs_check
     and public.guest_consents_missing(g.id) = 0
     and not coalesce((select (c.event_settings #>> '{registration,approval}')::boolean
                         from public.competitions c where c.id = g.competition_id), true) then
    update public.guest_teams set status = 'approved' where id = g.id;
  end if;
  return null;
end
$$;
create trigger guest_consents_approve
  after insert or update on public.guest_consents
  for each row execute function public.guest_consent_approves();

revoke all on function public.is_organiser_org(uuid), public.organiser_guard_org(),
  public.organiser_guard_class(), public.organiser_guard_competition(),
  public.record_event_template(text, int, public.competition_format, boolean),
  public.set_competition_template(uuid, text, int), public.guest_team_consent_guard(),
  public.guest_consent_approves()
  from public, anon;
revoke all on function public.organiser_guard_org(), public.organiser_guard_class(),
  public.organiser_guard_competition(), public.guest_team_consent_guard(),
  public.guest_consent_approves()
  from authenticated;
grant execute on function public.record_event_template(text, int, public.competition_format, boolean),
  public.set_competition_template(uuid, text, int) to authenticated;

-- The organiser's view of an event (migration 0104) also says which template version it runs.
drop function public.event_setup(uuid);
create function public.event_setup(p_id uuid)
returns table (template_id text, template_version smallint, status text, settings jsonb,
  event_year smallint, guest_code text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.runs_competition(p_id) then
    raise exception 'only this competition''s organisers see its settings' using errcode = '42501';
  end if;
  return query
    select c.template_id, c.template_version, c.status, c.event_settings, c.event_year,
           c.guest_code
      from public.competitions c where c.id = p_id;
end
$$;
revoke all on function public.event_setup(uuid) from public, anon;
grant execute on function public.event_setup(uuid) to authenticated;
