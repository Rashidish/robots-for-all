-- Modules MOD-g4as (docs/specs/modules.md §5.8, Event builder): the branding of outside
-- organisations on their events (event builder EV-26, the branding pack: migrations 0110, 0111,
-- 0177 and 0305) is a sub-switch of the competitions module in the module register's mirror
-- (migration 0187), with its site switch event_branding, on (packages/modules/src/limits.ts
-- SUB_SWITCHES; a test keeps the two the same). §5.8 lists it under the event builder; the pack is
-- set on a competition by its organiser, so it sits with competitions, like the big screen
-- (MOD-g4ar, migration 0506).
--   * It starts on, so nothing changes today.
--   * Read for the platform, a kind and the event's organising organisation
--     (competitions.organisation_id), so the owner can stop one organiser's branding.
--   * Off, the event shows as ours: competition_branding_of gives no pack from the template and
--     the organiser can't edit it, set_competition_branding refuses in plain words, and
--     certificates print in our design instead of the pack's.
--   * A foundation's own branding on its competitions (FO-4, FO-40) is the foundations module's,
--     not this switch's, and carries on.
--   * Nothing is deleted: the logos, name and colour stay and show again once it is on.

insert into public.module_subs (id, module, feature) values
  ('competitions.branding', 'competitions', 'event_branding');

