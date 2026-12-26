-- Growth engine GE-e (docs/specs/growth-engine.md GE-13, acceptance 6; lawyer review §3.18;
-- private): testimonials from adults, behind the testimonials legal switch.
--   * Adults only: a teacher, principal, coach, parent or funder gives a quote about their own
--     work with Robots For All. Never children: no quote, photo or voice of a learner, and there is
--     nowhere to keep one (text only; whoever records it confirms the quote is an adult's own).
--   * Consent per quote: where it may be used (the website, proposals, the newsletter, social
--     media), and the name, role and organisation shown exactly as the person chose (each may be
--     left out). The consent wording they agreed to and how it was given are kept with the quote.
--     A quote is never edited: a changed quote is a new consent.
--   * Recording a new quote, and using one, waits for the legal switch; withdrawing and taking
--     down always work, switch on or off.
--   * Withdrawal (any time, by privacy@): the quote leaves the facts library at once and is taken
--     out of every draft (acceptance 6); a draft that was approved goes back to draft, so a person
--     approves it again. Takedown is due within 7 days: a person confirms it is off the website,
--     the newsletter archive and social media, and the quote, the names and the consent note are
--     then erased (only the dates, the kind of person and the uses stay, for the audit).
-- Testimonials don't reach the AI drafter (GE-3's input allow-list is unchanged): a person puts
-- a quote into a draft from the facts library.

insert into public.legal_switches (key, about, review_ref) values
  ('testimonials',
   'Testimonials from adults (teachers, principals, coaches, parents, funders): a quote with the name, role and organisation as they chose, used on the website, proposals, the newsletter or social media, withdrawable at any time and taken down within 7 days. Never children.',
   'Testimonials and AI-drafted marketing (lawyer review §3.18)');

create table public.ge_testimonials (
  id uuid primary key default gen_random_uuid(),
  quote text check (quote is null or char_length(quote) between 10 and 600),
  -- Who gave it, as written on their consent: to find it when they withdraw. Never shown.
  giver text check (giver is null or char_length(giver) between 2 and 80),
  giver_kind text not null
    check (giver_kind in ('teacher', 'principal', 'coach', 'parent', 'funder')),
  -- Shown exactly as the person chose; null leaves it out.
  name_shown text check (name_shown is null or char_length(name_shown) between 2 and 80),
  role_shown text check (role_shown is null or char_length(role_shown) between 2 and 80),
  organisation_shown text
    check (organisation_shown is null or char_length(organisation_shown) between 2 and 120),
  uses text[] not null check (cardinality(uses) between 1 and 4
    and uses <@ array['website', 'proposals', 'newsletter', 'social']),
  consent_wording text check (consent_wording is null or char_length(consent_wording) between 20 and 1000),
  consent_note text check (consent_note is null or char_length(consent_note) between 2 and 300),
  consent_on date not null,
  recorded_by uuid references auth.users (id) on delete set null,
  recorded_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  withdrawn_by uuid references auth.users (id) on delete set null,
  takedown_due timestamptz,
  taken_down_at timestamptz,
  taken_down_by uuid references auth.users (id) on delete set null,
  check ((withdrawn_at is null) = (takedown_due is null)),
  check (taken_down_at is null or withdrawn_at is not null),
  -- Until it is taken down the quote and its consent are kept; afterwards they are erased.
  check ((taken_down_at is null) = (quote is not null and giver is not null
    and consent_wording is not null and consent_note is not null))
);
create index ge_testimonials_open on public.ge_testimonials (withdrawn_at, recorded_at desc);
alter table public.ge_testimonials enable row level security;
revoke all on public.ge_testimonials from public, anon, authenticated;

/** "Name, role, organisation", as the person chose (empty when they chose none). */
create function public.ge_testimonial_attribution(t public.ge_testimonials) returns text
language sql immutable
set search_path = ''
as $$
  select concat_ws(', ', t.name_shown, t.role_shown, t.organisation_shown)
$$;
revoke all on function public.ge_testimonial_attribution(public.ge_testimonials)
  from public, anon, authenticated;

/** The source line a draft gives for a quote (GE-5: every fact carries its source). */
create function public.ge_testimonial_source(t public.ge_testimonials) returns text
language sql immutable
set search_path = ''
as $$
  select 'Testimonial ' || left(t.id::text, 8) || ', consent of ' || to_char(t.consent_on,
    'YYYY-MM-DD')
