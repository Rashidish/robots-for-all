-- Partners and funders register FR-SEED (docs/specs/funders-register.md §12b; owner 2026-12-27):
-- the seven leads the planning chat checked on 2026-12-27 arrive as cards in *Funders to check*,
-- so nothing collected so far is lost. Each is a card to check (nothing sent; an invitation is
-- drafted only once a person keeps the card, FR-31a), with its public evidence as sources, the
-- planning chat's fit words and priority hint as a note, role-based public addresses only, and an
-- audit row *funders.planning_import*. A lead whose name or website is already in the register is
-- skipped, so running the import again adds nothing.
-- Private class (the back office's register, docs/split-classes.json). No AI calls.

/** The import, service only; returns how many cards it added. */
create function public.fr_seed_import_2026_12_27() returns integer
language plpgsql security definer
set search_path = ''
as $$
declare
  lead jsonb;
  src jsonb;
  con jsonb;
  v_id uuid;
  v_added integer := 0;
begin
  for lead in select * from jsonb_array_elements($leads$[
    {"name": "Cape Town Science Centre", "website": "https://www.ctsc.org.za",
     "kind": "nonprofit", "fit": ["robotics_kits"], "regions": ["WC"],
     "note": "Planning import 2026-12-27. Partner (channel): STEM Clubs Network and REACH robotics hubs. Fit words: clubs, robotics, coding, Western Cape. Priority hint: high.",
     "sources": [
       {"fact": "STEM Clubs Network", "url": "https://www.ctsc.org.za/stem-clubs/"},
       {"fact": "REACH robotics hubs", "url": "https://www.ctsc.org.za/reach-hubs/"}],
     "contacts": [
       {"role": "STEM Clubs Network", "email": "stemclubs@ctsc.org.za"},
       {"role": "REACH robotics hubs", "email": "reach@ctsc.org.za"}]},
    {"name": "Advancing Knowledge NPC", "website": null,
     "kind": "nonprofit", "fit": ["teacher_training"], "regions": ["WC"],
     "note": "Planning import 2026-12-27. Partner (delivery): Science TLC labs, SACE short courses. Fit words: labs, teacher training, Western Cape. Priority hint: high. Evidence: Mail & Guardian partner content 2022 to 2025 on Advancing Knowledge NPC, and a WCED statement of 2023-09-19 on gov.za (exact pages to be found when checking).",
     "sources": [
       {"fact": "Mail & Guardian partner content 2022 to 2025 (find the pages)", "url": "https://mg.co.za"},
       {"fact": "WCED statement, 2023-09-19 (find the page)", "url": "https://www.gov.za"}],
     "contacts": []},
    {"name": "Garden Cities Archway Foundation", "website": null,
     "kind": "corporate_csi", "fit": [], "regions": ["WC"],
     "note": "Planning import 2026-12-27. Funder (CSI). Fit words: labs, education, Western Cape. Priority hint: high. Evidence: Mail & Guardian partner content (R25m to R30m a year to education, as stated by Garden Cities).",
     "sources": [
       {"fact": "Mail & Guardian partner content: R25m to R30m a year to education, as stated by Garden Cities (find the page)", "url": "https://mg.co.za"}],
     "contacts": []},
    {"name": "Datatec Educational and Technology Foundation", "website": "https://www.datatec.co.za",
     "kind": "corporate_csi", "fit": ["teacher_training"], "regions": [],
     "note": "Planning import 2026-12-27. Funder (CSI). Fit words: STEM education, teachers, bursaries. Priority hint: high.",
     "sources": [
       {"fact": "Datatec Foundation CSI page", "url": "https://www.datatec.co.za/csi-datatec-foundation.php"}],
     "contacts": []},
    {"name": "CASME (Centre for the Advancement of Science and Mathematics Education)", "website": "https://www.casme.org.za",
     "kind": "nonprofit", "fit": ["teacher_training"], "regions": ["KZN"],
     "note": "Planning import 2026-12-27. Partner (teacher development). Fit words: teacher training, KwaZulu-Natal. Priority hint: medium-high (PBO and 18A not confirmed). Evidence also: its NASCEE member page.",
     "sources": [
       {"fact": "CASME website", "url": "https://www.casme.org.za"}],
     "contacts": []},
    {"name": "CEF Group (Central Energy Fund SOC)", "website": "https://cefgroup.co.za",
     "kind": "government", "fit": [], "regions": [],
     "note": "Planning import 2026-12-27. Funder (state-owned CSI). Fit words: basic education. Priority hint: medium (prefers registered NPOs or government).",
     "sources": [
       {"fact": "CEF Group CSI page", "url": "https://cefgroup.co.za/csi"}],
     "contacts": []},
    {"name": "27four Investment Managers", "website": null,
     "kind": null, "fit": [], "regions": [],
     "note": "Planning import 2026-12-27. Watch: the Agrarius sukuk programme. Fit words: agriculture, community. Priority hint: medium-low (an investment product, no CSI found). Evidence: the owner's note of 2026-12-26 (a YouTube advert).",
     "sources": [],
     "contacts": []}
  ]$leads$::jsonb)
  loop
    if exists (select 1 from public.fr_organisations o
        where o.name_key = public.fr_name_key(lead ->> 'name')
           or (lead ->> 'website' is not null
               and o.domain = public.fr_domain(lead ->> 'website'))) then
      continue;
    end if;
    insert into public.fr_organisations (name, website, kind, fit_tags, regions)
      values (lead ->> 'name', lead ->> 'website', lead ->> 'kind',
        array(select jsonb_array_elements_text(lead -> 'fit')),
        array(select jsonb_array_elements_text(lead -> 'regions')))
      returning id into v_id;
    for src in select * from jsonb_array_elements(lead -> 'sources') loop
      insert into public.fr_sources (organisation_id, fact, url)
        values (v_id, src ->> 'fact', src ->> 'url');
    end loop;
    for con in select * from jsonb_array_elements(lead -> 'contacts') loop
      insert into public.fr_contacts (organisation_id, role, email)
        values (v_id, con ->> 'role', con ->> 'email');
    end loop;
    insert into public.fr_activities (organisation_id, kind, happened_on, note)
      values (v_id, 'note', date '2026-12-27', lead ->> 'note');
    perform public.write_audit('funders.planning_import', 'fr_organisation:' || v_id, null,
      jsonb_build_object('name', lead ->> 'name', 'by', 'planning import'), null);
    v_added := v_added + 1;
  end loop;
  return v_added;
end
$$;
revoke all on function public.fr_seed_import_2026_12_27() from public, anon, authenticated;

select public.fr_seed_import_2026_12_27();
