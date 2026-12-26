-- Newsletter NL-47 and NL-48 (docs/specs/newsletter.md): the STEM Brief cover's fixed slots.
--   * NL-47: the supporting line "Engineers start with cardboard" sits under the masthead on every
--     STEM Brief cover. It is part of the template, not of an issue: no edition, draft or AI draft
--     (growth engine GE-7) carries it, so none can remove or change it.
--   * NL-48: the cover line "STEM is poorly delivered. This can be addressed." is the cover's only
--     text hook, set the same way.
--   * Only an owner changes either line, per language (English always kept), audited. The archive
--     gives both with every month, in the reader's language or English, so the flipbook's cover
--     shows them whatever an issue's editions hold.

create table public.stem_brief_cover (
  id int primary key default 1 check (id = 1),
  supporting_line jsonb not null default '{}'::jsonb,
  cover_line jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  check (jsonb_typeof(supporting_line) = 'object' and supporting_line ? 'en'),
  check (jsonb_typeof(cover_line) = 'object' and cover_line ? 'en')
);
insert into public.stem_brief_cover (id, supporting_line, cover_line) values (
  1,
  '{"en": "Engineers start with cardboard"}',
  '{"en": "STEM is poorly delivered. This can be addressed."}'
);
alter table public.stem_brief_cover enable row level security;
revoke all on public.stem_brief_cover from public, anon, authenticated;

/** A cover line: one line of plain words, no links or markup. */
create function public.stem_brief_line_ok(p_line text, p_max int) returns boolean
language sql immutable
set search_path = ''
as $$
  select p_line is not null and length(btrim(p_line)) between 3 and p_max
     and p_line !~ '[<>\r\n\t]' and p_line !~* '(https?:|www\.|://)';
$$;

/**
 * An owner sets the cover's two lines in one language. English can be changed, never removed;
 * an empty line in another language falls back to English.
 */
create function public.stem_brief_cover_set(p_lang text, p_supporting text, p_cover text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_supporting text := nullif(btrim(coalesce(p_supporting, '')), '');
  v_cover text := nullif(btrim(coalesce(p_cover, '')), '');
begin
  if not public.has_role('owner') then
    raise exception 'only an owner changes the STEM Brief cover' using errcode = '42501';
  end if;
  if coalesce(p_lang, '') !~ '^[a-z]{2,3}$' then
    raise exception 'unknown language' using errcode = '22023';
  end if;
  if p_lang = 'en' and (v_supporting is null or v_cover is null) then
    raise exception 'the English lines are always kept' using errcode = '22023';
  end if;
  if (v_supporting is not null and not public.stem_brief_line_ok(v_supporting, 60))
     or (v_cover is not null and not public.stem_brief_line_ok(v_cover, 90)) then
    raise exception 'one line of plain words: supporting line up to 60 characters, cover line up to 90'
      using errcode = '22023';
  end if;
  update public.stem_brief_cover c
     set supporting_line = case when v_supporting is null then c.supporting_line - p_lang
                                else c.supporting_line || jsonb_build_object(p_lang, v_supporting) end,
         cover_line = case when v_cover is null then c.cover_line - p_lang
                           else c.cover_line || jsonb_build_object(p_lang, v_cover) end,
         updated_at = now(), updated_by = auth.uid()
   where c.id = 1;
  perform public.write_audit('newsletter.cover_set', 'stem_brief_cover', null,
    jsonb_build_object('language', p_lang, 'supporting', v_supporting, 'cover', v_cover), null);
end
$$;

/** The cover's lines in every language, for the back office (owner and communications). */
create function public.stem_brief_cover_read()
returns table (supporting_line jsonb, cover_line jsonb, updated_at timestamptz)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query select c.supporting_line, c.cover_line, c.updated_at
    from public.stem_brief_cover c where c.id = 1;
end
$$;

revoke all on function public.stem_brief_line_ok(text, int),
  public.stem_brief_cover_set(text, text, text), public.stem_brief_cover_read()
  from public, anon;
grant execute on function public.stem_brief_cover_set(text, text, text),
  public.stem_brief_cover_read() to authenticated;

-- As in 0382, plus "cover": the template's two lines in the reader's language or English.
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
  select coalesce(jsonb_agg(jsonb_build_object(
           'special', i.special,
           'title', coalesce(i.adult -> p_lang, i.adult -> 'en') ->> 'title',
           'blocks', coalesce(i.adult -> p_lang, i.adult -> 'en') -> 'blocks',
           'pdf', coalesce(i.adult -> p_lang, i.adult -> 'en') ->> 'pdf',
           -- NL-16: the STEM Brief (partners edition), read in the flipbook when there is one.
           'brief', case when i.partners <> '{}'::jsonb
             then coalesce(i.partners -> p_lang, i.partners -> 'en') end,
           'published_at', i.published_at) order by i.special), '[]'::jsonb)
    into v_issues
    from public.newsletter_issues i
   where i.month = p_month and i.status = 'published' and i.published_at <= now()
     and (i.adult ? p_lang or i.adult ? 'en');
  select coalesce(jsonb_agg(m.month order by m.month desc), '[]'::jsonb) into v_months
    from (select distinct i.month from public.newsletter_issues i
           where i.status = 'published' and i.published_at <= now()
           order by i.month desc limit 24) m;
  -- NL-47, NL-48: the cover's fixed lines, never from an edition.
  select jsonb_build_object(
           'supporting', coalesce(c.supporting_line ->> p_lang, c.supporting_line ->> 'en'),
           'line', coalesce(c.cover_line ->> p_lang, c.cover_line ->> 'en'))
    into v_cover
    from public.stem_brief_cover c where c.id = 1;
  if jsonb_array_length(v_issues) > 0 then
    insert into public.newsletter_views as v (month, views) values (p_month, 1)
    on conflict (month, day) do update set views = v.views + 1;
  end if;
  return jsonb_build_object('month', p_month, 'issues', v_issues, 'months', v_months,
                            'cover', v_cover);
end
$$;
