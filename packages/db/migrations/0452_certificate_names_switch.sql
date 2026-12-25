-- Modules MOD-g4ad (docs/specs/modules.md §5.8): names on certificates (M5 FR-20 to FR-23) are a
-- sub-switch of the certificates module in the module register's mirror (migration 0187), with
-- its site switch cert_names, on (packages/modules/src/limits.ts SUB_SWITCHES; a test keeps the
-- two the same).
--   * Read for the platform, a kind and the learner's school or club (learner_school, migration
--     0049): a school may print its certificates without names.
--   * Off, certificates_for gives no encrypted name, so badge certificates, badge cards and the
--     named badge wall poster print with the blank name line they already have without the name
--     consent (never a guess). Nothing is deleted: the stored name, the consent and every code
--     stay, and once it is on again the next print carries the name.
--   * Only these prints: the teacher's Show names, the formal record sheet and the SA-SAMS sheet
--     (assessment §4.6), course certificates (the teacher's own name) and named event results
--     (event names spec, its own legal switch) are not part of it.

insert into public.module_subs (id, module, feature) values
  ('certificates.names', 'certificates', 'cert_names');

/** Whether a learner's certificate prints carry their name (MOD-g4ad). */
create function public.certificate_names_on(p_learner uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select public.module_sub_on('certificates.names',
    (select s.organisation_id from public.learner_school(p_learner) s))
$$;

revoke all on function public.certificate_names_on(uuid) from public, anon, authenticated;

/** Who may print which certificate (migration 0182), now with no name while names are off. */
create or replace function public.certificates_for(p_by uuid, p_award uuid default null,
  p_class uuid default null, p_badge text default null)
returns table (award_id uuid, learner_id uuid, badge_id text, awarded_at timestamptz,
  code text, certificate_name bytea, key_version int, language text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if (p_award is null) = (p_class is null) then
    raise exception 'ask for one award or one class' using errcode = '22023';
  end if;
  if p_class is not null and not exists (
       select 1 from public.class_staff where class_id = p_class and user_id = p_by) then
    raise exception 'only the class''s teachers and coaches can print its certificates' using errcode = '42501';
  end if;
  return query
    select a.id, l.id, a.badge_id, a.awarded_at,
           (select c.code from public.certificate_codes c
             where c.badge_award_id = a.id and c.revoked_at is null
             order by c.issued_on desc limit 1),
           case when public.has_consent(l.id, 'name') and public.certificate_names_on(l.id)
                then l.certificate_name end,
           case when public.has_consent(l.id, 'name') and public.certificate_names_on(l.id)
                then l.certificate_name_key_version end,
           l.language
      from public.badge_awards a
      join public.learners l on l.id = a.learner_id
     where a.revoked_at is null
       and public.has_consent(l.id, 'record')
       and (
         (p_award is not null and a.id = p_award and (
            exists (select 1 from public.learner_guardians g where g.learner_id = l.id and g.user_id = p_by)
            or exists (select 1 from public.class_learners cl
                         join public.class_staff s on s.class_id = cl.class_id
                        where cl.learner_id = l.id and s.user_id = p_by
                          and public.has_consent(l.id, 'class', cl.class_id))))
         or (p_class is not null
             and exists (select 1 from public.class_learners cl
                          where cl.class_id = p_class and cl.learner_id = l.id)
             and public.has_consent(l.id, 'class', p_class)
             and (p_badge is null or a.badge_id = p_badge))
       )
       -- Modules MOD-15: a certificate already issued (it has a code) can always be printed again;
       -- a new one only while certificates are on for the learner.
       and (exists (select 1 from public.certificate_codes c
                     where c.badge_award_id = a.id and c.revoked_at is null)
            or public.module_on_for_learner('certificates', l.id))
     order by lower(l.nickname), a.awarded_at;
end
$$;
