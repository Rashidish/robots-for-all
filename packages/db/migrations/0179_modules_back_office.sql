-- Modules MOD-b (docs/specs/modules.md MOD-5 to MOD-9): the back office manages modules.
--   * Platform switches for every module (MOD-8): competition modules change CPT-8's switch, the
--     others module_switches. Legal switches stay on their own screen; this shows them.
--   * Defaults per kind of organisation (MOD-6). Core modules are always on by default;
--     competition kinds take their defaults from CPT-8's organiser switches.
--   * Each organisation's setting for an add-on module: on, off or the default (MOD-5).
--   * Bulk changes to a list of organisations or a whole kind, with a preview (MOD-7).
--   * Owners only, a reason for every change, and the audit log (MOD-9).
-- Core learning is never withheld from one organisation: only the platform switch turns it off.

create function public.module_owner_check(p_reason text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner changes modules' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 10 and 300 then
    raise exception 'give a reason (10 to 300 characters)' using errcode = '22023';
  end if;
end
$$;

/** The platform switch of one module (MOD-8). */
create function public.set_module_switch(p_module text, p_on boolean, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.modules;
  v_before boolean;
begin
  perform public.module_owner_check(p_reason);
  select * into v from public.modules where id = p_module;
  if v.id is null then raise exception 'no such module' using errcode = '22023'; end if;
  v_before := public.module_platform_on(v.id);
  if v.competition_switch is not null then
    update public.competition_switches
       set is_on = p_on, reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now()
     where key = v.competition_switch;
  else
    update public.module_switches
       set is_on = p_on, reason = btrim(p_reason), updated_by = auth.uid(), updated_at = now()
     where module = v.id;
  end if;
  perform public.write_audit('modules.platform', 'module:' || v.id,
    jsonb_build_object('on', v_before), jsonb_build_object('on', p_on), btrim(p_reason));
end
$$;

/** The default for one kind of organisation (MOD-6). */
create function public.set_module_kind_default(p_module text, p_kind text, p_on boolean,
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v public.modules;
  v_before boolean;
begin
  perform public.module_owner_check(p_reason);
  select * into v from public.modules where id = p_module;
  if v.id is null then raise exception 'no such module' using errcode = '22023'; end if;
  if v.kind = 'core' then
    raise exception 'core learning is on for every kind of organisation' using errcode = '22023';
  end if;
  if v.organiser_defaults then
    raise exception 'competition kinds take their defaults from the organiser switches on Competition switches'
      using errcode = '22023';
  end if;
  select is_on into v_before from public.module_kind_defaults
   where module = v.id and kind = p_kind for update;
  if not found then raise exception 'no such kind of organisation' using errcode = '22023'; end if;
  update public.module_kind_defaults set is_on = p_on where module = v.id and kind = p_kind;
  perform public.write_audit('modules.kind_default', 'module:' || v.id || ':' || p_kind,
    jsonb_build_object('on', v_before), jsonb_build_object('on', p_on), btrim(p_reason));
end
$$;

/** One organisation's setting: 'on', 'off' or 'default' (no setting). Returns nothing. */
create function public.module_apply_org_setting(p_org uuid, p_module text, p_state text,
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  select case when is_on then 'on' else 'off' end into v_before from public.module_org_settings
   where organisation_id = p_org and module = p_module;
  v_before := coalesce(v_before, 'default');
  if v_before = p_state then return; end if;
  if p_state = 'default' then
    delete from public.module_org_settings where organisation_id = p_org and module = p_module;
  else
    insert into public.module_org_settings (organisation_id, module, is_on, reason, set_by)
    values (p_org, p_module, p_state = 'on', btrim(p_reason), auth.uid())
    on conflict (organisation_id, module) do update
      set is_on = excluded.is_on, reason = excluded.reason, set_by = excluded.set_by,
          set_at = now();
  end if;
  perform public.write_audit('modules.organisation', 'organisation:' || p_org || ':' || p_module,
    jsonb_build_object('state', v_before), jsonb_build_object('state', p_state), btrim(p_reason));
end
$$;

create function public.module_org_change_check(p_module text, p_state text) returns void
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  select kind into v_kind from public.modules where id = p_module;
  if v_kind is null then raise exception 'no such module' using errcode = '22023'; end if;
  if v_kind = 'core' then
    raise exception 'core learning can''t be switched for one organisation' using errcode = '22023';
  end if;
  if p_state is null or p_state not in ('on', 'off', 'default') then
    raise exception 'choose on, off or default' using errcode = '22023';
  end if;
end
$$;

/** One organisation's setting for an add-on module (MOD-5). */
create function public.set_module_org_setting(p_org uuid, p_module text, p_state text,
  p_reason text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform public.module_owner_check(p_reason);
  perform public.module_org_change_check(p_module, p_state);
  if not exists (select 1 from public.organisations where id = p_org) then
    raise exception 'no such organisation' using errcode = '22023';
  end if;
  perform public.module_apply_org_setting(p_org, p_module, p_state, p_reason);
end
$$;

/**
 * A bulk change (MOD-7) to a list of organisations, or to every organisation of a kind when
 * p_orgs is null. With p_apply false it only previews: who changes, from what to what, and
 * whether the module would then be on for them. With p_apply true it applies and logs each one.
 */
create function public.bulk_set_module_org_setting(p_module text, p_state text,
  p_orgs uuid[], p_kind text, p_reason text, p_apply boolean)
returns table (organisation_id uuid, organisation text, kind text, before_state text,
  after_state text, on_before boolean, on_after boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
  r record;
begin
  perform public.module_owner_check(p_reason);
  perform public.module_org_change_check(p_module, p_state);
  if (p_orgs is null) = (p_kind is null) then
    raise exception 'give a list of organisations or one kind' using errcode = '22023';
  end if;
  if p_orgs is not null and cardinality(p_orgs) > 500 then
    raise exception 'at most 500 organisations at once' using errcode = '22023';
  end if;
  for r in
    select o.id, o.name, o.kind::text as kind,
           coalesce((select case when s.is_on then 'on' else 'off' end
                       from public.module_org_settings s
                      where s.organisation_id = o.id and s.module = p_module), 'default') as st
      from public.organisations o
     where (p_orgs is not null and o.id = any (p_orgs))
        or (p_kind is not null and o.kind::text = p_kind)
     order by o.name
  loop
    organisation_id := r.id;
    organisation := r.name;
    kind := r.kind;
    before_state := r.st;
    after_state := p_state;
    on_before := public.module_on(p_module, r.id);
    if p_apply then
      perform public.module_apply_org_setting(r.id, p_module, p_state, p_reason);
      on_after := public.module_on(p_module, r.id);
    else
      -- Preview: make the change, read the check, then undo it (nothing is kept or logged).
      begin
        perform public.module_apply_org_setting(r.id, p_module, p_state, p_reason);
        on_after := public.module_on(p_module, r.id);
        raise exception using errcode = 'P0R01';
      exception when sqlstate 'P0R01' then
        null;
      end;
    end if;
    return next;
  end loop;
end
$$;

/** Every module with its platform switch, legal switch and defaults (MOD-6, MOD-8). */
create function public.modules_for_back_office()
returns table (id text, grp text, kind text, legal_key text, legal_on boolean,
  depends_on text[], competition_switch text, organiser_defaults boolean, licence text,
  platform_on boolean, platform_reason text, platform_updated_at timestamptz,
  defaults jsonb, organisations_on int, organisations_off int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees the modules' using errcode = '42501';
  end if;
  return query
    select m.id, m.grp, m.kind, m.legal_key,
           case when m.legal_key is null then null else public.legal_switch_on(m.legal_key) end,
           m.depends_on, m.competition_switch, m.organiser_defaults, m.licence,
           public.module_platform_on(m.id),
           coalesce(cs.reason, ms.reason), coalesce(cs.updated_at, ms.updated_at),
           (select jsonb_object_agg(k, public.module_kind_default(m.id, k))
              from unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none'])
                   as k),
           (select count(*)::int from public.module_org_settings s
             where s.module = m.id and s.is_on),
           (select count(*)::int from public.module_org_settings s
             where s.module = m.id and not s.is_on)
      from public.modules m
      left join public.competition_switches cs on cs.key = m.competition_switch
      left join public.module_switches ms on ms.module = m.id
     order by array_position(array['learning', 'teaching', 'ai', 'together', 'competitions',
       'families', 'parts', 'foundations', 'reports'], m.grp), m.id;
end
$$;

/** One organisation's modules: its setting, the default for its kind, and why each is off. */
create function public.modules_for_organisation(p_org uuid)
returns table (id text, grp text, kind text, setting text, reason text, set_at timestamptz,
  kind_default boolean, stopped_by text)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees the modules' using errcode = '42501';
  end if;
  select o.kind::text into v_kind from public.organisations o where o.id = p_org;
  if v_kind is null then raise exception 'no such organisation' using errcode = '22023'; end if;
  return query
    select m.id, m.grp, m.kind,
           case when s.is_on is null then 'default' when s.is_on then 'on' else 'off' end,
           s.reason, s.set_at, public.module_kind_default(m.id, v_kind),
           public.module_stopped_by(m.id, p_org)
      from public.modules m
      left join public.module_org_settings s on s.organisation_id = p_org and s.module = m.id
     order by array_position(array['learning', 'teaching', 'ai', 'together', 'competitions',
       'families', 'parts', 'foundations', 'reports'], m.grp), m.id;
end
$$;

/** Find organisations by name, for the Modules screens (owners). */
create function public.module_find_organisations(p_query text)
returns table (id uuid, name text, kind text, settings int)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees the modules' using errcode = '42501';
  end if;
  return query
    select o.id, o.name, o.kind::text,
           (select count(*)::int from public.module_org_settings s where s.organisation_id = o.id)
      from public.organisations o
     where coalesce(btrim(p_query), '') = ''
        or o.name ilike '%' || replace(replace(btrim(p_query), '%', ''), '_', '') || '%'
     order by o.name
     limit 50;
end
$$;

revoke all on function public.module_owner_check(text),
  public.module_apply_org_setting(uuid, text, text, text),
  public.module_org_change_check(text, text) from public, anon, authenticated;
revoke all on function public.set_module_switch(text, boolean, text),
  public.set_module_kind_default(text, text, boolean, text),
  public.set_module_org_setting(uuid, text, text, text),
  public.bulk_set_module_org_setting(text, text, uuid[], text, text, boolean),
  public.modules_for_back_office(), public.modules_for_organisation(uuid),
  public.module_find_organisations(text) from public, anon;
grant execute on function public.set_module_switch(text, boolean, text),
  public.set_module_kind_default(text, text, boolean, text),
  public.set_module_org_setting(uuid, text, text, text),
  public.bulk_set_module_org_setting(text, text, uuid[], text, text, boolean),
  public.modules_for_back_office(), public.modules_for_organisation(uuid),
  public.module_find_organisations(text) to authenticated;
