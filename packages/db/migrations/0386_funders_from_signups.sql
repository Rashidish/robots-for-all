-- Funders register FR-b3 (FR-16): each partners register tick from a sign-up (migration 0385)
-- becomes an entry, linked to its workspace: a kept organisation with its name, kind and province
-- (no contact, no person), or a link to the card already there with the same name. The mailing
-- tick sets Send newsletter. Unticking deletes an entry the sign-up made, and unlinks a card we
-- had before (what we found ourselves stays, without the sign-up's details).

alter table public.fr_organisations
  add column platform_org uuid unique references public.organisations (id) on delete set null,
  add column from_signup boolean not null default false;

create function public.fr_from_signup() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  o public.organisations;
  v_id uuid;
  v_region text;
begin
  if tg_op = 'DELETE' then
    delete from public.fr_organisations where platform_org = old.organisation_id and from_signup;
    update public.fr_organisations set platform_org = null, send_newsletter = false,
           updated_at = now()
     where platform_org = old.organisation_id;
    return old;
  end if;
  select * into o from public.organisations where id = new.organisation_id;
  v_region := case o.province
    when 'Eastern Cape' then 'EC' when 'Free State' then 'FS' when 'Gauteng' then 'GP'
    when 'KwaZulu-Natal' then 'KZN' when 'Limpopo' then 'LP' when 'Mpumalanga' then 'MP'
    when 'North West' then 'NW' when 'Northern Cape' then 'NC' when 'Western Cape' then 'WC'
    else null end;
  select id into v_id from public.fr_organisations where platform_org = o.id;
  if v_id is null then
    select id into v_id from public.fr_organisations
     where name_key = public.fr_name_key(o.name) and platform_org is null
     order by created_at limit 1;
    if v_id is not null then
      update public.fr_organisations set platform_org = o.id, updated_at = now() where id = v_id;
    end if;
  end if;
  if v_id is null then
    insert into public.fr_organisations (name, kind, regions, card, platform_org, from_signup)
    values (left(o.name, 160),
            case when o.kind::text = 'foundation' then 'foundation_trust' else 'nonprofit' end,
            case when v_region is null then '{}' else array[v_region] end,
            'kept', o.id, true)
    returning id into v_id;
  end if;
  update public.fr_organisations
     set send_newsletter = new.mailing and card = 'kept' and not do_not_contact
                           and not newsletter_out,
         updated_at = now()
   where id = v_id;
  return new;
end
$$;
create trigger fr_from_signup after insert or update or delete
  on public.organisation_partner_register
  for each row execute function public.fr_from_signup();
revoke all on function public.fr_from_signup() from public, anon, authenticated;

/** As in 0370, also saying whether the organisation is on the platform and came from its sign-up. */
create or replace function public.fr_row(o public.fr_organisations)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id, 'name', o.name, 'website', o.website, 'domain', o.domain, 'kind', o.kind,
    'gives', to_jsonb(o.gives), 'fit_tags', to_jsonb(o.fit_tags), 'regions', to_jsonb(o.regions),
    'needs', to_jsonb(o.needs), 'stage', o.stage, 'declined_reason', o.declined_reason,
    'try_again_on', o.try_again_on, 'card', o.card, 'card_reason', o.card_reason,
    'snoozed_until', o.snoozed_until, 'updated_at', o.updated_at,
    'fit', s.fit, 'size', s.size, 'likelihood', s.likelihood,
    'score', s.fit * s.size * s.likelihood, 'ready', s.ready,
    'next_deadline', (select min(p.deadline) from public.fr_opportunities p
      where p.organisation_id = o.id and p.status in ('open', 'applied') and not p.pending
        and p.deadline >= current_date),
    'report_due', (select min(a.happened_on) from public.fr_activities a
      where a.organisation_id = o.id and a.kind = 'report_due'
        and a.happened_on >= current_date - 30),
    'sources', (select count(*) from public.fr_sources x where x.organisation_id = o.id),
    'found', (select x.url from public.fr_sources x where x.organisation_id = o.id
      order by x.found_on desc, x.id limit 1),
    'found_excerpt', (select x.excerpt from public.fr_sources x
      where x.organisation_id = o.id and x.excerpt <> ''
      order by x.found_on desc, x.id limit 1),
    'pending_calls', (select count(*) from public.fr_opportunities p
      where p.organisation_id = o.id and p.pending),
    'on_platform', o.platform_org is not null, 'from_signup', o.from_signup)
  from public.fr_score(o.id) s
$$;
revoke all on function public.fr_row(public.fr_organisations) from public, anon, authenticated;

