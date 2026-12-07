-- Event builder EV-f part 1c (docs/specs/event-builder.md EV-25, EV-26): how a competition's
-- certificates are printed, for the certificate service only. The template's certificates block
-- (version 2) says our design, the branding pack's design, or off (the outside body issues its
-- own), and which kinds print (taking part, places, awards). Templates without it keep today's
-- certificates: our design, every kind. With the pack's design, the event's branding pack comes too.

create function public.competition_certificate_design(p_award uuid) returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_comp uuid;
  v_rules jsonb;
  v_design text;
begin
  select competition_id into v_comp from public.competition_awards where id = p_award;
  if v_comp is null then
    return null;
  end if;
  v_rules := public.competition_scoring_of(v_comp);
  v_design := coalesce(v_rules -> 'certificates' ->> 'design', 'ours');
  -- The pack's design needs the pack on certificates; otherwise our design.
  if v_design = 'branding'
     and not coalesce(v_rules -> 'branding' -> 'on' ? 'certificates', false) then
    v_design := 'ours';
  end if;
  return jsonb_build_object(
    'design', v_design,
    'taking_part', coalesce((v_rules -> 'certificates' ->> 'taking_part')::boolean, true),
    'places', coalesce((v_rules -> 'certificates' ->> 'places')::boolean, true),
    'awards', coalesce((v_rules -> 'certificates' ->> 'awards')::boolean, true),
    'branding', case when v_design = 'branding' then (
      select jsonb_build_object(
        'organiser', o.name,
        'organiser_logo', b.organiser_logo,
        'outside_name', b.outside_name,
        'outside_logo', b.outside_logo,
        'colour', b.colour,
        'runs_on', coalesce((v_rules -> 'branding' ->> 'runs_on')::boolean, true))
        from public.competitions c
        left join public.organisations o on o.id = c.organisation_id
        left join public.competition_branding b on b.competition_id = c.id
       where c.id = v_comp)
    end
  );
end
$$;

revoke all on function public.competition_certificate_design(uuid)
  from public, anon, authenticated;
grant execute on function public.competition_certificate_design(uuid) to service_role;
