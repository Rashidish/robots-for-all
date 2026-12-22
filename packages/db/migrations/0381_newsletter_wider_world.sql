-- Newsletter NL-e1 (docs/specs/newsletter.md NL-12 to NL-14) and funders register FR-31:
-- Wider world. An intake card in the register (or anyone writing the newsletter) can be marked
-- Use in the newsletter with a section; each item is a headline, one or two lines in our own words
-- and the source link, never copied text. The editor adds queued items to an issue as plain lines.
-- Only items a person marked child-safe go into the child edition, without outside links; funding
-- calls (Opportunities) and thanks (the sponsor slot) never do. No AI calls.

create table public.newsletter_wider (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid references public.fr_organisations (id) on delete set null,
  section text not null check (section in ('opportunities', 'news', 'community', 'thanks')),
  headline text not null check (char_length(headline) between 2 and 120),
  lines text not null check (char_length(lines) between 2 and 300),
  link text check (char_length(link) <= 500
    and (link ~ '^https://[a-z0-9.-]+(/|$)' or link ~ '^/[^/\\]' or link = '/')),
  child_safe boolean not null default false,
  status text not null default 'queued' check (status in ('queued', 'used', 'dropped')),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (not child_safe or section in ('news', 'community'))
);
alter table public.newsletter_wider enable row level security;
revoke all on public.newsletter_wider from public, anon, authenticated;

/** Who may queue and read Wider world: the register's people and the newsletter's writers. */
create function public.newsletter_wider_can() returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.can_communicate() or public.has_role('fundraising')
$$;
revoke all on function public.newsletter_wider_can() from public, anon;

/**
 * Queues one item, or changes it when p_id is given. Child-safe is the newsletter writers' mark
 * (owner or communications), and only for In the news and From our community.
 */
create function public.newsletter_wider_save(
  p_id uuid, p_organisation uuid, p_section text, p_headline text, p_lines text, p_link text,
  p_child_safe boolean
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
begin
  if not public.newsletter_wider_can() then
    raise exception 'only the owner, communications or fundraising' using errcode = '42501';
  end if;
  if coalesce(p_child_safe, false) and not public.can_communicate() then
    raise exception 'only the owner or communications mark an item child-safe'
      using errcode = '42501';
  end if;
  if coalesce(p_child_safe, false) and p_section not in ('news', 'community') then
    raise exception 'funding calls and thanks never go into the child edition'
      using errcode = '22023';
  end if;
  if p_organisation is not null
     and not exists (select 1 from public.fr_organisations o where o.id = p_organisation) then
    raise exception 'no such organisation' using errcode = 'P0002';
  end if;
  if v_id is null then
    insert into public.newsletter_wider (organisation_id, section, headline, lines, link,
      child_safe, created_by)
    values (p_organisation, p_section, btrim(p_headline), btrim(p_lines), v_link,
      coalesce(p_child_safe, false), auth.uid())
    returning id into v_id;
    perform public.write_audit('newsletter.wider_added', 'newsletter_wider:' || v_id, null,
      jsonb_build_object('section', p_section, 'organisation', p_organisation), null);
  else
    update public.newsletter_wider w
       set section = p_section, headline = btrim(p_headline), lines = btrim(p_lines),
           link = v_link, child_safe = coalesce(p_child_safe, false), updated_at = now()
     where w.id = v_id;
    if not found then
      raise exception 'no such item' using errcode = 'P0002';
    end if;
    perform public.write_audit('newsletter.wider_changed', 'newsletter_wider:' || v_id, null,
      jsonb_build_object('section', p_section, 'child_safe', coalesce(p_child_safe, false)), null);
  end if;
  return v_id;
end
$$;

/** Marks an item used in an issue, dropped, or queued again. */
create function public.newsletter_wider_mark(p_id uuid, p_status text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.newsletter_wider_can() then
    raise exception 'only the owner, communications or fundraising' using errcode = '42501';
  end if;
  if p_status not in ('queued', 'used', 'dropped') then
    raise exception 'queued, used or dropped' using errcode = '22023';
  end if;
  update public.newsletter_wider w set status = p_status, updated_at = now() where w.id = p_id;
  if not found then
    raise exception 'no such item' using errcode = 'P0002';
  end if;
  perform public.write_audit('newsletter.wider_' || p_status, 'newsletter_wider:' || p_id, null,
    null, null);
end
$$;

/**
 * The queue: items queued, and used or dropped in the last 60 days, newest first, with the
 * organisation's name; plus open funding calls from kept organisations in the register (FR-2),
 * offered for Opportunities: { items: [...], calls: [...] }.
 */
create function public.newsletter_wider_list() returns jsonb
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

revoke all on function public.newsletter_wider_save(uuid, uuid, text, text, text, text, boolean),
  public.newsletter_wider_mark(uuid, text), public.newsletter_wider_list() from public, anon;
grant execute on function public.newsletter_wider_save(uuid, uuid, text, text, text, text, boolean),
  public.newsletter_wider_mark(uuid, text), public.newsletter_wider_list() to authenticated;
