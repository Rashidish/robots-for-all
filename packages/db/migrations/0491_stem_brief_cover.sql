-- Newsletter NL-47a (docs/specs/newsletter.md NL-47, NL-48): the STEM Brief cover's two fixed
-- lines. Every STEM Brief cover carries the supporting line ("Engineers start with cardboard")
-- under the masthead and the cover line ("STEM is poorly delivered. This can be addressed.") as
-- its only text hook. Both are kept in the newsletter settings, per language, never in an issue:
-- writers and AI drafts (growth engine GE-7) fill the issue's pages and can't remove or change
-- them. Only an owner changes them (audited). The archive gives them with every STEM Brief, so
-- the flipbook's cover always shows them. Never part of the logo lock-up.

alter table public.newsletter_settings
  add column brief_cover jsonb not null default jsonb_build_object('en', jsonb_build_object(
    'supporting', 'Engineers start with cardboard',
    'line', 'STEM is poorly delivered. This can be addressed.')),
  add constraint newsletter_brief_cover_ok check (
    jsonb_typeof(brief_cover) = 'object' and brief_cover ? 'en');

/** A cover line as the settings keep it: plain words, no links or markup, within the limit. */
create function public.newsletter_cover_text_ok(p_text text, p_max int) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_text is not null and char_length(btrim(p_text)) between 3 and p_max
     and p_text !~ '[<>\n\r]' and p_text !~* '(https?://|www\.)'
$$;

/** The two cover lines, for the owner and communications (the editor shows them). */
create function public.newsletter_brief_cover_read() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return (select s.brief_cover from public.newsletter_settings s where s.id = 1);
end
$$;

/** An owner sets a language's two cover lines; both are required (NL-47: never removed). */
create function public.newsletter_brief_cover_save(p_lang text, p_supporting text, p_line text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner changes the STEM Brief cover lines' using errcode = '42501';
  end if;
  if coalesce(p_lang, '') !~ '^[a-z]{2,3}$' then
    raise exception 'unknown language' using errcode = '22023';
  end if;
  if not public.newsletter_cover_text_ok(p_supporting, 60) then
    raise exception 'the supporting line is required: plain words, 3 to 60 characters'
      using errcode = '22023';
  end if;
  if not public.newsletter_cover_text_ok(p_line, 120) then
    raise exception 'the cover line is required: plain words, 3 to 120 characters'
      using errcode = '22023';
  end if;
  update public.newsletter_settings s
     set brief_cover = s.brief_cover || jsonb_build_object(p_lang, jsonb_build_object(
           'supporting', btrim(p_supporting), 'line', btrim(p_line))),
         updated_at = now()
   where s.id = 1;
  perform public.write_audit('newsletter.brief_cover', 'newsletter_settings', null,
    jsonb_build_object('language', p_lang, 'supporting', btrim(p_supporting),
      'line', btrim(p_line)), null);
end
$$;

revoke all on function public.newsletter_cover_text_ok(text, int) from public, anon,
  authenticated;
revoke all on function public.newsletter_brief_cover_read(),
  public.newsletter_brief_cover_save(text, text, text) from public, anon;
grant execute on function public.newsletter_brief_cover_read(),
  public.newsletter_brief_cover_save(text, text, text) to authenticated;

/** As in 0382; every STEM Brief carries its cover lines (the page's language, else English). */
create or replace function public.newsletter_archive(p_month text, p_lang text) returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_issues jsonb;
  v_months jsonb;
  v_cover jsonb;
begin
  if p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'give the month as YYYY-MM' using errcode = '22023';
  end if;
  if coalesce(p_lang, '') !~ '^[a-z]{2,3}$' then
    raise exception 'unknown language' using errcode = '22023';
  end if;
  select coalesce(s.brief_cover -> p_lang, s.brief_cover -> 'en') into v_cover
    from public.newsletter_settings s where s.id = 1;
  select coalesce(jsonb_agg(jsonb_build_object(
           'special', i.special,
           'title', coalesce(i.adult -> p_lang, i.adult -> 'en') ->> 'title',
           'blocks', coalesce(i.adult -> p_lang, i.adult -> 'en') -> 'blocks',
           'pdf', coalesce(i.adult -> p_lang, i.adult -> 'en') ->> 'pdf',
           -- NL-16: the STEM Brief (partners edition), read in the flipbook when there is one;
           -- NL-47, NL-48: with the cover lines from the settings, set after the issue's own
           -- words so nothing written in an issue can replace them.
           'brief', case when i.partners <> '{}'::jsonb
             then coalesce(i.partners -> p_lang, i.partners -> 'en')
                  || jsonb_build_object('cover', v_cover) end,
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
