-- Parent engagement PE-f part 2 (docs/specs/parent-engagement.md PE-19): a printable certificate
-- for each parent badge, through the certificate service. The parent types their name when the
-- certificate is made; it is drawn into the PDF and forgotten, never stored. The code on it is
-- checked on /verify/ like any other (the badge, the date and Robots For All; never a name).

create unique index certificate_codes_parent_badge on public.certificate_codes
  (holder_id, badge_id)
  where badge_id is not null and holder_id is not null and badge_award_id is null;

/** The certificate code for a parent's badge, made the first time; only for a badge they hold. */
create function public.parent_badge_certificate_code(p_user uuid, p_badge text)
returns table (code text, issued_on date, awarded_at date)
language plpgsql security definer
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_awarded date;
  v_code text;
begin
  select (a.awarded_at at time zone 'Africa/Johannesburg')::date into v_awarded
    from public.parent_badge_awards a where a.user_id = p_user and a.badge_id = p_badge;
  if v_awarded is null then
    raise exception 'you have not earned this badge' using errcode = '42501';
  end if;
  return query select c.code, c.issued_on, v_awarded from public.certificate_codes c
    where c.holder_id = p_user and c.badge_id = p_badge and c.badge_award_id is null
      and c.revoked_at is null;
  if found then return; end if;
  loop
    v_code := 'RFA-';
    for i in 1..6 loop
      if i = 5 then v_code := v_code || '-'; end if;
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.certificate_codes c where c.code = v_code);
  end loop;
  insert into public.certificate_codes (code, badge_id, holder_id, issued_by_label)
    values (v_code, p_badge, p_user, 'Robots For All');
  return query select v_code, current_date, v_awarded;
end
$$;

revoke all on function public.parent_badge_certificate_code(uuid, text)
  from public, anon, authenticated;
grant execute on function public.parent_badge_certificate_code(uuid, text) to service_role;