/** Is the branding pack on for this event's organiser (MOD-g4as)? */
create function public.competition_branding_pack_on(p_id uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(public.module_sub_on('competitions.branding', c.organisation_id), false)
    from public.competitions c where c.id = p_id
$$;

/** The organiser sets the event's branding (migration 0110), now refused while it is off. */
create or replace function public.set_competition_branding(p_id uuid, p_organiser_logo text,
  p_outside_name text, p_outside_logo text, p_colour text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_colour text := lower(nullif(btrim(coalesce(p_colour, '')), ''));
begin
  if not public.organises_competition(p_id) then
    raise exception 'only the event''s organiser sets its branding' using errcode = '42501';
  end if;
  if not coalesce(public.competition_branding_pack_on(p_id), false) then
    raise exception 'event branding is switched off for now: the event shows as Robots For All'
      using errcode = '42501';
  end if;
  if public.competition_scoring_of(p_id) -> 'branding' is null then
    raise exception 'this event''s template has no branding' using errcode = '22023';
  end if;
  if v_colour is not null and not public.readable_on_white(v_colour) then
    raise exception 'that colour is too light to read on white: choose a darker one'
      using errcode = '22023';
  end if;
  insert into public.competition_branding (competition_id, organiser_logo, outside_name,
    outside_logo, colour, updated_by)
  values (p_id, p_organiser_logo, nullif(btrim(coalesce(p_outside_name, '')), ''), p_outside_logo,
    v_colour, auth.uid())
  on conflict (competition_id) do update
    set organiser_logo = excluded.organiser_logo, outside_name = excluded.outside_name,
        outside_logo = excluded.outside_logo, colour = excluded.colour,
        updated_by = excluded.updated_by, updated_at = now();
  perform public.write_audit('competitions.branding', 'competition:' || p_id, null,
    jsonb_build_object('organiser_logo', p_organiser_logo is not null,
      'outside_name', nullif(btrim(coalesce(p_outside_name, '')), ''),
      'outside_logo', p_outside_logo is not null, 'colour', v_colour), null);
end
$$;

/**
 * An event's branding (migration 0305: the brand lead), now without the template's pack while the
 * sub-switch is off for the organiser; a foundation's own branding still shows (FO-40).
 */
create or replace function public.competition_branding_of(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rules jsonb;
  v_lead uuid := (select c.brand_lead from public.competitions c where c.id = p_id);
  v_found jsonb;
  v_pack boolean := coalesce(public.competition_branding_pack_on(p_id), false);
begin
  if not public.can_see_competition(p_id) then
    raise exception 'this competition isn''t shown to you' using errcode = '42501';
  end if;
  v_found := case when v_lead is null then public.foundation_branding_of_competition(p_id)
    else (select jsonb_build_object('logo', b.logo, 'colour', b.colour)
            from public.organisations o
            join public.foundation_branding b on b.organisation_id = o.id
           where o.id = v_lead and o.kind::text = 'foundation'
             and (b.logo is not null or b.colour is not null)) end;
  v_rules := case when v_pack then public.competition_scoring_of(p_id) -> 'branding' end;
  if v_rules is null and v_found is not null then
    -- A foundation's own branding shows everywhere, with Robots For All smaller (FO-4, FO-40).
    v_rules := jsonb_build_object('on', jsonb_build_array('event_page', 'big_screen', 'badges',
      'sheets', 'certificates'), 'runs_on', true);
  end if;
  if v_rules is null then
    return null;
  end if;
  return jsonb_build_object(
    'on', v_rules -> 'on',
    'runs_on', coalesce((v_rules ->> 'runs_on')::boolean, true),
    'organiser', (select o.name from public.competitions c
                    join public.organisations o on o.id = coalesce(c.brand_lead, c.organisation_id)
                   where c.id = p_id),
    'organiser_logo', coalesce(b.organiser_logo, v_found ->> 'logo'),
    'outside_name', b.outside_name,
    'outside_logo', b.outside_logo,
    'colour', coalesce(b.colour, v_found ->> 'colour'),
    'can_edit', v_pack and public.organises_competition(p_id)
      and public.competition_scoring_of(p_id) -> 'branding' is not null
  ) from (select 1) one
    left join public.competition_branding b on b.competition_id = p_id and v_pack;
end
$$;

/** How an event's certificates print (migration 0177), in our design while the pack is off. */
create or replace function public.competition_certificate_design(p_award uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_rules jsonb;
  v_design text;
  v_found jsonb;
  v_pack boolean;
begin
  select competition_id into v_comp from public.competition_awards where id = p_award;
  if v_comp is null then
    return null;
  end if;
  v_rules := public.competition_scoring_of(v_comp);
  v_pack := coalesce(public.competition_branding_pack_on(v_comp), false);
  if not v_pack then
    v_rules := v_rules - 'branding';
  end if;
  v_found := public.foundation_branding_of_competition(v_comp);
  v_design := coalesce(v_rules -> 'certificates' ->> 'design', 'ours');
  if v_rules -> 'branding' is null and v_found is not null and v_design = 'ours' then
    -- A foundation's certificates carry its branding (FO-4, FO-40).
    v_design := 'branding';
  elsif not v_pack and v_design = 'branding' and v_found is not null then
    -- The pack is off but the foundation's own branding still prints (FO-40).
    v_design := 'branding';
  elsif v_design = 'branding'
     and not coalesce(v_rules -> 'branding' -> 'on' ? 'certificates', false) then
    -- The pack's design needs the pack on certificates; otherwise our design.
    v_design := 'ours';
  end if;
  return jsonb_build_object(
    'design', v_design,
    'taking_part', coalesce((v_rules -> 'certificates' ->> 'taking_part')::boolean, true),
    'places', coalesce((v_rules -> 'certificates' ->> 'places')::boolean, true),
    'awards', coalesce((v_rules -> 'certificates' ->> 'awards')::boolean, true),
    'branding', case when v_design = 'branding' then (
      select jsonb_build_object(
        'organiser', o.name,
        'organiser_logo', coalesce(case when v_pack then b.organiser_logo end, v_found ->> 'logo'),
        'outside_name', case when v_pack then b.outside_name end,
        'outside_logo', case when v_pack then b.outside_logo end,
        'colour', coalesce(case when v_pack then b.colour end, v_found ->> 'colour'),
        'runs_on', coalesce((v_rules -> 'branding' ->> 'runs_on')::boolean, true))
        from public.competitions c
        left join public.organisations o on o.id = c.organisation_id
        left join public.competition_branding b on b.competition_id = c.id
       where c.id = v_comp)
    end
  );
end
$$;

revoke all on function public.competition_branding_pack_on(uuid) from public, anon, authenticated;
