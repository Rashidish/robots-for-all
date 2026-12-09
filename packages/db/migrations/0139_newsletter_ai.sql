-- Newsletter NL-c2 (spec docs/specs/newsletter.md NL-5, NL-11): AI wording and the sponsor slot.
--   * AI wording: the back office asks the helper service (apps/helper, /helper/newsletter) for
--     a short opening for each edition, from the month's lesson titles and competition names only
--     (never a person's name). newsletter_ai_take counts it against the helper's switch, the
--     writer's daily questions and the platform's monthly caps, like any adult question.
--   * An issue saved with AI wording nobody changed is "AI drafted" and can't be approved until a
--     person edits it (newsletter_issue_mark_ai; newsletter_issue_publish checks).
--   * Sponsor slot: a switch, off at first, that only the owner changes (audited). While it is off
--     an issue with a sponsor line can't be saved or approved, and switching it off takes sponsor
--     lines out of every issue, so none shows on News or goes by email.

create table public.newsletter_settings (
  id int primary key default 1 check (id = 1),
  sponsor_slot boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.newsletter_settings (id) values (1);
alter table public.newsletter_settings enable row level security;
revoke all on public.newsletter_settings from public, anon, authenticated;

/** An edition ({ "<lang>": { title, blocks } }) with a sponsor line in any language. */
create function public.newsletter_has_sponsor(p_edition jsonb) returns boolean
language sql immutable
set search_path = ''
as $$
  select exists (select 1 from jsonb_each(coalesce(p_edition, '{}'::jsonb)) e(k, v),
                       jsonb_array_elements(coalesce(v -> 'blocks', '[]'::jsonb)) b
                  where b ->> 'type' = 'sponsor')
$$;

/** The edition without its sponsor lines. */
create function public.newsletter_without_sponsor(p_edition jsonb) returns jsonb
language sql immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(e.k, jsonb_set(e.v, '{blocks}',
           coalesce((select jsonb_agg(b) from jsonb_array_elements(e.v -> 'blocks') b
                      where b ->> 'type' <> 'sponsor'), '[]'::jsonb))), '{}'::jsonb)
    from jsonb_each(coalesce(p_edition, '{}'::jsonb)) e(k, v)
$$;

/** The newsletter settings, for the back office. */
create function public.newsletter_settings_read() returns table (sponsor_slot boolean)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  return query select s.sponsor_slot from public.newsletter_settings s where s.id = 1;
end
$$;

/** The owner switches the sponsor slot on or off; off takes every sponsor line out. */
create function public.newsletter_sponsor_switch(p_on boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only the owner switches the sponsor slot' using errcode = '42501';
  end if;
  update public.newsletter_settings set sponsor_slot = coalesce(p_on, false), updated_at = now()
   where id = 1;
  if not coalesce(p_on, false) then
    update public.newsletter_issues set adult = public.newsletter_without_sponsor(adult)
     where public.newsletter_has_sponsor(adult);
  end if;
  perform public.write_audit('newsletter.sponsor_slot', 'newsletter_settings', null,
    jsonb_build_object('on', coalesce(p_on, false)), null);
end
$$;

/**
 * Before the helper service writes AI wording for the newsletter: the caller may write it, the
 * helper is on, and the caller's daily questions and the platform's monthly caps allow one more.
 * Returns null when it may go ahead, else the reason (off, daily_cap, month_cap, budget).
 */
create function public.newsletter_ai_take() returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  s public.helper_settings;
  v_day date := public.helper_today();
  v_month date := date_trunc('month', v_day)::date;
  v_m public.helper_month;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  select * into s from public.helper_settings where id = 1;
  if not s.enabled then return 'off'; end if;
  if coalesce((select u.asked from public.helper_usage u
                where u.subject = auth.uid() and u.day = v_day), 0) >= s.adult_daily then
    return 'daily_cap';
  end if;
  select * into v_m from public.helper_month m where m.month = v_month;
  if coalesce(v_m.questions, 0) >= s.month_questions then return 'month_cap'; end if;
  if coalesce(v_m.spend_cents, 0) >= s.month_budget_cents then return 'budget'; end if;
  insert into public.helper_usage as u (subject, day, asked) values (auth.uid(), v_day, 1)
  on conflict (subject, day) do update set asked = u.asked + 1;
  insert into public.helper_month as m (month, questions) values (v_month, 1)
  on conflict (month) do update set questions = m.questions + 1;
  perform public.helper_count_day('adult', 1, 0, 0, 0, 0);
  return null;
end
$$;

/** After a save: whether the issue's words are AI wording nobody has changed yet. */
create function public.newsletter_issue_mark_ai(p_id uuid, p_ai boolean) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications' using errcode = '42501';
  end if;
  update public.newsletter_issues set ai_drafted = coalesce(p_ai, false)
   where id = p_id and status <> 'published';
  if coalesce(p_ai, false) then
    perform public.write_audit('newsletter.ai_drafted', p_id::text, null, null, null);
  end if;
end
$$;

/** Saves one language of an issue (a new draft when p_id is null). Saving takes it back to draft. */
create or replace function public.newsletter_issue_save(
  p_id uuid, p_month text, p_special int, p_lang text, p_adult jsonb, p_child jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
  v_id uuid;
begin
  if not public.can_communicate() then
    raise exception 'only the owner or communications write the newsletter' using errcode = '42501';
  end if;
  if p_lang !~ '^[a-z]{2,3}$' then
    raise exception 'unknown language' using errcode = '22023';
  end if;
  if public.newsletter_has_sponsor(jsonb_build_object(p_lang, p_adult))
     and not (select s.sponsor_slot from public.newsletter_settings s where s.id = 1) then
    raise exception 'the sponsor slot is switched off' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.newsletter_issues (month, special, adult, child, writer)
    values (p_month, coalesce(p_special, 0),
            jsonb_build_object(p_lang, p_adult), jsonb_build_object(p_lang, p_child), auth.uid())
    returning * into v;
  else
    select * into v from public.newsletter_issues where id = p_id for update;
    if v.id is null then
      raise exception 'no such issue' using errcode = '22023';
    end if;
    update public.newsletter_issues
       set month = p_month, special = coalesce(p_special, 0),
           adult = adult || jsonb_build_object(p_lang, p_adult),
           child = child || jsonb_build_object(p_lang, p_child),
           status = 'draft', approver = null, published_at = null, writer = auth.uid()
     where id = p_id
     returning * into v;
  end if;
  v_id := v.id;
  perform public.write_audit('newsletter.save', v_id::text, null,
    jsonb_build_object('month', v.month, 'special', v.special, 'language', p_lang), null);
  return v_id;
end
$$;

/** Someone other than the writer approves an issue; it shows on News from p_at (now if null). */
create or replace function public.newsletter_issue_publish(p_id uuid, p_at timestamptz default null)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.newsletter_issues;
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
  if not (v.adult ? 'en' and v.child ? 'en') then
    raise exception 'an issue needs both editions in English' using errcode = '22023';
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

revoke all on function public.newsletter_has_sponsor(jsonb), public.newsletter_without_sponsor(jsonb),
  public.newsletter_settings_read(), public.newsletter_sponsor_switch(boolean),
  public.newsletter_ai_take(), public.newsletter_issue_mark_ai(uuid, boolean)
  from public, anon;
grant execute on function public.newsletter_settings_read(), public.newsletter_sponsor_switch(boolean),
  public.newsletter_ai_take(), public.newsletter_issue_mark_ai(uuid, boolean)
  to authenticated;
