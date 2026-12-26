-- Growth engine GE-e (docs/specs/growth-engine.md GE-13, acceptance 6; private, as 0476): adult
-- testimonials, behind the testimonials legal switch (lawyer review §3.18).
--   * Adults only: a teacher, principal, coach, parent or funder. Never children: no quote, photo
--     or voice of a child, and the person recording one confirms no child is quoted, named or
--     pictured. A testimonial is words only (no photo or audio column).
--   * Written consent per quote: the consent wording's version, the date it was given and how
--     (email, form or paper). The giver chooses what is shown with the quote (name, role,
--     organisation) and where it may be used (website, proposals, newsletters, social media).
--   * Withdrawable at any time, whatever the switch: the words and the name are wiped at once, the
--     testimonial leaves the list drafts may use (the facts library for drafting), and every draft
--     that used it loses the quote and its source and goes back to draft. Anything already
--     published outside the platform must be taken down within 7 days: takedown_by is shown, and a
--     person records when it is done. Every step is audited without the words.
--   * Drafts use a testimonial by naming it as a source, `testimonial:<id>`. A draft citing one that
--     is withdrawn, not allowed for that kind of draft, or used while the switch is off is flagged
--     and can't be approved.
--   * No AI input: testimonials hold adults' names, so they never reach the drafting path (GE-3).

insert into public.legal_switches (key, about, review_ref) values
  ('testimonials',
   'Adult testimonials (teachers, principals, coaches, parents, funders) with written consent per quote, shown as the giver chooses and used where they allow; never children.',
   'Testimonials and AI-drafted marketing (lawyer review §3.18)');

create table public.ge_testimonials (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'active' check (status in ('active', 'withdrawn')),
  giver_name text check (giver_name is null or char_length(giver_name) between 2 and 80),
  role text not null check (role in ('teacher', 'principal', 'coach', 'parent', 'funder')),
  organisation text check (organisation is null or char_length(organisation) between 2 and 120),
  quote text check (quote is null or char_length(quote) between 10 and 600),
  show_name boolean not null default false,
  show_role boolean not null default true,
  show_organisation boolean not null default false,
  uses text[] not null check (cardinality(uses) between 1 and 4
    and uses <@ array['website', 'proposals', 'newsletters', 'social']),
  consent_version text not null check (consent_version ~ '^[0-9]+\.[0-9]+$'),
  consent_on date not null,
  consent_how text not null check (consent_how in ('email', 'form', 'paper')),
  -- The person recording it confirms no child is quoted, named or pictured (GE-13).
  no_child boolean not null check (no_child),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  takedown_by date,
  taken_down_at timestamptz,
  taken_down_by uuid references auth.users (id) on delete set null,
  check ((status = 'active') = (quote is not null and giver_name is not null)),
  check ((status = 'withdrawn') = (withdrawn_at is not null and takedown_by is not null)),
  check (not show_organisation or organisation is not null or status = 'withdrawn'),
  check (taken_down_at is null or status = 'withdrawn')
);
alter table public.ge_testimonials enable row level security;
revoke all on public.ge_testimonials from public, anon, authenticated;

/** The line shown with a quote, as the giver chose: name, role and organisation, or a role. */
create function public.ge_testimonial_credit(t public.ge_testimonials) returns text
language sql immutable
set search_path = ''
as $$
  select coalesce(nullif(concat_ws(', ',
      case when t.show_name then t.giver_name end,
      case when t.show_role or not (t.show_name or t.show_organisation) then
        case t.role when 'teacher' then 'Teacher' when 'principal' then 'Principal'
          when 'coach' then 'Coach' when 'parent' then 'Parent' when 'funder' then 'Funder' end
      end,
      case when t.show_organisation then t.organisation end), ''), 'Adult')
$$;
revoke all on function public.ge_testimonial_credit(public.ge_testimonials)
  from public, anon, authenticated;

/** Where a kind of draft is used, for the giver's choices. */
create function public.ge_testimonial_use(p_kind text) returns text
language sql immutable
set search_path = ''
as $$
  select case p_kind when 'proposal' then 'proposals' when 'letter' then 'proposals'
    when 'newsletter' then 'newsletters' when 'event_followup' then 'newsletters'
    when 'social' then 'social' end
