-- Save as my template (event builder EV-59): an organiser saves an event's cart as their own
-- template to reuse (next year's event). It is kept in the event's organisation, seen and used
-- only by the organisation's organisers, and needs no review by us because nobody else sees it
-- (sharing it with others is EV-60, reviewed first). A template holds item ids only: no people,
-- no teams, no children's data.

create table public.my_event_templates (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  items text[] not null check (cardinality(items) between 1 and 60),
  saved_from uuid references public.competitions (id) on delete set null,
  saved_by uuid references auth.users (id) on delete set null,
  saved_at timestamptz not null default now(),
  unique (organisation_id, name)
);
alter table public.my_event_templates enable row level security;
revoke all on public.my_event_templates from public, anon, authenticated;

/** The event's organisation, for an organiser of the event; raises otherwise. */
create function public.my_templates_org(p_comp uuid) returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the organiser saves the event''s templates' using errcode = '42501';
  end if;
  select c.organisation_id into v_org from public.competitions c where c.id = p_comp;
  if v_org is null then
    raise exception 'templates are kept in an organisation; this event has none'
      using errcode = '22023';
  end if;
  return v_org;
end
$$;

/** The organisation's own templates, newest first. */
create function public.my_event_templates(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid := public.my_templates_org(p_comp);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'name', m.name,
                     'items', to_jsonb(m.items), 'saved_at', m.saved_at) order by m.saved_at desc)
                     from public.my_event_templates m where m.organisation_id = v_org), '[]');
end
$$;

/**
 * Saves the cart as a template of the organisation; the same name replaces the one saved
 * before. Items must be event services; at most 50 templates per organisation.
 */
create function public.save_my_event_template(p_comp uuid, p_name text, p_items text[])
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_org uuid := public.my_templates_org(p_comp);
  v_items text[];
  v_id uuid;
begin
  select array_agg(x order by n) into v_items
    from (select distinct on (x) x, n from unnest(p_items) with ordinality as u (x, n)
           order by x, n) d;
  if v_items is null or exists (select 1 from unnest(v_items) x
                                  where not exists (select 1 from public.event_services s
                                                     where s.id = x)) then
    raise exception 'a template holds event services only' using errcode = '22023';
  end if;
  if (select count(*) from public.my_event_templates m
       where m.organisation_id = v_org and m.name <> btrim(p_name)) >= 50 then
    raise exception 'an organisation keeps at most 50 templates' using errcode = '22023';
  end if;
  insert into public.my_event_templates (organisation_id, name, items, saved_from, saved_by)
  values (v_org, btrim(p_name), v_items, p_comp, public.current_adult())
  on conflict (organisation_id, name) do update
    set items = excluded.items, saved_from = excluded.saved_from,
        saved_by = excluded.saved_by, saved_at = now()
  returning id into v_id;
  perform public.write_audit('events.template_saved', 'competition:' || p_comp, null,
    jsonb_build_object('template', v_id, 'items', cardinality(v_items)), null);
  return v_id;
end
$$;

/** Deletes one of the organisation's templates. */
create function public.delete_my_event_template(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_org uuid := public.my_templates_org(p_comp);
begin
  delete from public.my_event_templates m where m.id = p_id and m.organisation_id = v_org;
  if not found then
    raise exception 'no such template' using errcode = '22023';
  end if;
  perform public.write_audit('events.template_deleted', 'competition:' || p_comp, null,
    jsonb_build_object('template', p_id), null);
end
$$;

revoke all on function public.my_templates_org(uuid), public.my_event_templates(uuid),
  public.save_my_event_template(uuid, text, text[]),
  public.delete_my_event_template(uuid, uuid) from public, anon, authenticated;
grant execute on function public.my_event_templates(uuid),
  public.save_my_event_template(uuid, text, text[]),
  public.delete_my_event_template(uuid, uuid) to authenticated;
