-- AI Lab AI-3 (docs/specs/ai-lab.md): its modules, mirroring the register in
-- packages/modules/src/modules.ts.
--   * ai_lab: Core learning, the whole tab. Its platform switch on the site is the site feature
--     switch ai_lab (off until the trainers are in), and module_switches here for the server.
--     Never sold or withheld from one organisation (Core).
--   * ai_lab_sound and ai_lab_camera: Add-ons that need ai_lab, each behind its own legal
--     switch (off until the lawyer's sign-off is recorded, lawyer review §3.8). Their trainers
--     come with AI-g and AI-h; nothing about them exists yet.
--   * junior now has the site feature switch junior as its platform switch on the site (on).
-- Nothing here stores anything about a person: samples and models stay on the device (AI-6).

insert into public.legal_switches (key, about, review_ref) values
  ('ai_lab_sound',
   'AI Lab: the sound trainer, which listens through the microphone on the device to learn sounds; nothing is recorded or uploaded (AI Lab AI-12).',
   'AI Lab sound and camera trainers (lawyer review §3.8)'),
  ('ai_lab_camera',
   'AI Lab: the camera trainer, which learns from camera pictures on the device; nothing is kept or uploaded, and no faces (AI Lab AI-13).',
   'AI Lab sound and camera trainers (lawyer review §3.8)');

insert into public.modules (id, grp, kind, legal_key, depends_on, feature, competition_switch,
  organiser_defaults, licence) values
  ('ai_lab', 'learning', 'core', null, '{}', 'ai_lab', null, false, null),
  ('ai_lab_sound', 'learning', 'addon', 'ai_lab_sound', '{ai_lab}', null, null, false, null),
  ('ai_lab_camera', 'learning', 'addon', 'ai_lab_camera', '{ai_lab}', null, null, false, null);
insert into public.module_kind_defaults (module, kind, is_on)
select m, k, true
  from unnest(array['ai_lab', 'ai_lab_sound', 'ai_lab_camera']) as m
 cross join unnest(array['school', 'club', 'family', 'foundation', 'organiser', 'none']) as k;
insert into public.module_switches (module) values ('ai_lab'), ('ai_lab_sound'), ('ai_lab_camera');

update public.modules set feature = 'junior' where id = 'junior';