$$;
revoke all on function public.ge_testimonial_use(text) from public, anon, authenticated;

/** An adult's testimonial, recorded with its consent while the switch is on. Returns its id. */
create function public.ge_testimonial_add(
  p_name text, p_role text, p_organisation text, p_quote text, p_show_name boolean,
  p_show_role boolean, p_show_organisation boolean, p_uses text[], p_consent_version text,
  p_consent_on date, p_consent_how text, p_no_child boolean
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public.ge_require('any');
  if not public.legal_switch_on('testimonials') then
    raise exception 'testimonials are not open: the legal switch is off' using errcode = '42501';
  end if;
  if not coalesce(p_no_child, false) then
    raise exception 'testimonials never quote, name or picture a child' using errcode = '22023';
  end if;
  if p_consent_on is null or p_consent_on > current_date then
    raise exception 'the consent needs the date it was given' using errcode = '22023';
  end if;
  insert into public.ge_testimonials (giver_name, role, organisation, quote, show_name,
    show_role, show_organisation, uses, consent_version, consent_on, consent_how, no_child,
    created_by)
  values (btrim(p_name), p_role, nullif(btrim(coalesce(p_organisation, '')), ''), btrim(p_quote),
    coalesce(p_show_name, false), coalesce(p_show_role, true),
    coalesce(p_show_organisation, false),
    (select array_agg(distinct u order by u) from unnest(p_uses) u), p_consent_version,
    p_consent_on, p_consent_how, true, auth.uid())
  returning id into v_id;
  perform public.write_audit('growth.testimonial', 'ge_testimonial:' || v_id, null,
    jsonb_build_object('role', p_role, 'uses', p_uses), null);
  return v_id;
end
$$;
revoke all on function public.ge_testimonial_add(text, text, text, text, boolean, boolean,
  boolean, text[], text, date, text, boolean) from public, anon;
grant execute on function public.ge_testimonial_add(text, text, text, text, boolean, boolean,
  boolean, text[], text, date, text, boolean) to authenticated;

/**
 * The testimonials: active ones with their words, credit line and the source line a draft uses;
 * withdrawn ones without any words, with the take-down date. Usable says whether drafts may use
 * them now (the switch on).
 */
create function public.ge_testimonials_list() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  return jsonb_build_object(
    'open', public.legal_switch_on('testimonials'),
    'active', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'quote', t.quote,
        'credit', public.ge_testimonial_credit(t), 'role', t.role, 'name', t.giver_name,
        'organisation', t.organisation, 'uses', to_jsonb(t.uses),
        'consent_version', t.consent_version, 'consent_on', t.consent_on,
        'consent_how', t.consent_how, 'created_at', t.created_at,
        'source', 'testimonial:' || t.id) order by t.created_at desc)
      from public.ge_testimonials t where t.status = 'active'), '[]'::jsonb),
    'withdrawn', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'role', t.role,
        'withdrawn_at', t.withdrawn_at, 'takedown_by', t.takedown_by,
        'taken_down_at', t.taken_down_at,
        'overdue', t.taken_down_at is null and t.takedown_by < current_date)
        order by t.withdrawn_at desc)
      from public.ge_testimonials t where t.status = 'withdrawn'), '[]'::jsonb));
end
$$;
revoke all on function public.ge_testimonials_list() from public, anon;
grant execute on function public.ge_testimonials_list() to authenticated;

/**
 * Withdraws a testimonial (allowed whatever the switch): wipes its words and name, takes the quote
 * and its source out of every draft that used it and sends those drafts back to draft, and sets
 * the 7-day take-down date for anything already published. Returns how many drafts changed.
 */
create function public.ge_testimonial_withdraw(p_id uuid) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_testimonials;
  v_ref text := 'testimonial:' || p_id;
  v_n int;
