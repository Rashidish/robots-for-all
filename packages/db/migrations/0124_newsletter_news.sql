-- Newsletter NL-a1 (spec docs/specs/newsletter.md NL-0): issues and the in-app News page.
--   * An issue has an adult edition and a child edition, each { "<lang>": { title, blocks } }.
--     The child edition may use only child-safe blocks with links inside the site: never a
--     sponsor, a shop link or a sign-up request (checked here, whoever writes the issue).
--   * Every signed-in person reads published issues: a learner gets the child edition only,
--     an adult the adult edition. Nothing about who read what is stored.
--   * Writing, approving and sending come with the issue editor (NL-b).

create table public.newsletter_issues (
  id uuid primary key default gen_random_uuid(),
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  special smallint not null default 0 check (special between 0 and 6),
  status text not null default 'draft'
    check (status in ('draft', 'in_review', 'approved', 'published')),
  adult jsonb not null default '{}'::jsonb,
  child jsonb not null default '{}'::jsonb,
  ai_drafted boolean not null default false,
  writer uuid,
  approver uuid,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (month, special),
  check (status <> 'published' or published_at is not null)
);
alter table public.newsletter_issues enable row level security;
revoke all on public.newsletter_issues from public, anon, authenticated;

/** A link a block may carry: inside the site always; https elsewhere only for adults. */
create function public.newsletter_link_ok(p_href text, p_child boolean) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_href is null
      or (p_href ~ '^/[^/\\]' or p_href = '/')
      or (not p_child and p_href ~ '^https://[a-z0-9.-]+(/|$)')
$$;

/** One edition ({ "<lang>": { title, blocks } }) is well formed; the child one child-safe. */
create function public.newsletter_edition_ok(p_edition jsonb, p_child boolean) returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  lang text;
  body jsonb;
  b jsonb;
  item jsonb;
  kinds text[] := case when p_child then array['headline', 'text', 'items', 'button']
                       else array['headline', 'text', 'items', 'button', 'sponsor'] end;
begin
  if jsonb_typeof(p_edition) <> 'object' then return false; end if;
  for lang, body in select * from jsonb_each(p_edition) loop
    if lang !~ '^[a-z]{2,3}$' or jsonb_typeof(body) <> 'object'
       or jsonb_typeof(body -> 'title') <> 'string'
       or jsonb_typeof(body -> 'blocks') <> 'array' then
      return false;
    end if;
    for b in select * from jsonb_array_elements(body -> 'blocks') loop
      if not (b ->> 'type') = any (kinds) then return false; end if;
      if not public.newsletter_link_ok(b ->> 'href', p_child) then return false; end if;
      if b ? 'items' then
        if jsonb_typeof(b -> 'items') <> 'array' then return false; end if;
        for item in select * from jsonb_array_elements(b -> 'items') loop
          if not public.newsletter_link_ok(item ->> 'href', p_child) then return false; end if;
        end loop;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

alter table public.newsletter_issues
  add constraint newsletter_adult_ok check (public.newsletter_edition_ok(adult, false)),
  add constraint newsletter_child_ok check (public.newsletter_edition_ok(child, true));

/**
 * The News page: the last 12 published issues in the caller's edition (a learner's session gets
 * the child edition, an adult's the adult one), in p_lang where the issue has it, else English.
 */
create function public.news_issues(p_lang text default 'en')
returns table (id uuid, month text, special smallint, published_at timestamptz,
  edition text, title text, blocks jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  ed text;
begin
  if public.current_learner() is not null then
    ed := 'child';
  elsif auth.uid() is not null and coalesce(auth.jwt() ->> 'kind', '') <> 'learner' then
    ed := 'adult';
  else
    raise exception 'not signed in' using errcode = '42501';
  end if;
  return query
    select i.id, i.month, i.special, i.published_at, ed,
           coalesce(e -> p_lang, e -> 'en') ->> 'title',
           coalesce(coalesce(e -> p_lang, e -> 'en') -> 'blocks', '[]'::jsonb)
      from public.newsletter_issues i,
           lateral (select case when ed = 'child' then i.child else i.adult end as e) x
     where i.status = 'published'
       and i.published_at <= now()
       and coalesce(e -> p_lang, e -> 'en') is not null
     order by i.published_at desc
     limit 12;
end;
$$;
revoke all on function public.news_issues(text) from public, anon;
grant execute on function public.news_issues(text) to authenticated;

/** For the new-issue dot: when the newest issue in the caller's edition came out, or null. */
create function public.news_latest() returns timestamptz
language sql stable security definer
set search_path = ''
as $$
  select max(n.published_at) from public.news_issues('en') n
$$;
revoke all on function public.news_latest() from public, anon;
grant execute on function public.news_latest() to authenticated;
