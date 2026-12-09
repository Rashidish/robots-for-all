-- Newsletter NL-d1 (spec docs/specs/newsletter.md NL-9): the public web archive.
--   * /newsletter/<yyyy-mm>/ shows that month's published issues (adult edition, in the page's
--     language where the issue has it, else English) to anyone, signed in or not.
--   * Views are counted per month and day, nothing else: no address, no cookie, no reader.
--   * The child edition never leaves the app; an issue scheduled for later isn't shown until then.

create table public.newsletter_views (
  month text not null check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  day date not null default (now() at time zone 'Africa/Johannesburg')::date,
  views int not null default 0 check (views >= 0),
  primary key (month, day)
);
alter table public.newsletter_views enable row level security;
revoke all on public.newsletter_views from public, anon, authenticated;

/**
 * One month of the archive: { month, issues: [{ special, title, blocks, published_at }], months }
 * where months lists the last 24 months with a published issue, newest first. Counts one view
 * when the month has an issue.
 */
create function public.newsletter_archive(p_month text, p_lang text) returns jsonb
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

/** Archive views per month, for the back office (owner and communications). */
create function public.newsletter_archive_views()
returns table (month text, views bigint)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query select v.month, sum(v.views)::bigint from public.newsletter_views v
    group by v.month order by v.month desc;
end
$$;

revoke all on function public.newsletter_archive(text, text), public.newsletter_archive_views()
  from public;
grant execute on function public.newsletter_archive(text, text) to anon, authenticated;
grant execute on function public.newsletter_archive_views() to authenticated;
