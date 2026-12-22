-- Partners and funders register FR-b2a (docs/specs/funders-register.md FR-15): links and uploads.
-- Staff paste a link or upload a PDF (an annual report, a magazine); the back office reads its
-- words and finds organisation names by matching them against the register and a list of known
-- funder names (kept here), plus funder-shaped names ("... Foundation", "Department of ...").
-- The names a person ticks become "to check" cards, or join the organisation already there, with
-- where they were found. An uploaded PDF is read in memory and never stored. No AI calls (FR-27).
-- Private class (the back office's register, docs/split-classes.json).

-- An uploaded file has no address: its source keeps the fact ("Hello World issue 25") alone.
alter table public.fr_sources alter column url drop not null;

/** FR-15: names of funders we know of but haven't added, matched in links and uploads. */
create table public.fr_known_names (
  name_key text primary key check (char_length(name_key) >= 3),
  name text not null check (char_length(name) between 3 and 160),
  added_by uuid,
  added_at timestamptz not null default now()
);
alter table public.fr_known_names enable row level security;
revoke all on public.fr_known_names from public, anon, authenticated;

/** The known funder names, A to Z. */
create function public.fr_known_name_list()
returns setof text
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return query select k.name from public.fr_known_names k order by lower(k.name);
end
$$;
revoke all on function public.fr_known_name_list() from public, anon;
grant execute on function public.fr_known_name_list() to authenticated;

/** Replaces the known funder names (one per line in the back office; at most 2000). */
create function public.fr_save_known_names(p_names text[])
returns int
language plpgsql security definer
set search_path = ''
as $$
declare
  v_n int;
begin
  perform public.fr_require();
  if coalesce(array_length(p_names, 1), 0) > 2000 then
    raise exception 'at most 2000 names' using errcode = '22023';
  end if;
  delete from public.fr_known_names where true;
  insert into public.fr_known_names (name_key, name, added_by)
    select distinct on (public.fr_name_key(n)) public.fr_name_key(n), left(n, 160), auth.uid()
    from (select btrim(x) n from unnest(coalesce(p_names, '{}')) x) s
    where char_length(n) >= 3 and char_length(public.fr_name_key(n)) >= 3
    order by public.fr_name_key(n), n;
  get diagnostics v_n = row_count;
  perform public.write_audit('funders.known_names_saved', 'fr_known_names', null,
    jsonb_build_object('count', v_n), null);
  return v_n;
end
$$;
revoke all on function public.fr_save_known_names(text[]) from public, anon;
grant execute on function public.fr_save_known_names(text[]) to authenticated;

/** What reading a link or upload needs: the rules, the register's names and the known names. */
create function public.fr_found_plan()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
begin
  perform public.fr_require();
  return jsonb_build_object(
    'fit_tags', coalesce((select jsonb_agg(jsonb_build_object('id', t.id,
      'keywords', to_jsonb(t.keywords)) order by t.sort) from public.fr_fit_tags t), '[]'),
    'kinds', coalesce((select jsonb_object_agg(k.kind, to_jsonb(k.keywords))
      from public.fr_kind_keywords k), '{}'),
    'register', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name,
      'card', o.card)) from public.fr_organisations o where char_length(o.name_key) >= 4), '[]'),
    'known', coalesce((select jsonb_agg(k.name) from public.fr_known_names k), '[]'));
end
$$;
revoke all on function public.fr_found_plan() from public, anon;
grant execute on function public.fr_found_plan() to authenticated;

/**
 * FR-15: a name a person ticked becomes a "to check" card, or joins the organisation with the same
 * name (FR-17), keeping where it was found. A card still to check takes the matched fit tags and,
 * if it has none, the matched kind; a kept, snoozed or rejected one keeps its labels. No funding
 * call is made from a mention. p: { name, fact, url?, excerpt?, fit_tags[], kind? }.
 * Returns the organisation's id.
 */
create function public.fr_collect_found(p jsonb)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text := left(btrim(coalesce(p ->> 'name', '')), 160);
  v_url text := nullif(btrim(coalesce(p ->> 'url', '')), '');
  v_tags text[] := array(select t from jsonb_array_elements_text(coalesce(p -> 'fit_tags', '[]')) t
    where t in (select id from public.fr_fit_tags));
  v_kind text := nullif(p ->> 'kind', '');
  v_id uuid;
begin
  perform public.fr_require();
  if char_length(v_name) < 2 or char_length(public.fr_name_key(v_name)) < 2 then
    raise exception 'give the organisation''s name' using errcode = '22023';
  end if;
  if v_url is not null and v_url !~ '^https://' then
    raise exception 'a link must be https' using errcode = '22023';
  end if;
  if v_kind is not null and v_kind not in ('corporate_csi', 'foundation_trust', 'government',
      'international', 'university', 'nonprofit', 'in_kind') then
    v_kind := null;
  end if;
  select o.id into v_id from public.fr_organisations o
    where o.name_key <> '' and o.name_key = public.fr_name_key(v_name)
    order by (o.card = 'kept') desc, o.created_at limit 1;
  if v_id is null then
    insert into public.fr_organisations (name, kind, fit_tags, updated_by)
      values (v_name, v_kind, v_tags, auth.uid())
      returning id into v_id;
    perform public.write_audit('funders.card_found', 'fr_organisation:' || v_id, null,
      jsonb_build_object('name', v_name, 'url', v_url, 'fact', p ->> 'fact'), null);
  else
    update public.fr_organisations o set
      fit_tags = case when o.card = 'to_check'
        then array(select distinct unnest(o.fit_tags || v_tags)) else o.fit_tags end,
      kind = case when o.card = 'to_check' then coalesce(o.kind, v_kind) else o.kind end,
      updated_at = now()
      where o.id = v_id;
    perform public.write_audit('funders.found_joined', 'fr_organisation:' || v_id, null,
      jsonb_build_object('url', v_url, 'fact', p ->> 'fact'), null);
  end if;
  insert into public.fr_sources (organisation_id, fact, url, excerpt)
    values (v_id, left(btrim(coalesce(nullif(btrim(p ->> 'fact'), ''), 'Found here')), 300),
      v_url, left(btrim(coalesce(p ->> 'excerpt', '')), 2000));
  return v_id;
end
$$;
revoke all on function public.fr_collect_found(jsonb) from public, anon;
grant execute on function public.fr_collect_found(jsonb) to authenticated;
