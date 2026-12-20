-- Shared templates (event builder EV-60, EV-l1): an organiser offers one of their organisation's
-- own templates (EV-59, migration 0291) to other organisers. A competition manager reviews it
-- before it is listed (as EV-3), it is credited to the organisation that made it, and it can be
-- taken down at once, by its organisation or by a competition manager.
-- An offer is a copy taken when it is made (name, a line about it, the items), so later changes
-- to the organisation's own template never reach a listed one without a new review. A template
-- holds item ids only: no people, no teams, no children's data.
-- Foundations' templates stay in their workspace (EV-66): sharing them waits for the licence
-- rules and the lawyer (§3.10), so a foundation can't offer one yet.

create table public.shared_event_templates (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  -- The organisation's own template it was copied from (kept when that one is deleted).
  template_id uuid references public.my_event_templates (id) on delete set null,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  about text not null check (char_length(btrim(about)) between 10 and 300),
  items text[] not null check (cardinality(items) between 1 and 60),
  -- in_review → listed or declined; listed → taken_down (by the organisation or a manager).
  status text not null default 'in_review'
    check (status in ('in_review', 'listed', 'declined', 'taken_down')),
  offered_by uuid references auth.users (id) on delete set null,
  offered_at timestamptz not null default now(),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewed_at timestamptz,
  -- The reviewer's note to the organiser (why it was declined), or why it was taken down.
  note text check (char_length(note) <= 300),
  uses integer not null default 0 check (uses >= 0)
);
create index shared_event_templates_org on public.shared_event_templates (organisation_id);
create index shared_event_templates_status on public.shared_event_templates (status);
-- One live offer per template of the organisation.
create unique index shared_event_templates_live on public.shared_event_templates (template_id)
  where status in ('in_review', 'listed');
alter table public.shared_event_templates enable row level security;
revoke all on public.shared_event_templates from public, anon, authenticated;

/** The organisation's offers (any status), newest first, for an organiser of the event. */
create function public.my_shared_templates(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_org uuid := public.my_templates_org(p_comp);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'template', s.template_id,
                     'name', s.name, 'about', s.about, 'items', to_jsonb(s.items),
                     'status', s.status, 'note', s.note, 'uses', s.uses,
                     'offered_at', s.offered_at) order by s.offered_at desc)
                     from public.shared_event_templates s where s.organisation_id = v_org), '[]');
end
$$;

/** Offers one of the organisation's templates to others, for review. Returns the offer's id. */
create function public.offer_event_template(p_comp uuid, p_template uuid, p_about text)
returns uuid
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_org uuid := public.my_templates_org(p_comp);
  m public.my_event_templates;
  v_about text := btrim(coalesce(p_about, ''));
  v_id uuid;
begin
  if exists (select 1 from public.organisations o where o.id = v_org and o.kind = 'foundation') then
    raise exception 'a foundation''s templates stay in its workspace' using errcode = '42501';
  end if;
  select * into m from public.my_event_templates t where t.id = p_template and t.organisation_id = v_org;
  if m.id is null then raise exception 'no such template' using errcode = '22023'; end if;
  if char_length(v_about) not between 10 and 300 or public.words_flagged(v_about)
     or public.words_flagged(m.name) then
    raise exception 'say in 10 to 300 letters what the template is for' using errcode = '22023';
  end if;
  if exists (select 1 from public.shared_event_templates s
              where s.template_id = m.id and s.status in ('in_review', 'listed')) then
    raise exception 'this template is already offered: take it down first to offer it again'
      using errcode = '22023';
  end if;
  if (select count(*) from public.shared_event_templates s
       where s.organisation_id = v_org and s.status in ('in_review', 'listed')) >= 10 then
    raise exception 'an organisation offers at most 10 templates' using errcode = '22023';
  end if;
  insert into public.shared_event_templates (organisation_id, template_id, name, about, items,
      offered_by)
    values (v_org, m.id, m.name, v_about, m.items, public.current_adult())
    returning id into v_id;
  perform public.write_audit('events.template_offered', 'shared_event_template:' || v_id, null,
    jsonb_build_object('organisation', v_org, 'items', cardinality(m.items)), null);
  return v_id;
end
$$;

