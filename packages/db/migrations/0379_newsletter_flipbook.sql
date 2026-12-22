-- Newsletter NL-f (docs/specs/newsletter.md NL-20 to NL-26): the STEM Brief flipbook.
--   * Each published adult issue opens as a flipbook on the archive page, without sign-in.
--   * NL-24: an issue may carry its designed PDF, a file on our own site under /newsletter/pdf/,
--     saved with the issue's words so the same two-person approval covers it (adult edition only).
--   * NL-25: flipbook opens and PDF downloads are counted per issue and day, nothing else (no
--     address, cookie, reader or pages read), and go into impact reporting as newsletter_flipbook.

create or replace function public.newsletter_edition_ok(p_edition jsonb, p_child boolean)
returns boolean
language plpgsql immutable
set search_path = ''
as $$
declare
  lang text;
  body jsonb;
  b jsonb;
  item jsonb;
  sponsors int;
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
    -- NL-24: the adult edition's PDF, a file on our own site (never for the child edition).
    if body ? 'pdf' and (p_child or jsonb_typeof(body -> 'pdf') <> 'string'
       or (body ->> 'pdf') !~ '^/newsletter/pdf/[a-z0-9]+(-[a-z0-9]+)*\.pdf$') then
      return false;
    end if;
    sponsors := 0;
    for b in select * from jsonb_array_elements(body -> 'blocks') loop
      if not (b ->> 'type') = any (kinds) then return false; end if;
      if not public.newsletter_link_ok(b ->> 'href', p_child) then return false; end if;
      if b ? 'items' then
        if jsonb_typeof(b -> 'items') <> 'array' then return false; end if;
        for item in select * from jsonb_array_elements(b -> 'items') loop
          if not public.newsletter_link_ok(item ->> 'href', p_child) then return false; end if;
        end loop;
      end if;
      if b ->> 'type' = 'sponsor' then
        sponsors := sponsors + 1;
        if sponsors > 1 or length(coalesce(b ->> 'text', '')) > 120 then return false; end if;
        if b ? 'logo' and (b ->> 'logo') !~ '^/sponsors/[a-z0-9]+(-[a-z0-9]+)*\.(png|webp|svg)$' then
          return false;
        end if;
      elsif b ? 'logo' then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

create or replace function public.newsletter_archive(p_month text, p_lang text) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_issues jsonb;
  v_months jsonb;
begin
  if p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'give the month as YYYY-MM' using errcode = '22023';
  end if;
  if coalesce(p_lang, '') !~ '^[a-z]{2,3}$' then
    raise exception 'unknown language' using errcode = '22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'special', i.special,
           'title', coalesce(i.adult -> p_lang, i.adult -> 'en') ->> 'title',
           'blocks', coalesce(i.adult -> p_lang, i.adult -> 'en') -> 'blocks',
           'pdf', coalesce(i.adult -> p_lang, i.adult -> 'en') ->> 'pdf',
           'published_at', i.published_at) order by i.special), '[]'::jsonb)
    into v_issues
    from public.newsletter_issues i
   where i.month = p_month and i.status = 'published' and i.published_at <= now()
     and (i.adult ? p_lang or i.adult ? 'en');
  select coalesce(jsonb_agg(m.month order by m.month desc), '[]'::jsonb) into v_months
    from (select distinct i.month from public.newsletter_issues i
           where i.status = 'published' and i.published_at <= now()
           order by i.month desc limit 24) m;
  if jsonb_array_length(v_issues) > 0 then
    insert into public.newsletter_views as v (month, views) values (p_month, 1)
    on conflict (month, day) do update set views = v.views + 1;
  end if;
  return jsonb_build_object('month', p_month, 'issues', v_issues, 'months', v_months);
end
$$;

create table public.newsletter_flipbook_counts (
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  special smallint not null check (special between 0 and 6),
  day date not null default (now() at time zone 'Africa/Johannesburg')::date,
  opens int not null default 0 check (opens >= 0),
  downloads int not null default 0 check (downloads >= 0),
  primary key (month, special, day)
);
alter table public.newsletter_flipbook_counts enable row level security;
revoke all on public.newsletter_flipbook_counts from public, anon, authenticated;

