-- The Build TB-g (docs/specs/the-build.md TB-6; the-build-design §4.1): intake cards fill the
-- learners' child-safe slots. A Wider world item a newsletter writer marked child-safe (In the news
-- or From our community, migration 0381) may also name one slot of the learners' edition:
-- News in brief (with a place), Learners who did it (with a place) or Coming up (with the event's
-- date). The Build's editor reads the queued ones with "Add child-safe cards" and fills empty slots
-- for a person to check; the slot limits and every approval check still apply. Only the owner or
-- communications choose a slot; an item that stops being child-safe loses its slot.

alter table public.newsletter_wider
  add column learners_slot text check (learners_slot in ('news', 'did', 'coming')),
  add column learners_place text check (char_length(learners_place) between 1 and 32),
  add column learners_date date,
  add check (learners_slot is null or child_safe),
  add check (learners_slot is distinct from 'coming' or learners_date is not null);

/** An item that is no longer child-safe leaves the learners' edition. */
create function public.newsletter_wider_slot_clear() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.child_safe then
    new.learners_slot := null;
    new.learners_place := null;
    new.learners_date := null;
  end if;
  return new;
end
$$;
create trigger newsletter_wider_slot_clear before insert or update on public.newsletter_wider
  for each row execute function public.newsletter_wider_slot_clear();

/**
 * Names the learners' slot of a child-safe item (or none, with p_slot null): a place for News in
 * brief and Learners who did it, the event's date for Coming up. Owner or communications only.
 */
create function public.newsletter_wider_slot(
  p_id uuid, p_slot text, p_place text, p_date date
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_place text := nullif(btrim(coalesce(p_place, '')), '');
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications choose a learners'' slot'
      using errcode = '42501';
  end if;
  if p_slot is not null and p_slot not in ('news', 'did', 'coming') then
    raise exception 'News in brief, Learners who did it or Coming up' using errcode = '22023';
  end if;
  if p_slot is not null and not exists (
    select 1 from public.newsletter_wider w where w.id = p_id and w.child_safe
  ) then
    raise exception 'only a child-safe item goes into the learners'' edition'
      using errcode = '22023';
  end if;
  if p_slot = 'coming' and p_date is null then
    raise exception 'Coming up needs the event''s date' using errcode = '22023';
  end if;
  update public.newsletter_wider w
     set learners_slot = p_slot,
         learners_place = case when p_slot in ('news', 'did') then v_place end,
         learners_date = case when p_slot = 'coming' then p_date end,
         updated_at = now()
   where w.id = p_id;
  if not found then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
  perform public.write_audit('newsletter.wider_slot', 'newsletter_wider:' || p_id, null,
    jsonb_build_object('slot', p_slot), null);
end
$$;

/**
 * The queued child-safe items with a learners' slot, oldest first, for The Build's editor: the
 * headline, lines, place or date, and where it came from as words (the organisation's name, else
 * the link's site name; never the link itself, the learners' edition has no outside links).
 */
create function public.newsletter_wider_learners() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', w.id, 'slot', w.learners_slot, 'headline', w.headline, 'lines', w.lines,
      'place', w.learners_place, 'date', w.learners_date,
      'source', coalesce(o.name, substring(w.link from '^https://(?:www\.)?([a-z0-9.-]+)'),
        case when w.link like '/%' then 'Robots For All' end))
      order by w.created_at)
    from public.newsletter_wider w
    left join public.fr_organisations o on o.id = w.organisation_id
   where w.status = 'queued' and w.child_safe and w.learners_slot is not null), '[]'::jsonb);
end
$$;

/** The queue as before (migration 0381), with each item's learners' slot. */
create or replace function public.newsletter_wider_list() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.newsletter_wider_can() then
    raise exception 'only the owner, communications or fundraising' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', w.id, 'section', w.section, 'headline', w.headline, 'lines', w.lines,
        'link', w.link, 'child_safe', w.child_safe, 'status', w.status,
        'organisation', o.name, 'organisation_id', w.organisation_id,
        'learners_slot', w.learners_slot, 'learners_place', w.learners_place,
        'learners_date', w.learners_date,
        'created_at', w.created_at) order by w.status <> 'queued', w.created_at desc)
      from public.newsletter_wider w
      left join public.fr_organisations o on o.id = w.organisation_id
     where w.status = 'queued' or w.updated_at > now() - interval '60 days'), '[]'::jsonb),
    'calls', coalesce((select jsonb_agg(jsonb_build_object(
        'id', p.id, 'title', p.title, 'organisation', o.name, 'deadline', p.deadline,
        'link', p.link, 'pays_for', p.pays_for) order by p.deadline nulls last, p.title)
      from public.fr_opportunities p
      join public.fr_organisations o on o.id = p.organisation_id
     where o.card = 'kept' and p.status = 'open' and not p.pending
       and (p.deadline is null or p.deadline >= current_date)), '[]'::jsonb));
end
$$;

revoke all on function public.newsletter_wider_slot_clear() from public, anon, authenticated;
revoke all on function public.newsletter_wider_slot(uuid, text, text, date),
  public.newsletter_wider_learners() from public, anon;
grant execute on function public.newsletter_wider_slot(uuid, text, text, date),
  public.newsletter_wider_learners() to authenticated;