$$;
revoke all on function public.ge_testimonial_source(public.ge_testimonials)
  from public, anon, authenticated;

/**
 * Records a quote with its consent (GE-13). Refused while the legal switch is off. p is
 * { quote, giver, giver_kind, name_shown, role_shown, organisation_shown, uses: [...],
 *   consent_wording, consent_note, consent_on, adult: true }.
 */
create function public.ge_testimonial_save(p jsonb) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_uses text[];
  v_on date;
begin
  perform public.ge_require('any');
  if not public.legal_switch_on('testimonials') then
    raise exception 'testimonials are switched off until the lawyer has signed off'
      using errcode = '42501';
  end if;
  if coalesce((p ->> 'adult')::boolean, false) is not true then
    raise exception 'only an adult''s own words: never a child''s quote, photo or voice'
      using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct u), '{}') into v_uses
    from jsonb_array_elements_text(case when jsonb_typeof(p -> 'uses') = 'array'
      then p -> 'uses' else '[]'::jsonb end) u;
  if cardinality(v_uses) = 0 then
    raise exception 'choose where the quote may be used' using errcode = '22023';
  end if;
  v_on := nullif(btrim(p ->> 'consent_on'), '')::date;
  if v_on is null or v_on > current_date then
    raise exception 'the day consent was given is needed' using errcode = '22023';
  end if;
  insert into public.ge_testimonials (quote, giver, giver_kind, name_shown, role_shown,
    organisation_shown, uses, consent_wording, consent_note, consent_on, recorded_by)
  values (btrim(p ->> 'quote'), btrim(p ->> 'giver'), p ->> 'giver_kind',
    nullif(btrim(p ->> 'name_shown'), ''), nullif(btrim(p ->> 'role_shown'), ''),
    nullif(btrim(p ->> 'organisation_shown'), ''), v_uses, btrim(p ->> 'consent_wording'),
    btrim(p ->> 'consent_note'), v_on, auth.uid())
  returning id into v_id;
  perform public.write_audit('growth.testimonial', 'ge_testimonial:' || v_id, null,
    jsonb_build_object('kind', p ->> 'giver_kind', 'uses', to_jsonb(v_uses)), null);
  return v_id;
end
$$;
revoke all on function public.ge_testimonial_save(jsonb) from public, anon;
grant execute on function public.ge_testimonial_save(jsonb) to authenticated;

/** Every testimonial for the back office: in use, withdrawn (takedown due) and taken down. */
create function public.ge_testimonials_list() returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'quote', t.quote,
      'giver', t.giver, 'giver_kind', t.giver_kind, 'attribution',
      public.ge_testimonial_attribution(t), 'uses', to_jsonb(t.uses), 'consent_on', t.consent_on,
      'consent_note', t.consent_note, 'recorded_at', t.recorded_at,
      'status', case when t.taken_down_at is not null then 'taken_down'
        when t.withdrawn_at is not null then 'withdrawn' else 'active' end,
      'withdrawn_at', t.withdrawn_at, 'takedown_due', t.takedown_due,
      'overdue', t.taken_down_at is null and t.takedown_due < now(),
      'taken_down_at', t.taken_down_at, 'source', public.ge_testimonial_source(t))
    order by (t.withdrawn_at is not null and t.taken_down_at is null) desc,
      t.taken_down_at is not null, t.recorded_at desc)
    from public.ge_testimonials t), '[]'::jsonb);
end
$$;
revoke all on function public.ge_testimonials_list() from public, anon;
grant execute on function public.ge_testimonials_list() to authenticated;

/**
 * The quotes that may be used now, for the facts library: only while the legal switch is on and
 * the consent stands, and only for p_use (website, proposals, newsletter, social; null: any).
 */
create function public.ge_testimonials_usable(p_use text) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.ge_require('any');
  if not public.legal_switch_on('testimonials') then
    return '[]'::jsonb;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'quote', t.quote,
      'attribution', public.ge_testimonial_attribution(t), 'giver_kind', t.giver_kind,
      'uses', to_jsonb(t.uses), 'source', public.ge_testimonial_source(t))
    order by t.recorded_at desc)
    from public.ge_testimonials t
   where t.withdrawn_at is null and (p_use is null or p_use = any (t.uses))), '[]'::jsonb);
