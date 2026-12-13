-- Modules MOD-g1 (spec docs/specs/modules.md §5.7, MOD-28, MOD-32): the back office's screen for
-- sub-switches and limits previews each change before it is saved. This tells it how many
-- organisations a level reaches, the value set at that level now, the value of the levels above,
-- and the value in use there now. Owners only; nothing here changes anything.

/** How many organisations a level reaches: all, those of one kind, or one. */
create function public.module_level_reach(p_level text, p_kind text, p_org uuid) returns int
language sql stable security definer
set search_path = ''
as $$
  select case p_level
    when 'platform' then (select count(*) from public.organisations)
    when 'kind' then (select count(*) from public.organisations o where o.kind::text = p_kind)
    when 'organisation' then (select count(*) from public.organisations o where o.id = p_org)
    else 0
  end::int
$$;

/** Before a limit's value is changed at a level (MOD-28): its reach and its values now. */
create function public.module_limit_preview(p_limit text, p_level text, p_kind text, p_org uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  l public.module_limits;
  v_set bigint;
  v_above bigint;
  v_now bigint;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  select * into l from public.module_limits where id = p_limit;
  if l.id is null then raise exception 'no such limit' using errcode = '22023'; end if;
  if p_level not in ('platform', 'kind', 'organisation') then
    raise exception 'no such level' using errcode = '22023';
  end if;
  select value into v_set from public.module_limit_values v
   where v.limit_id = p_limit and v.level = p_level
     and v.org_kind is not distinct from case when p_level = 'kind' then p_kind end
     and v.organisation_id is not distinct from case when p_level = 'organisation' then p_org end;
  if p_level = 'platform' then
    v_now := public.module_limit_at(p_limit, null, null, null, 'platform');
  elsif p_level = 'kind' then
    v_above := public.module_limit_at(p_limit, null, null, null, 'platform');
    v_now := case when v_set is not null and public.module_limit_tighter(l.direction, v_set, v_above)
                  then v_set else v_above end;
  else
    v_above := public.module_limit_at(p_limit, p_org, null, null, 'kind');
    v_now := public.module_limit_at(p_limit, p_org, null, null, 'organisation');
  end if;
  return jsonb_build_object('organisations', public.module_level_reach(p_level, p_kind, p_org),
    'set_now', v_set, 'above', v_above, 'now', v_now);
end
$$;

/** Before a sub-switch is changed at a level (MOD-28): its reach and what is set there now. */
create function public.module_sub_preview(p_sub text, p_level text, p_kind text, p_org uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare v_set boolean;
begin
  if not public.has_role('owner') then
    raise exception 'only an owner sees this' using errcode = '42501';
  end if;
  if not exists (select 1 from public.module_subs where id = p_sub) then
    raise exception 'no such sub-switch' using errcode = '22023';
  end if;
  select is_on into v_set from public.module_sub_values v
   where v.sub = p_sub and v.level = p_level
     and v.org_kind is not distinct from case when p_level = 'kind' then p_kind end
     and v.organisation_id is not distinct from case when p_level = 'organisation' then p_org end;
  return jsonb_build_object('organisations', public.module_level_reach(p_level, p_kind, p_org),
    'set_now', v_set);
end
$$;

revoke all on function public.module_level_reach(text, text, uuid) from public, anon, authenticated;
revoke all on function public.module_limit_preview(text, text, text, uuid),
  public.module_sub_preview(text, text, text, uuid) from public, anon;
grant execute on function public.module_limit_preview(text, text, text, uuid),
  public.module_sub_preview(text, text, text, uuid) to authenticated;
