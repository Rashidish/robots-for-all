-- Modules MOD-g4be (docs/specs/modules.md §5.8, Newsletter): issues per month. A month has its
-- regular issue and up to six specials (special 0 to 6, migration 0124), so up to seven issues.
-- Issues per month is now a limit in the register, newsletter.issues_per_month, set from
-- Modules → Limits for the platform only (the newsletter is one for everyone), between 1 and 7,
-- default 7, so nothing changes today.
--   * Counted: the month's issues already published (the issue's own month, regular and specials).
--   * Past it, approving one more issue for that month is refused in plain words (MOD-26); the
--     issue stays a draft, to be published in another month or once the value is raised.
--   * Issues already published stay; nothing is withdrawn or deleted.

insert into public.module_limits (id, module, sub, kind, unit, per, win, direction, dflt, floor,
    ceiling, safety, levels, source)
  values
    ('newsletter.issues_per_month', 'newsletter', null, 'quota', 'count', 'platform', 'month',
     'max', 7, 1, 7, false, array['platform'], 'newsletter_issue_publish (0326)');

/** Someone other than the writer approves an issue (migration 0326), now within issues per month (MOD-g4be). */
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
  -- MOD-g4be: the month's issues already published, regular and specials.
  if (select count(*) from public.newsletter_issues i
       where i.month = v.month and i.status = 'published' and i.id <> p_id)
     >= least(7, greatest(1, public.module_limit_value('newsletter.issues_per_month'))) then
    raise exception 'this month already has as many issues as it may: publish this one in another month'
      using errcode = '22023';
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