end
$$;
revoke all on function public.ge_testimonials_usable(text) from public, anon;
grant execute on function public.ge_testimonials_usable(text) to authenticated;

/**
 * Withdraws a quote (always allowed). It leaves the facts library at once and is taken out of
 * every draft, with its attribution and its source line; an approved draft goes back to draft
 * (acceptance 6). Takedown everywhere else is due within 7 days.
 */
create function public.ge_testimonial_withdraw(p_id uuid, p_note text) returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_testimonials;
  v_source text;
  v_attr text;
  d record;
  v_body text;
  n int := 0;
begin
  perform public.ge_require('any');
  select * into v from public.ge_testimonials t where t.id = p_id for update;
  if not found then
    raise exception 'no such testimonial' using errcode = 'P0002';
  end if;
  if v.withdrawn_at is not null then
    raise exception 'this testimonial is already withdrawn' using errcode = '22023';
  end if;
  update public.ge_testimonials t set withdrawn_at = now(), withdrawn_by = auth.uid(),
    takedown_due = now() + interval '7 days' where t.id = p_id;
  perform public.write_audit('growth.testimonial_withdrawn', 'ge_testimonial:' || p_id, null,
    null, nullif(btrim(coalesce(p_note, '')), ''));

  v_source := public.ge_testimonial_source(v);
  v_attr := public.ge_testimonial_attribution(v);
  for d in
    select g.* from public.ge_drafts g
     where strpos(g.body, v.quote) > 0
        or exists (select 1 from jsonb_array_elements(g.sources) x
                    where x ->> 'source' = v_source or x ->> 'fact' = v.quote)
       for update
  loop
    v_body := replace(d.body, v.quote, '');
    -- The empty quote marks and the attribution line left behind.
    v_body := regexp_replace(v_body, '(“\s*”|"\s*"|‘\s*’)', '', 'g');
    if v_attr <> '' then
      v_body := replace(v_body, '— ' || v_attr, '');
      v_body := replace(v_body, '- ' || v_attr, '');
    end if;
    v_body := btrim(regexp_replace(v_body, E'\n{3,}', E'\n\n', 'g'));
    if v_body = '' then
      v_body := '(A testimonial was withdrawn from this draft.)';
    end if;
    update public.ge_drafts g set body = v_body,
      sources = coalesce((select jsonb_agg(x) from jsonb_array_elements(d.sources) x
                           where x ->> 'source' is distinct from v_source
                             and x ->> 'fact' is distinct from v.quote), '[]'::jsonb),
      status = 'draft', approved_by = null, approved_at = null, updated_at = now()
     where g.id = d.id;
    update public.ge_drafts g set flags = public.ge_check(g.body, g.organisation_id,
      public.ge_source_texts(g.sources)) where g.id = d.id;
    perform public.write_audit('growth.testimonial_out_of_draft', 'ge_draft:' || d.id, null,
      jsonb_build_object('testimonial', p_id, 'was', d.status), null);
    n := n + 1;
  end loop;
  return n;
end
$$;
revoke all on function public.ge_testimonial_withdraw(uuid, text) from public, anon;
grant execute on function public.ge_testimonial_withdraw(uuid, text) to authenticated;

/**
 * A person confirms a withdrawn quote is off the website, the newsletter archive and social media.
 * The quote, who gave it, the names shown and the consent are then erased.
 */
create function public.ge_testimonial_taken_down(p_id uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.ge_testimonials;
begin
  perform public.ge_require('any');
  select * into v from public.ge_testimonials t where t.id = p_id for update;
  if not found then
    raise exception 'no such testimonial' using errcode = 'P0002';
  end if;
  if v.withdrawn_at is null then
    raise exception 'only a withdrawn testimonial is taken down' using errcode = '22023';
  end if;
  if v.taken_down_at is not null then
    return;
  end if;
  update public.ge_testimonials t set taken_down_at = now(), taken_down_by = auth.uid(),
    quote = null, giver = null, name_shown = null, role_shown = null, organisation_shown = null,
    consent_wording = null, consent_note = null
   where t.id = p_id;
  perform public.write_audit('growth.testimonial_taken_down', 'ge_testimonial:' || p_id, null,
    jsonb_build_object('late', now() > v.takedown_due), null);
end
$$;
revoke all on function public.ge_testimonial_taken_down(uuid) from public, anon;
grant execute on function public.ge_testimonial_taken_down(uuid) to authenticated;
