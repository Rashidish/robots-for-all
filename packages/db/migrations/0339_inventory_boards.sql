-- Inventory IN-b1 (docs/specs/inventory.md IN-2, IN-14): boards on the inventory page.
--
-- Each board the organisation has, by its code (EL-41), with its model, first and last seen, the
-- class or group it was last used in (never a learner) and its status: in use, spare, or from an
-- open report (EL-43) lost, stolen or broken. The admin marks a board spare or in use; the change
-- goes into the organisation's inventory log. Teachers and coaches see the boards last used in
-- their own classes. Nothing shows while the board register (`board_register`) is closed or the
-- inventory module is off.

alter table public.boards
  -- The class a learner last used it in, inside its organisation (never the learner).
  add column last_class uuid references public.classes (id) on delete set null,
  -- Set by the organisation's admin: kept aside, not handed out.
  add column spare boolean not null default false;

alter table public.inventory_log drop constraint inventory_log_action_check;
alter table public.inventory_log add constraint inventory_log_action_check check (action in (
  'add', 'change', 'count', 'remove', 'clear_flag', 'stocktake_start', 'stocktake_finish', 'care',
  'board_status'));

/**
 * The board register's context now keeps the class a learner used the board in (IN-2), within the
 * same organisation row; the rest is as in 0218.
 */
create or replace function public.board_seen(p_model text, p_id text) returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_learner uuid := public.current_learner();
  v_adult uuid := public.current_adult();
  v_self uuid;
  v_org uuid; v_class uuid; v_kind text; v_province text; v_grade text; v_age text;
  v_individual boolean := false;
  v_hash text;
begin
  if not public.legal_switch_on('board_register') then return false; end if;
  if p_model is null or p_model not in ('microbit', 'pico', 'esp32') then return false; end if;
  if p_id is null or p_id !~ '^[0-9A-Za-z:-]{4,64}$' then return false; end if;

  if v_learner is not null then
    select o.id, c.id, o.kind::text, o.province, c.grade_band, l.age_band
      into v_org, v_class, v_kind, v_province, v_grade, v_age
      from public.class_learners cl
      join public.classes c on c.id = cl.class_id
      join public.organisations o on o.id = c.organisation_id
      join public.learners l on l.id = cl.learner_id
     where cl.learner_id = v_learner
     order by cl.joined_at desc
     limit 1;
    if v_org is null then
      -- An adult's own learner profile (in no group) counts as individual, 18+.
      select self_user_id into v_self from public.learners where id = v_learner;
      if v_self is null then return false; end if;
      v_individual := true;
      select a.province, a.age_band into v_province, v_age
        from public.adults a where a.user_id = v_self;
    end if;
  elsif v_adult is not null then
    if (select count(*) from public.organisation_staff where user_id = v_adult) = 1 then
      select o.id, o.kind::text, o.province into v_org, v_kind, v_province
        from public.organisation_staff s
        join public.organisations o on o.id = s.organisation_id
       where s.user_id = v_adult;
    else
      v_individual := true;
      select a.province, a.age_band into v_province, v_age
        from public.adults a where a.user_id = v_adult;
    end if;
  else
    return false;
  end if;

  select encode(sha256(convert_to(k.secret || ':' || p_model || ':' || upper(p_id), 'UTF8')), 'hex')
    into v_hash from public.board_register_key k;

  insert into public.boards (board_hash, model, organisation_id, org_kind, province, grade_band,
    age_band, individual, last_class)
  values (v_hash, p_model, v_org, v_kind, v_province, v_grade, v_age, v_individual, v_class)
  on conflict (board_hash, coalesce(organisation_id, '00000000-0000-0000-0000-000000000000'::uuid))
  do update set last_seen = current_date,
                province = excluded.province,
                grade_band = coalesce(excluded.grade_band, public.boards.grade_band),
                age_band = coalesce(excluded.age_band, public.boards.age_band),
                last_class = coalesce(excluded.last_class, public.boards.last_class);
  return true;
end
$$;

/** The organisation's boards for the inventory page (IN-2). */
create function public.inventory_boards(p_org uuid)
returns table (id uuid, code text, model text, first_seen date, last_seen date, class_name text,
  status text, may_change boolean)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_admin boolean;
begin
  perform public.inventory_guard(p_org);
  if not public.legal_switch_on('board_register') then return; end if;
  v_admin := public.is_org_staff(p_org, true);
  return query
    select b.id, public.board_code(b.board_hash), b.model, b.first_seen, b.last_seen, c.name,
           coalesce(r.reason, case when b.spare then 'spare' else 'in_use' end),
           v_admin
      from public.boards b
      left join public.classes c on c.id = b.last_class and c.organisation_id = p_org
      left join public.board_reports r
        on r.board_hash = b.board_hash and r.organisation_id = p_org
       and r.ended_on is null and r.expires_on >= current_date
     where b.organisation_id = p_org
       and (v_admin or (b.last_class is not null and public.is_class_staff(b.last_class)))
     order by b.model, b.last_seen desc, b.board_hash;
end
$$;

/** The admin marks a board spare or back in use (IN-2); logged (IN-14). */
create function public.inventory_board_spare(p_org uuid, p_board uuid, p_spare boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := public.inventory_guard(p_org);
  v_old boolean;
begin
  perform public.board_register_check();
  if not public.is_org_staff(p_org, true) then
    raise exception 'only the organisation''s admin changes a board' using errcode = '42501';
  end if;
  select spare into v_old from public.boards where id = p_board and organisation_id = p_org;
  if v_old is null then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  update public.boards set spare = coalesce(p_spare, false) where id = p_board;
  insert into public.inventory_log (organisation_id, item_id, action, who, before, after)
  values (p_org, p_board, 'board_status', v_me, jsonb_build_object('spare', v_old),
          jsonb_build_object('spare', coalesce(p_spare, false)));
end
$$;

revoke all on function public.inventory_boards(uuid),
  public.inventory_board_spare(uuid, uuid, boolean)
  from public, anon;
grant execute on function public.inventory_boards(uuid),
  public.inventory_board_spare(uuid, uuid, boolean) to authenticated;
