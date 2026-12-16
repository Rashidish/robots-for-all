-- The connected board's label (electronics lab EL-j2c2, EL-40): when an organisation's admin
-- connects a board, the site shows the same six-character label as the Boards list on the account
-- page (migration 0220), so they can tell which board is which. Only for a board that is already in
-- one of their organisations, only while the board register is open; anyone else gets null. The
-- raw ID is hashed here and never kept by this function.

/** The label of the board with this ID, for an admin of an organisation that has it, or null. */
create function public.board_label(p_model text, p_id text) returns text
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_hash text;
begin
  if not public.legal_switch_on('board_register') then return null; end if;
  if p_model is null or p_model not in ('microbit', 'pico', 'esp32') then return null; end if;
  if p_id is null or p_id !~ '^[0-9A-Za-z:-]{4,64}$' then return null; end if;
  if public.current_adult() is null then return null; end if;

  select encode(sha256(convert_to(k.secret || ':' || p_model || ':' || upper(p_id), 'UTF8')), 'hex')
    into v_hash from public.board_register_key k;

  return (
    select upper(left(b.board_hash, 6))
      from public.boards b
     where b.board_hash = v_hash
       and b.organisation_id is not null
       and public.is_org_staff(b.organisation_id, true)
     limit 1
  );
end
$$;

revoke all on function public.board_label(text, text) from public;
grant execute on function public.board_label(text, text) to authenticated;
