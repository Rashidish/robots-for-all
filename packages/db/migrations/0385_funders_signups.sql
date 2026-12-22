-- Partners and funders register FR-b3a (docs/specs/funders-register.md FR-16): a foundation or
-- outside organiser that ticked to join the partners register (the public half, migration
-- 0384) becomes an organisation in the register, linked to its workspace, as a card to check. Only
-- organisation details are copied (name, kind, province, what it does with us); the person who
-- signed up is never added as a contact (FR-16a, until the lawyer clears named contacts).
-- Unticking, or the workspace being deleted, deletes the register entry with its notes.
-- Private class (the back office's register, docs/split-classes.json). No AI calls.

alter table public.fr_organisations
  add column workspace_id uuid unique references public.organisations (id) on delete cascade;

/** The province's register code, as the register keeps regions. */
create function public.fr_region_of(p_province text) returns text
language sql immutable
set search_path = ''
as $$
  select case p_province
    when 'Eastern Cape' then 'EC' when 'Free State' then 'FS' when 'Gauteng' then 'GP'
    when 'KwaZulu-Natal' then 'KZN' when 'Limpopo' then 'LP' when 'Mpumalanga' then 'MP'
    when 'Northern Cape' then 'NC' when 'North West' then 'NW' when 'Western Cape' then 'WC'
  end;
$$;
revoke all on function public.fr_region_of(text) from public, anon, authenticated;

/** A tick becomes a card to check; an untick deletes the entry. */
create function public.fr_signup_sync() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_org public.organisations;
  v_region text;
  v_id uuid;
begin
  if tg_op = 'DELETE' then
    delete from public.fr_organisations o where o.workspace_id = old.organisation_id;
    perform public.write_audit('funders.signup_removed', 'organisation:' || old.organisation_id,
      null, null, null);
    return null;
  end if;
  select * into v_org from public.organisations where id = new.organisation_id;
  if v_org.id is null or exists (select 1 from public.fr_organisations o
      where o.workspace_id = v_org.id) then
    return null;
  end if;
  v_region := public.fr_region_of(v_org.province);
  insert into public.fr_organisations (name, kind, regions, workspace_id)
    values (left(v_org.name, 160),
      case when v_org.kind = 'foundation' then 'nonprofit' end,
      case when v_region is null then '{}'::text[] else array[v_region] end,
      v_org.id)
    returning id into v_id;
  insert into public.fr_activities (organisation_id, kind, happened_on, note)
    values (v_id, 'note', current_date,
      case when v_org.kind = 'foundation'
        then 'Signed up on the platform as a foundation, with its own workspace, and asked to be in the partners register.'
        else 'Signed up on the platform as an outside event organiser and asked to be in the partners register.'
      end);
  perform public.write_audit('funders.signup_added', 'fr_organisation:' || v_id, null,
    jsonb_build_object('workspace', v_org.id, 'wording', new.wording), null);
  return null;
end
$$;
revoke all on function public.fr_signup_sync() from public, anon, authenticated;
create trigger partner_register_consents_sync
  after insert or delete on public.partner_register_consents
  for each row execute function public.fr_signup_sync();