begin
  perform public.ge_require('any');
  select * into v from public.ge_testimonials t where t.id = p_id for update;
  if not found then
    raise exception 'no such testimonial' using errcode = 'P0002';
  end if;
  if v.status = 'withdrawn' then
    return 0;
  end if;
  update public.ge_drafts d
     set body = replace(d.body, v.quote, '[testimonial withdrawn]'),
         sources = coalesce((select jsonb_agg(x) from jsonb_array_elements(d.sources) x
                              where x ->> 'source' is distinct from v_ref), '[]'::jsonb),
         flags = d.flags || jsonb_build_array(jsonb_build_object('kind', 'testimonial',
           'text', 'A testimonial used here was withdrawn and taken out: check the text')),
         status = 'draft', approved_by = null, approved_at = null, updated_at = now()
   where exists (select 1 from jsonb_array_elements(d.sources) x where x ->> 'source' = v_ref)
      or position(v.quote in d.body) > 0;
  get diagnostics v_n = row_count;
  update public.ge_testimonials t
     set status = 'withdrawn', giver_name = null, organisation = null, quote = null,
         show_name = false, show_organisation = false, withdrawn_at = now(),
         takedown_by = current_date + 7
   where t.id = p_id;
  perform public.write_audit('growth.testimonial_withdrawn', 'ge_testimonial:' || p_id, null,
    jsonb_build_object('drafts', v_n), null);
  return v_n;
end
$$;
revoke all on function public.ge_testimonial_withdraw(uuid) from public, anon;
grant execute on function public.ge_testimonial_withdraw(uuid) to authenticated;

/** A person records that a withdrawn quote is gone from everything already published. */
create function public.ge_testimonial_taken_down(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  update public.ge_testimonials t set taken_down_at = now(), taken_down_by = auth.uid()
   where t.id = p_id and t.status = 'withdrawn' and t.taken_down_at is null;
  if not found then
    raise exception 'no withdrawn testimonial waiting to be taken down' using errcode = 'P0002';
  end if;
  perform public.write_audit('growth.testimonial_taken_down', 'ge_testimonial:' || p_id, null,
    null, null);
end
$$;
revoke all on function public.ge_testimonial_taken_down(uuid) from public, anon;
grant execute on function public.ge_testimonial_taken_down(uuid) to authenticated;

/** The problems with the testimonials a draft cites, as claims-check flags. */
create function public.ge_testimonial_flags(p_kind text, p_sources jsonb) returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', 'testimonial', 'text', problem)), '[]'::jsonb)
    from (
      select case
               when t.id is null or t.status <> 'active'
                 then 'A testimonial cited here is withdrawn or unknown: take it out'
               when not public.legal_switch_on('testimonials')
                 then 'Testimonials are off (legal switch): take the quote out'
               when not (public.ge_testimonial_use(p_kind) = any (t.uses))
                 then 'The giver did not agree to this testimonial being used here'
             end as problem
        from jsonb_array_elements(case when jsonb_typeof(p_sources) = 'array' then p_sources
                                       else '[]'::jsonb end) x
        left join public.ge_testimonials t
          on t.id = case when x ->> 'source' ~ '^testimonial:[0-9a-f-]{36}$'
                         then substr(x ->> 'source', 13)::uuid end
       where x ->> 'source' like 'testimonial:%'
    ) p
   where p.problem is not null
$$;
revoke all on function public.ge_testimonial_flags(text, jsonb) from public, anon, authenticated;

/**
 * Every save of a draft adds the testimonial flags; an approval is refused while there are any
 * (the claims check's own flags are checked by ge_draft_approve).
 */
create function public.ge_drafts_testimonials() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_flags jsonb := public.ge_testimonial_flags(new.kind, new.sources);
begin
  if jsonb_array_length(v_flags) > 0 then
    if new.status = 'approved' then
      raise exception 'the claims check flagged this draft: a testimonial can''t be used here'
        using errcode = '22023';
    end if;
    new.flags := coalesce((select jsonb_agg(f) from jsonb_array_elements(new.flags) f
                            where f ->> 'kind' is distinct from 'testimonial'
                               or f ->> 'text' not like 'A testimonial cited%'
                              and f ->> 'text' not like 'Testimonials are off%'
                              and f ->> 'text' not like 'The giver did not agree%'),
                   '[]'::jsonb) || v_flags;
  end if;
  return new;
end
$$;
revoke all on function public.ge_drafts_testimonials() from public, anon, authenticated;
create trigger ge_drafts_testimonials before insert or update on public.ge_drafts
  for each row execute function public.ge_drafts_testimonials();
