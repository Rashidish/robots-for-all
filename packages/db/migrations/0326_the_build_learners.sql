-- The Build TB-b (docs/specs/the-build.md TB-1 to TB-9): the learners' edition and its pictures.
--   * learners: one language per key ({ "<lang>": { cover, note, news, did, maker, story, robot,
--     missions, winners, coming, back } }, the slots of packages/thebuild/src/issue.ts). Saved by
--     the existing editor's writers; saving takes the issue back to draft, as the other editions do.
--   * newsletter_pictures: the cover render, robot cut-out, cover story illustration and maker
--     portrait, as small data URLs (as sponsor logos and event branding are), shown only in <img>
--     from our own domain; each marked with or without a face.
--   * Approval (two-person rule as built) is refused here, whoever calls, on the checks that keep
--     children safe (TB-7): a link off our app, a learner named (first names wait for each
--     parent's opt-in, TB-f), a picture marked as showing a face, a missing picture, an issue over
--     1.5 MB. The back office also runs packages/thebuild's checks (the slot limits and the
--     published worlds, which the site's build knows) before it asks.

alter table public.newsletter_issues add column learners jsonb not null default '{}'::jsonb
  check (jsonb_typeof(learners) = 'object');

create table public.newsletter_pictures (
  issue_id uuid not null references public.newsletter_issues (id) on delete cascade,
  slot text not null check (slot in ('cover', 'robot', 'story', 'maker')),
  data_url text not null
    check (data_url ~ '^data:image/(jpeg|png|webp|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$'),
  -- A picture is at most 600 KB (TB-9): 800,000 base64 characters plus the prefix.
  bytes int generated always as ((length(data_url) - position(',' in data_url)) * 3 / 4) stored,
  face boolean not null,
  alt text not null check (length(btrim(alt)) between 3 and 200),
  saved_by uuid,
  saved_at timestamptz not null default now(),
  primary key (issue_id, slot),
  check (length(data_url) <= 800100)
);
alter table public.newsletter_pictures enable row level security;
revoke all on public.newsletter_pictures from public, anon, authenticated;

/**
 * What stops a learners' edition being approved, for the children's safety (TB-7). Empty: none.
 * Every link is a path in our app; no learner is named yet (TB-f); pictures carry no face; the
 * cover, robot and story pictures are there; the issue with its pictures is under 1.5 MB.
 */
create function public.newsletter_learners_problems(p_issue uuid) returns text[]
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
  out text[] := '{}';
  href text;
  total bigint;
begin
  select * into v from public.newsletter_issues where id = p_issue;
  if v.id is null then
    return array['no such issue'];
  end if;
  if not v.learners ? 'en' then
    return array['the learners'' edition needs English'];
  end if;
  for href in select jsonb_path_query(v.learners, 'strict $.**.href') #>> '{}' loop
    if href is null or href !~ '^/(?![/\\])[^[:space:]<>"]*$' then
      out := array_append(out, 'a link off our app'::text);
      exit;
    end if;
  end loop;
  if jsonb_path_exists(v.learners, 'strict $.**.learners[*]') then
    out := array_append(out, 'a learner''s name without each parent''s opt-in'::text);
  end if;
  if exists (select 1 from public.newsletter_pictures p where p.issue_id = p_issue and p.face) then
    out := array_append(out, 'a picture marked as showing a face'::text);
  end if;
  if (select count(*) from public.newsletter_pictures p
       where p.issue_id = p_issue and p.slot in ('cover', 'robot', 'story')) < 3 then
    out := array_append(out, 'the cover, robot and story pictures'::text);
  end if;
  select coalesce(sum(p.bytes), 0) + length(v.learners::text) into total
    from public.newsletter_pictures p where p.issue_id = p_issue;
  if total > 1500000 then
    out := array_append(out, 'over 1.5 MB'::text);
  end if;
  return out;
end
$$;

/** Saves one language of the learners' edition; the issue goes back to draft. */
create function public.newsletter_learners_save(p_id uuid, p_lang text, p_learners jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications write the newsletter' using errcode = '42501';
  end if;
  if p_lang !~ '^[a-z]{2,3}$' or jsonb_typeof(p_learners) <> 'object' then
    raise exception 'a language and the learners'' edition' using errcode = '22023';
  end if;
  if length(p_learners::text) > 60000 then
    raise exception 'the learners'' edition is too long' using errcode = '22023';
  end if;
  select * into v from public.newsletter_issues where id = p_id for update;
  if v.id is null then
    raise exception 'no such issue' using errcode = '22023';
  end if;
  update public.newsletter_issues
     set learners = learners || jsonb_build_object(p_lang, p_learners),
         status = 'draft', approver = null, published_at = null, writer = auth.uid()
   where id = p_id;
  perform public.write_audit('newsletter.learners_save', p_id::text, null,
    jsonb_build_object('month', v.month, 'language', p_lang), null);
end
$$;

/** Saves a picture for a slot (replacing the one there); the issue goes back to draft. */
create function public.newsletter_picture_save(p_issue uuid, p_slot text, p_data_url text,
  p_face boolean, p_alt text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications write the newsletter' using errcode = '42501';
  end if;
  if p_face is null then
    raise exception 'say whether the picture shows a face' using errcode = '22023';
  end if;
  insert into public.newsletter_pictures (issue_id, slot, data_url, face, alt, saved_by)
  values (p_issue, p_slot, p_data_url, p_face, btrim(p_alt), auth.uid())
  on conflict (issue_id, slot) do update
    set data_url = excluded.data_url, face = excluded.face, alt = excluded.alt,
        saved_by = excluded.saved_by, saved_at = now();
  update public.newsletter_issues
     set status = 'draft', approver = null, published_at = null, writer = auth.uid()
   where id = p_issue;
  perform public.write_audit('newsletter.picture_save', p_issue::text, null,
    jsonb_build_object('slot', p_slot, 'face', p_face), null);
end
$$;

/** Removes a slot's picture. */
create function public.newsletter_picture_delete(p_issue uuid, p_slot text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications write the newsletter' using errcode = '42501';
  end if;
  delete from public.newsletter_pictures where issue_id = p_issue and slot = p_slot;
  update public.newsletter_issues
     set status = 'draft', approver = null, published_at = null, writer = auth.uid()
   where id = p_issue;
  perform public.write_audit('newsletter.picture_delete', p_issue::text, null,
    jsonb_build_object('slot', p_slot), null);
end
$$;

/** The editor's view of an issue's pictures and its learners' edition. */
create function public.newsletter_learners_read(p_issue uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'learners', i.learners,
      'pictures', coalesce((select jsonb_agg(jsonb_build_object('slot', p.slot,
          'data_url', p.data_url, 'bytes', p.bytes, 'face', p.face, 'alt', p.alt)
          order by p.slot)
        from public.newsletter_pictures p where p.issue_id = i.id), '[]'::jsonb),
      'problems', to_jsonb(public.newsletter_learners_problems(i.id)))
      from public.newsletter_issues i where i.id = p_issue);
end
$$;

/** Someone other than the writer approves an issue; it shows from p_at (now if null). */
create or replace function public.newsletter_issue_publish(p_id uuid, p_at timestamptz default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
  v_problems text[];
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications publish the newsletter' using errcode = '42501';
  end if;
  select * into v from public.newsletter_issues where id = p_id for update;
  if v.id is null or v.status = 'published' then
    raise exception 'only an unpublished issue can be approved' using errcode = '22023';
  end if;
  if v.writer = auth.uid() then
    raise exception 'someone else approves an issue' using errcode = '42501';
  end if;
  if v.ai_drafted then
    raise exception 'AI drafted: a person edits the wording before it is approved'
      using errcode = '22023';
  end if;
  if public.newsletter_has_sponsor(v.adult)
     and not (select s.sponsor_slot from public.newsletter_settings s where s.id = 1) then
    raise exception 'the sponsor slot is switched off' using errcode = '22023';
  end if;
  -- The learners' edition (The Build) replaces the child edition: one of them in English.
  if not (v.adult ? 'en' and (v.child ? 'en' or v.learners ? 'en')) then
    raise exception 'an issue needs both editions in English' using errcode = '22023';
  end if;
  if v.learners <> '{}'::jsonb then
    v_problems := public.newsletter_learners_problems(p_id);
    if cardinality(v_problems) > 0 then
      raise exception 'the learners'' edition can''t be approved: %', array_to_string(v_problems, '; ')
        using errcode = '22023';
    end if;
  end if;
  if p_at is not null and p_at < now() - interval '1 minute' then
    raise exception 'the time to publish has passed' using errcode = '22023';
  end if;
  update public.newsletter_issues
     set status = 'published', approver = auth.uid(), published_at = coalesce(p_at, now()),
         ai_drafted = false
   where id = p_id;
  perform public.write_audit('newsletter.publish', p_id::text, null,
    jsonb_build_object('month', v.month, 'special', v.special,
                       'at', coalesce(p_at, now())), null);
end
$$;

/**
 * The record to beat on each mission board world (TB-4): first place in the most recently
 * confirmed public or official simulator competition on that world, with the winning team's
 * name and school when the leaderboard shows them. Never a learner's nickname (TB-3).
 */
create function public.newsletter_world_records(p_worlds text[]) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  out jsonb := '[]'::jsonb;
  w text;
  c record;
  l record;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  foreach w in array coalesce(p_worlds, '{}') loop
    select x.id, x.name into c from public.competitions x
     where x.world_id = w and (x.official or x.visibility = 'public')
       and x.hidden_at is null and not x.needs_check and x.results_confirmed_at is not null
     order by x.results_confirmed_at desc
     limit 1;
    continue when c.id is null;
    -- A team's name only: a learner's nickname is for the leaderboard, not the magazine (TB-3).
    select case when b.kind = 'team' then b.name end as team, b.organisation, b.time_ms, b.score
      into l from public.competition_leaderboard(c.id) b
     where b.place = 1 and not b.provisional and not b.flagged and b.status = 'done'
     order by b.bracket
     limit 1;
    continue when l is null or l.score is null;
    out := out || jsonb_build_object('world', w, 'competition', c.name, 'team', l.team,
      'school', l.organisation, 'time_ms', l.time_ms, 'score', l.score);
  end loop;
  return out;
end
$$;
revoke all on function public.newsletter_world_records(text[]) from public, anon;
grant execute on function public.newsletter_world_records(text[]) to authenticated;

revoke all on function public.newsletter_learners_problems(uuid),
  public.newsletter_learners_save(uuid, text, jsonb),
  public.newsletter_picture_save(uuid, text, text, boolean, text),
  public.newsletter_picture_delete(uuid, text), public.newsletter_learners_read(uuid)
  from public, anon;
grant execute on function public.newsletter_learners_save(uuid, text, jsonb),
  public.newsletter_picture_save(uuid, text, text, boolean, text),
  public.newsletter_picture_delete(uuid, text), public.newsletter_learners_read(uuid)
  to authenticated;
revoke all on function public.newsletter_learners_problems(uuid) from authenticated;