/** The organisation takes its offer down at once (listed or still in review). */
create function public.take_down_my_shared_template(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_org uuid := public.my_templates_org(p_comp);
begin
  update public.shared_event_templates
     set status = 'taken_down', note = 'Taken down by its organisation.'
   where id = p_id and organisation_id = v_org and status in ('in_review', 'listed');
  if not found then raise exception 'no offer to take down' using errcode = '22023'; end if;
  perform public.write_audit('events.template_taken_down', 'shared_event_template:' || p_id, null,
    jsonb_build_object('by', 'organisation'), null);
end
$$;

/**
 * Listed templates, most used first, for an organiser of an event (p_comp), to use in its cart:
 * name, about, items and the organisation it is credited to. Never who offered it.
 */
create function public.listed_event_templates(p_comp uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser sees shared templates' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name,
                     'about', s.about, 'items', to_jsonb(s.items), 'by', o.name,
                     'uses', s.uses) order by s.uses desc, s.reviewed_at desc)
                     from public.shared_event_templates s
                     join public.organisations o on o.id = s.organisation_id
                    where s.status = 'listed'), '[]');
end
$$;

/** Counts a use of a listed template in an event's cart (for the credit). */
create function public.count_shared_template_use(p_comp uuid, p_id uuid) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  if not public.confirms_results(p_comp) then
    raise exception 'only the event''s organiser uses shared templates' using errcode = '42501';
  end if;
  update public.shared_event_templates set uses = uses + 1
   where id = p_id and status = 'listed'
     and organisation_id is distinct from (select c.organisation_id from public.competitions c
                                            where c.id = p_comp);
end
$$;

-- --- Back office (competition managers) -------------------------------------------------------

/** Offers to review and listed templates, oldest offer first (competition managers). */
create function public.shared_templates_review() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name,
                     'about', s.about, 'items', to_jsonb(s.items), 'status', s.status,
                     'organisation', o.name, 'kind', o.kind, 'offered_at', s.offered_at,
                     'uses', s.uses, 'note', s.note) order by s.status <> 'in_review', s.offered_at)
                     from public.shared_event_templates s
                     join public.organisations o on o.id = s.organisation_id
                    where s.status in ('in_review', 'listed')), '[]');
end
$$;

/** Lists or declines an offer in review (competition managers; a decline needs a note). */
create function public.review_shared_template(p_id uuid, p_list boolean, p_note text)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  if not coalesce(p_list, false) and (v_note is null or char_length(v_note) not between 10 and 300) then
    raise exception 'say in 10 to 300 letters why it is declined' using errcode = '22023';
  end if;
  update public.shared_event_templates
     set status = case when coalesce(p_list, false) then 'listed' else 'declined' end,
         reviewed_by = auth.uid(), reviewed_at = now(), note = v_note
   where id = p_id and status = 'in_review';
  if not found then raise exception 'no such offer in review' using errcode = '22023'; end if;
  perform public.write_audit(case when coalesce(p_list, false) then 'events.template_listed'
                                  else 'events.template_declined' end,
    'shared_event_template:' || p_id, null, null, v_note);
end
$$;

/** Takes a listed template down at once (competition managers; with a reason). */
create function public.take_down_shared_template(p_id uuid, p_reason text) returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.has_role('competition_manager') then
    raise exception 'only a competition manager can do this' using errcode = '42501';
  end if;
  if char_length(v_reason) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 letters)' using errcode = '22023';
  end if;
  update public.shared_event_templates set status = 'taken_down', note = v_reason
   where id = p_id and status in ('in_review', 'listed');
  if not found then raise exception 'no such template to take down' using errcode = '22023'; end if;
  perform public.write_audit('events.template_taken_down', 'shared_event_template:' || p_id, null,
    jsonb_build_object('by', 'competition_manager'), v_reason);
end
$$;

revoke all on function public.my_shared_templates(uuid),
  public.offer_event_template(uuid, uuid, text), public.take_down_my_shared_template(uuid, uuid),
  public.listed_event_templates(uuid), public.count_shared_template_use(uuid, uuid),
  public.shared_templates_review(), public.review_shared_template(uuid, boolean, text),
  public.take_down_shared_template(uuid, text) from public, anon, authenticated;
grant execute on function public.my_shared_templates(uuid),
  public.offer_event_template(uuid, uuid, text), public.take_down_my_shared_template(uuid, uuid),
  public.listed_event_templates(uuid), public.count_shared_template_use(uuid, uuid),
  public.shared_templates_review(), public.review_shared_template(uuid, boolean, text),
  public.take_down_shared_template(uuid, text) to authenticated;