/**
 * One flipbook open ('open') or PDF download ('download') of a published issue. Anyone may call
 * it; it says only whether it counted (false for an issue that isn't published).
 */
create function public.newsletter_flipbook_count(p_month text, p_special int, p_what text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_what is null or p_what not in ('open', 'download') or not exists (
       select 1 from public.newsletter_issues i
        where i.month = p_month and i.special = p_special and i.status = 'published'
          and i.published_at <= now()) then
    return false;
  end if;
  insert into public.newsletter_flipbook_counts as c (month, special, opens, downloads)
    values (p_month, p_special, (p_what = 'open')::int, (p_what = 'download')::int)
  on conflict (month, special, day) do update
    set opens = c.opens + excluded.opens, downloads = c.downloads + excluded.downloads;
  return true;
end
$$;
revoke all on function public.newsletter_flipbook_count(text, int, text) from public;
grant execute on function public.newsletter_flipbook_count(text, int, text) to anon, authenticated;

/** Flipbook opens and downloads per issue, for the back office (owner and communications). */
create function public.newsletter_flipbook_views()
returns table (month text, special smallint, opens bigint, downloads bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query select f.month, f.special, sum(f.opens)::bigint, sum(f.downloads)::bigint
    from public.newsletter_flipbook_counts f
   group by f.month, f.special order by f.month desc, f.special;
end
$$;
revoke all on function public.newsletter_flipbook_views() from public, anon;
grant execute on function public.newsletter_flipbook_views() to authenticated;

create or replace function public.build_newsletter_stats() returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_from date := current_date - 2;
  v_rows int := 0;
  v_n int;
begin
  delete from public.stats_daily
   where day >= v_from and measure in ('newsletter_sends', 'newsletter_leaving', 'newsletter_views',
                                           'newsletter_flipbook');
  delete from public.stats_daily where day = current_date and measure = 'newsletter_subscribers';

  -- Today's snapshot: confirmed subscribers by channel (Kind), section (Item) and language.
  insert into public.stats_daily as s (day, measure, kind, item, language, user_type, value)
  select current_date, 'newsletter_subscribers', n.channel, sec::text, n.language, 'adult', count(*)
    from public.newsletter_subscribers n, unnest(n.sections) sec
   where n.status = 'active'
   group by 3, 4, 5
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Issue emails, sent or refused for good (Kind), by the subscriber's language.
  insert into public.stats_daily as s (day, measure, kind, language, user_type, value)
  select d.sent_at::date, 'newsletter_sends', case when d.ok then 'sent' else 'refused' end,
         n.language, 'adult', count(*)
    from public.newsletter_sends d
    join public.newsletter_subscribers n on n.id = d.subscriber
   where d.sent_at >= v_from
   group by 1, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Leaving: unsubscribed, or removed after the third bounce (Kind).
  insert into public.stats_daily as s (day, measure, kind, user_type, value)
  select x.at::date, 'newsletter_leaving', x.reason, 'adult', count(*)
    from public.newsletter_suppressed x
   where x.at >= v_from
   group by 1, 3
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;

  -- Public archive views (anonymous), by the issue's month (Item).
  insert into public.stats_daily as s (day, measure, item, value)
  select v.day, 'newsletter_views', v.month, sum(v.views)
    from public.newsletter_views v
   where v.day >= v_from
   group by 1, 3
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  -- STEM Brief flipbook (NL-25, anonymous): opens and PDF downloads (Kind) by issue month (Item).
  insert into public.stats_daily as s (day, measure, kind, item, value)
  select f.day, 'newsletter_flipbook', k.kind, f.month, sum(k.n)
    from public.newsletter_flipbook_counts f
    cross join lateral (values ('open', f.opens), ('download', f.downloads)) k (kind, n)
   where f.day >= v_from and k.n > 0
   group by 1, 2, 3, 4
  on conflict on constraint stats_daily_cell do update set value = s.value + excluded.value;
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end
$$;
