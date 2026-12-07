-- Event builder EV-f part 1 (docs/specs/event-builder.md EV-26): the branding pack. Robots For
-- All sells event hosting as a service, so an outside organisation's events carry its branding
-- (owner decision 2026-12-06, CLAUDE.md §10 exception): the organiser's logo, an outside body's
-- name and logo, and one colour, on the places the template's branding block names. Logos are
-- small data URLs (PNG or SVG, as sponsors, CPT-7), shown only in <img> from our own domain; the
-- colour must pass WCAG AA contrast (4.5:1) on white, checked here as on the page.

/** Is a #rrggbb colour readable on white (WCAG 2.2 contrast at least 4.5:1)? */
create function public.readable_on_white(p_colour text) returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  ch numeric[];
  lum numeric := 0;
  w numeric[] := array[0.2126, 0.7152, 0.0722];
  c numeric;
  i int;
begin
  if p_colour is null or p_colour !~ '^#[0-9a-f]{6}$' then
    return false;
  end if;
  for i in 1 .. 3 loop
    c := ('x' || lpad(substr(p_colour, 2 * i, 2), 8, '0'))::bit(32)::int / 255.0;
    c := case when c <= 0.04045 then c / 12.92 else ((c + 0.055) / 1.055) ^ 2.4 end;
    lum := lum + w[i] * c;
  end loop;
  return 1.05 / (lum + 0.05) >= 4.5;
end
$$;

create table public.competition_branding (
  competition_id uuid primary key references public.competitions (id) on delete cascade,
  organiser_logo text check (organiser_logo is null or (char_length(organiser_logo) <= 40000
    and organiser_logo ~ '^data:image/(png|svg\+xml);base64,[A-Za-z0-9+/=]+$')),
  outside_name text check (outside_name is null or char_length(btrim(outside_name)) between 2 and 80),
  outside_logo text check (outside_logo is null or (char_length(outside_logo) <= 40000
    and outside_logo ~ '^data:image/(png|svg\+xml);base64,[A-Za-z0-9+/=]+$')),
  colour text check (colour is null or public.readable_on_white(colour)),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.competition_branding enable row level security;
revoke all on public.competition_branding from public, anon, authenticated;

/**
 * The organiser sets the event's branding (only when its template has the branding block). Null
 * clears a field. Audited, without the logos themselves.
 */
create function public.set_competition_branding(p_id uuid, p_organiser_logo text,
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
 * An event's branding for its pages, big screen, badges, sheets and certificates: where it shows
 * (the template's branding block), whether "Runs on Robots For All" shows, the organisation's name,
 * the logos and the colour. Null when the template has no branding. Anyone who may see the event.
 */
create function public.competition_branding_of(p_id uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_rules jsonb;
begin
  if not public.can_see_competition(p_id) then
    raise exception 'this competition isn''t shown to you' using errcode = '42501';
  end if;
  v_rules := public.competition_scoring_of(p_id) -> 'branding';
  if v_rules is null then
    return null;
  end if;
  return jsonb_build_object(
    'on', v_rules -> 'on',
    'runs_on', coalesce((v_rules ->> 'runs_on')::boolean, true),
    'organiser', (select o.name from public.competitions c
                    join public.organisations o on o.id = c.organisation_id where c.id = p_id),
    'organiser_logo', b.organiser_logo,
    'outside_name', b.outside_name,
    'outside_logo', b.outside_logo,
    'colour', b.colour,
    'can_edit', public.organises_competition(p_id)
  ) from (select 1) one
    left join public.competition_branding b on b.competition_id = p_id;
end
$$;

revoke all on function public.readable_on_white(text),
  public.set_competition_branding(uuid, text, text, text, text),
  public.competition_branding_of(uuid)
  from public, anon, authenticated;
grant execute on function public.readable_on_white(text) to anon, authenticated;
grant execute on function public.set_competition_branding(uuid, text, text, text, text)
  to authenticated;
grant execute on function public.competition_branding_of(uuid) to anon, authenticated;
