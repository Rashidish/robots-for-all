-- Newsletter NL-i2a (docs/specs/newsletter.md NL-49 (2); growth engine GE-7; private): when an
-- issue with a STEM Brief is published, the growth engine drafts one LinkedIn post for it: the
-- cover line (NL-48), one insight from the issue and the issue's open address
-- (/stem-brief/<yyyy-mm>/, NL-49 (1)). Text only, no tracking links and no posting API: it waits
-- in Drafts as a social post for a person to check, approve, copy and post. Not AI. One post per
-- issue, however often it is withdrawn and published again. A problem here never stops the issue
-- being published.

alter table public.ge_drafts
  add column newsletter_issue uuid references public.newsletter_issues (id) on delete set null;
create unique index ge_drafts_newsletter_issue on public.ge_drafts (newsletter_issue)
  where newsletter_issue is not null;

/** The first paragraph of a STEM Brief worth quoting: a text block, else an item's text. */
create function public.ge_brief_insight(p_brief jsonb) returns text
language sql immutable
set search_path = ''
as $$
  select coalesce(
    (select btrim(b ->> 'text') from jsonb_array_elements(coalesce(p_brief -> 'blocks',
       '[]'::jsonb)) with ordinality x(b, n)
      where b ->> 'type' = 'text' and char_length(btrim(coalesce(b ->> 'text', ''))) >= 40
      order by n limit 1),
    (select btrim(i ->> 'text') from jsonb_array_elements(coalesce(p_brief -> 'blocks',
       '[]'::jsonb)) with ordinality x(b, n),
       jsonb_array_elements(coalesce(b -> 'items', '[]'::jsonb)) with ordinality y(i, m)
      where b ->> 'type' = 'items' and char_length(btrim(coalesce(i ->> 'text', ''))) >= 20
      order by n, m limit 1))
$$;

/** The LinkedIn post draft for a published issue with a STEM Brief (internal; the trigger). */
create function public.ge_brief_linkedin_draft() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_brief jsonb := coalesce(new.partners -> 'en',
    (select e.value from jsonb_each(new.partners) e order by e.key limit 1));
  v_line text;
  v_insight text;
  v_link text;
  v_body text;
  v_sources jsonb;
  v_id uuid;
begin
  if v_brief is null or coalesce(btrim(v_brief ->> 'title'), '') = '' then
    return new;
  end if;
  begin
    select k.cover_line ->> 'en' into v_line from public.stem_brief_cover k where k.id = 1;
    v_link := 'https://robotsforall.org.za/stem-brief/' || new.month || '/'
      || case when new.special > 0 then '?issue=' || new.special else '' end;
    v_insight := public.ge_cut(public.ge_brief_insight(v_brief), 400);
    v_body := concat_ws(E'\n\n', v_line, nullif(v_insight, ''), 'Read the STEM Brief: ' || v_link);
    -- The insight comes from the issue two people approved, so its numbers are sourced.
    v_sources := jsonb_build_array(jsonb_build_object(
      'fact', coalesce(nullif(v_insight, ''), 'The STEM Brief ' || new.month),
      'source', 'The STEM Brief, ' || new.month || ', published at ' || v_link));
    insert into public.ge_drafts (kind, title, body, sources, ai, flags, month, newsletter_issue)
    values ('social', left('LinkedIn: ' || btrim(v_brief ->> 'title'), 160), v_body, v_sources,
      false, public.ge_check(v_body, null, public.ge_source_texts(v_sources)), new.month, new.id)
    on conflict (newsletter_issue) where newsletter_issue is not null do nothing
    returning id into v_id;
    if v_id is not null then
      perform public.write_audit('growth.draft', 'ge_draft:' || v_id, null,
        jsonb_build_object('kind', 'social', 'ai', false, 'newsletter_issue', new.id,
          'for', 'linkedin'), null);
    end if;
  exception when others then
    -- NL-49: the post is a convenience; publishing the issue never waits on it.
    raise warning 'STEM Brief LinkedIn draft not made: %', sqlerrm;
  end;
  return new;
end
$$;
revoke all on function public.ge_brief_insight(jsonb), public.ge_brief_linkedin_draft()
  from public, anon, authenticated;

create trigger newsletter_issue_linkedin_draft
  after update of status on public.newsletter_issues
  for each row
  when (new.status = 'published' and old.status is distinct from 'published'
        and new.partners <> '{}'::jsonb)
  execute function public.ge_brief_linkedin_draft();
