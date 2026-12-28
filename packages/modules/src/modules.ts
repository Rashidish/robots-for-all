// Modules (docs/specs/modules.md): every feature of the platform is a module. This file is the
// one register of them (MOD-1) and the one check (MOD-2), shared by the site, its offline code,
// the services and the back office. The database holds the same register (migration 0178), and a
// test keeps the two the same, so the server checks what this file says (MOD-3).
//
// Nothing here is secret (CLAUDE.md §9.12): grants live in our database and our servers enforce
// them; this code only says how the levels combine.

import { FEATURES, type Feature } from '../../settings/src/site';

/** Kinds of organisation a module has a default for (§2 level 3); `none` is people with none. */
export const ORG_KINDS = ['school', 'club', 'family', 'foundation', 'organiser', 'none'] as const;
export type OrgKind = (typeof ORG_KINDS)[number];

export const GROUPS = [
  'learning',
  'teaching',
  'ai',
  'together',
  'competitions',
  'families',
  'parts',
  'foundations',
  'reports'
] as const;
export type Group = (typeof GROUPS)[number];

/** Core learning is never sold or withheld from one organisation (§3); add-ons can be granted. */
export type ModuleKind = 'core' | 'addon';

/** The CPT-8 switches that are competition modules' platform switches (migration 0176). */
export const COMPETITION_SWITCHES = [
  'competitions',
  'community_competitions',
  'official_competitions',
  'simulator_challenges',
  'real_robot_events',
  'match_play',
  'hosted_events',
  // SUB-4d1: remote build challenges (migration 0255).
  'remote_builds'
] as const;
export type CompetitionSwitch = (typeof COMPETITION_SWITCHES)[number];

/** The foundation licence switches (foundations FO-20, FO-38, FO-39; migrations 0169, 0177). */
export const LICENCE_SWITCHES = [
  'private_lessons',
  'ai_drafting',
  'competitions',
  'events'
] as const;
export type LicenceSwitch = (typeof LICENCE_SWITCHES)[number];

export interface ModuleDef {
  id: string;
  group: Group;
  kind: ModuleKind;
  /** Its legal switch (migration 0091), off until the lawyer signs off (level 1). */
  legal?: string;
  /** Modules it needs: it is off whenever one of them is off (MOD-1). */
  dependsOn?: string[];
  /** The site feature switch that is its platform switch on the site's pages (MOD-4). */
  feature?: Feature;
  /** Site feature switches inside it: its sub-switches until MOD-f gives them their own place. */
  subFeatures?: Feature[];
  /** Its CPT-8 switch: the platform level on the server for competition modules (MOD-4). */
  competitionSwitch?: CompetitionSwitch;
  /**
   * Competition modules: the default per kind of organisation is CPT-8's `organiser_<kind>`
   * switch, not the `defaults` below (MOD-4, no change in behaviour).
   */
  organiserDefaults?: true;
  /** What a foundation's licence must allow (level 4). */
  licence?: LicenceSwitch;
  /**
   * Never sold (open designs OD-5): it can't be put in any package, tier or add-on, and the
   * server refuses it to anyone acting inside an organisation on a paid tier or add-on.
   */
  neverSold?: true;
  /** Default per kind of organisation (level 3), used when the organisation has no setting. */
  defaults: Record<OrgKind, boolean>;
}

const ALL: Record<OrgKind, boolean> = {
  school: true,
  club: true,
  family: true,
  foundation: true,
  organiser: true,
  none: true
};

// Every default is on where a feature works for everyone today, so moving to modules changes
// nothing (MOD-4). The back office sets other defaults per kind from MOD-b.
const m = (def: Omit<ModuleDef, 'defaults'> & { defaults?: ModuleDef['defaults'] }): ModuleDef => ({
  ...def,
  defaults: def.defaults ?? ALL
});

/** The register (spec §4). New features add their module here, in their own PR. */
export const MODULES: readonly ModuleDef[] = [
  // Learning
  m({
    id: 'lessons',
    group: 'learning',
    kind: 'core',
    subFeatures: ['print_course', 'counting', 'answer_sheets', 'caps_page', 'use_counts']
  }),
  m({
    id: 'junior',
    group: 'learning',
    kind: 'core',
    feature: 'junior',
    subFeatures: ['junior_stories', 'junior_voices']
  }),
  // AI Lab AI-3 (docs/specs/ai-lab.md): the tab (Core), its sound and camera trainers (Add-ons,
  // each behind its legal switch, lawyer review §3.8).
  m({ id: 'ai_lab', group: 'learning', kind: 'core', feature: 'ai_lab' }),
  m({
    id: 'ai_lab_sound',
    group: 'learning',
    kind: 'addon',
    legal: 'ai_lab_sound',
    dependsOn: ['ai_lab']
  }),
  m({
    id: 'ai_lab_camera',
    group: 'learning',
    kind: 'addon',
    legal: 'ai_lab_camera',
    dependsOn: ['ai_lab']
  }),
  // Nuggets NG-50 (docs/specs/nuggets.md): short challenges in the tools (Core; its site switch
  // nuggets is off until the first Nuggets are reviewed, migration 0512).
  m({ id: 'nuggets', group: 'learning', kind: 'core', feature: 'nuggets' }),
  // NG-h1 (NG-7): the Nugget builder, a class's teachers and coaches making Nuggets for their class
  // (Core, so on for every kind; the class console offers it to schools, clubs and foundations;
  // migration 0544).
  m({
    id: 'nuggets_builder',
    group: 'learning',
    kind: 'core',
    dependsOn: ['nuggets', 'accounts'],
    feature: 'nuggets_builder'
  }),
  // NG-39: the wall of fame's class and club boards (Core, needing nuggets; migration 0556). The
  // national boards with children sit behind the legal switch nuggets_national_wall (NG-f). Its
  // site switch nuggets_wall shows the wall's pages (NG-e2b; off).
  m({
    id: 'nuggets_wall',
    group: 'learning',
    kind: 'core',
    dependsOn: ['nuggets'],
    feature: 'nuggets_wall'
  }),
  // Open designs OD-4, OD-5 (docs/specs/open-designs.md): outside designs under open licences,
  // for free use only. An add-on behind its legal switch, its platform switch off by default
  // (migration 0485), never sold and refused to paying partners whatever the switches say.
  m({
    id: 'open_designs',
    group: 'learning',
    kind: 'addon',
    legal: 'open_designs',
    feature: 'open_designs',
    neverSold: true
  }),
  m({ id: 'libraries', group: 'learning', kind: 'core', subFeatures: ['read_to_me', 'narration'] }),
  // Voice VO-11 (docs/specs/voice.md): the shared Read to me player everywhere; per-library
  // sub-switches come with each library's voice (lessons with VO-d1).
  m({
    id: 'voice',
    group: 'learning',
    kind: 'core',
    feature: 'voice',
    subFeatures: ['voice_lessons', 'voice_home', 'voice_topics', 'voice_courses', 'voice_events']
  }),
  m({
    id: 'editor',
    group: 'learning',
    kind: 'core',
    subFeatures: ['robot_world', 'send_to_microbit']
  }),
  m({
    id: 'python',
    group: 'learning',
    kind: 'core',
    dependsOn: ['editor'],
    subFeatures: ['python_write_build']
  }),
  m({
    id: 'electronics_lab',
    group: 'learning',
    kind: 'core',
    subFeatures: ['lab_saving', 'lab_hand_in']
  }),
  // Guides GD-13 (docs/specs/guides.md): how-to guides inside the tools; off, the tools still work.
  m({
    id: 'guides',
    group: 'learning',
    kind: 'core',
    feature: 'guides',
    subFeatures: ['guides_tour', 'guides_hints', 'guides_counts']
  }),
  m({ id: 'seasons', group: 'learning', kind: 'addon', feature: 'seasons' }),
  // Teaching
  m({
    id: 'accounts',
    group: 'teaching',
    kind: 'core',
    feature: 'accounts',
    subFeatures: [
      'access_tiers',
      'whatsapp_code',
      'teacher_learners',
      'parent_learners',
      'class_names'
    ]
  }),
  m({
    id: 'certificates',
    group: 'teaching',
    kind: 'addon',
    dependsOn: ['accounts'],
    subFeatures: ['badge_wall', 'class_wall', 'posters', 'cert_check', 'cert_names']
  }),
  m({
    id: 'submissions',
    group: 'teaching',
    kind: 'addon',
    dependsOn: ['accounts'],
    subFeatures: ['collect', 'submission_photos', 'submission_video']
  }),
  m({
    id: 'formal_assessment',
    group: 'teaching',
    kind: 'addon',
    feature: 'formal_assessment',
    dependsOn: ['accounts'],
    subFeatures: ['sa_sams', 'school_moderation']
  }),
  m({
    id: 'teacher_courses',
    group: 'teaching',
    kind: 'core',
    subFeatures: ['course_certificates', 'sace_points']
  }),
  // AI
  m({
    id: 'ai_helper',
    group: 'ai',
    kind: 'addon',
    feature: 'ai_helper',
    subFeatures: ['helper_faq', 'helper_home', 'helper_lessons']
  }),
  m({ id: 'ai_helper_children', group: 'ai', kind: 'addon', dependsOn: ['ai_helper', 'accounts'] }),
  m({ id: 'ai_moderator', group: 'ai', kind: 'addon', dependsOn: ['formal_assessment'] }),
  m({
    id: 'ai_drafting',
    group: 'ai',
    kind: 'addon',
    dependsOn: ['foundations'],
    licence: 'ai_drafting'
  }),
  // Working together
  m({
    id: 'build_together',
    group: 'together',
    kind: 'addon',
    dependsOn: ['accounts'],
    subFeatures: ['room_pictures', 'room_swap', 'family_rooms']
  }),
  m({
    id: 'build_together_voice',
    group: 'together',
    kind: 'addon',
    dependsOn: ['build_together']
  }),
  m({
    id: 'community_projects',
    group: 'together',
    kind: 'addon',
    feature: 'projects',
    dependsOn: ['accounts'],
    subFeatures: [
      'project_remix',
      'project_sharing',
      'project_reactions',
      'project_ai_publish',
      'home_featured_makers'
    ]
  }),
  // Behind the live_sessions legal switch (LS-2a, migration 0236) and site feature (LS-3b, 0237).
  m({
    id: 'live_sessions',
    group: 'together',
    kind: 'addon',
    feature: 'live_sessions',
    legal: 'live_sessions',
    dependsOn: ['accounts'],
    subFeatures: ['live_hand']
  }),
  // Competitions and events (CPT-8)
  m({
    id: 'competitions',
    group: 'competitions',
    kind: 'addon',
    feature: 'competitions',
    dependsOn: ['accounts'],
    competitionSwitch: 'competitions',
    subFeatures: ['competition_views', 'big_screen', 'event_branding']
  }),
  ...(
    [
      ['community_competitions', 'competitions'],
      ['official_competitions', undefined],
      ['simulator_challenges', undefined],
      ['real_robot_events', undefined],
      ['match_play', undefined],
      ['hosted_events', 'events'],
      ['remote_builds', undefined]
    ] as const
  ).map(([id, licence]) =>
    m({
      id,
      group: 'competitions',
      kind: 'addon',
      dependsOn: ['competitions'],
      competitionSwitch: id,
      // Official competitions are ours: no kind of organiser switch applies (CPT-8).
      ...(id === 'official_competitions' ? {} : { organiserDefaults: true as const }),
      ...(licence ? { licence } : {})
    })
  ),
  m({
    id: 'guest_teams',
    group: 'competitions',
    kind: 'addon',
    feature: 'guest_teams',
    legal: 'guest_teams',
    dependsOn: ['hosted_events']
  }),
  m({
    id: 'sponsors',
    group: 'competitions',
    kind: 'addon',
    feature: 'sponsors',
    dependsOn: ['official_competitions']
  }),
  m({
    id: 'prizes',
    group: 'competitions',
    kind: 'addon',
    feature: 'prizes',
    dependsOn: ['competitions']
  }),
  // Event services (event builder EV-50, migration 0288): each on or off for the platform, per
  // kind of organiser and per organisation. Paid tickets and door sales also wait for the legal
  // switch event_payments; event_services_pricing starts off for every kind of organisation until
  // the owner sets the prices (EV-47).
  m({ id: 'event_checkin_qr', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  m({ id: 'event_tickets', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-k2a: the programme and stream link blocks (migration 0294).
  m({ id: 'event_programme', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  m({ id: 'event_stream', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-FO: follow this event remotely (EV-71, migration 0356).
  m({ id: 'event_follow', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-ME-a: My event for learners (EV-80, migration 0392).
  m({ id: 'event_my_event', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-k3a: the exhibition block (migration 0296).
  m({ id: 'event_exhibition', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-SF-a: medal bands on the final mark (EV-87, migration 0411).
  m({ id: 'event_medal_bands', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-SF-b1: the project judging rubric (EV-88, migration 0412).
  m({
    id: 'event_project_rubric',
    group: 'competitions',
    kind: 'addon',
    dependsOn: ['competitions']
  }),
  // EV-SF-c1: the document checklist (EV-89, migration 0421).
  m({
    id: 'event_document_checklist',
    group: 'competitions',
    kind: 'addon',
    dependsOn: ['competitions']
  }),
  // EV-SF-d1: levels that feed the next one (EV-90, migration 0436).
  m({ id: 'event_next_round', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-SF-e: the table plan (EV-91, migration 0440).
  m({ id: 'event_table_plan', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-SF-f: the judging-hall rule (EV-92, migration 0441).
  m({ id: 'event_hall_rule', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-VA-a: voice announcements on the big screen (EV-94, migration 0459).
  m({ id: 'event_voice', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-k3b: the volunteer shifts block (migration 0297).
  m({ id: 'event_shifts', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-k3c: the feedback survey block (migration 0298).
  m({ id: 'event_feedback', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-k3d: the post-event impact report block (migration 0299).
  m({ id: 'event_impact', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-k3e: the hackathon block (migration 0300).
  m({ id: 'event_hackathon', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-k3g: the merchandise and donations blocks (migration 0302).
  m({ id: 'event_merch', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  m({ id: 'event_donations', group: 'competitions', kind: 'addon', dependsOn: ['competitions'] }),
  // EV-k3h: the sponsor packages block, behind the sponsors switch (migration 0303).
  m({
    id: 'event_sponsor_packages',
    group: 'competitions',
    kind: 'addon',
    dependsOn: ['sponsors']
  }),
  m({
    id: 'event_door_sales',
    group: 'competitions',
    kind: 'addon',
    dependsOn: ['event_tickets']
  }),
  m({
    id: 'event_booking_fee',
    group: 'competitions',
    kind: 'addon',
    dependsOn: ['event_tickets']
  }),
  m({
    id: 'event_services_pricing',
    group: 'competitions',
    kind: 'addon',
    dependsOn: ['competitions'],
    // Off for every kind of organisation until the owner sets the prices and switches it on.
    defaults: {
      school: false,
      club: false,
      family: false,
      foundation: false,
      organiser: false,
      none: false
    }
  }),
  // Families
  m({
    id: 'parent_engagement',
    group: 'families',
    kind: 'addon',
    dependsOn: ['accounts'],
    subFeatures: ['badge_sharing', 'weekly_question', 'try_at_home', 'parent_badges']
  }),
  ...(['whatsapp', 'sms', 'email'] as const).map((channel) =>
    m({
      id: `parent_${channel}`,
      group: 'families',
      kind: 'addon',
      feature: 'parent_channels',
      dependsOn: ['parent_engagement']
    })
  ),
  m({
    id: 'newsletter',
    group: 'families',
    kind: 'addon',
    feature: 'newsletter',
    legal: 'newsletter_subscriptions',
    subFeatures: ['newsletter_child', 'newsletter_email', 'newsletter_whatsapp']
  }),
  // Parts and kits
  // Modules MOD-g4o and MOD-g4aq (§5.8): the price list, Where to buy and class kits are their
  // modules' site switches.
  m({ id: 'price_list', group: 'parts', kind: 'addon', feature: 'price_list' }),
  m({ id: 'where_to_buy', group: 'parts', kind: 'addon', feature: 'where_to_buy' }),
  m({ id: 'class_kits', group: 'parts', kind: 'addon', feature: 'class_kits' }),
  m({
    id: 'inventory',
    group: 'parts',
    kind: 'addon',
    feature: 'inventory',
    dependsOn: ['accounts'],
    subFeatures: ['inventory_alerts', 'inventory_stored', 'inventory_tools', 'inventory_reorder']
  }),
  m({
    id: 'kit_store',
    group: 'parts',
    kind: 'addon',
    feature: 'store',
    legal: 'kit_store',
    subFeatures: ['project_kits', 'sponsor_kits']
  }),
  // Foundations
  m({
    id: 'foundations',
    group: 'foundations',
    kind: 'addon',
    feature: 'foundations',
    legal: 'foundations',
    dependsOn: ['accounts']
  }),
  // Reports
  m({
    id: 'impact_reports',
    group: 'reports',
    kind: 'addon',
    dependsOn: ['accounts'],
    subFeatures: ['impact_page']
  }),
  m({ id: 'monthly_reports', group: 'reports', kind: 'addon', dependsOn: ['impact_reports'] }),
  m({ id: 'paper_use', group: 'reports', kind: 'addon' })
];

export type ModuleId = string;

const BY_ID = new Map(MODULES.map((d) => [d.id, d]));

/** The module with this id, or undefined. */
export const moduleDef = (id: string): ModuleDef | undefined => BY_ID.get(id);

export interface RegisterProblem {
  module: string;
  message: string;
}

/** Every problem with a register: the build and the tests fail on any. */
export function checkRegister(list: readonly ModuleDef[]): RegisterProblem[] {
  const out: RegisterProblem[] = [];
  const err = (module: string, message: string) => out.push({ module, message });
  const ids = new Set<string>();
  for (const d of list) {
    if (!/^[a-z][a-z_]{2,39}$/.test(d.id)) err(d.id, 'id must be lower case letters and _');
    if (ids.has(d.id)) err(d.id, 'is listed twice');
    ids.add(d.id);
  }
  const byId = new Map(list.map((d) => [d.id, d]));
  for (const d of list) {
    for (const k of ORG_KINDS)
      if (typeof d.defaults[k] !== 'boolean') err(d.id, `needs a default for ${k}`);
    // Core learning is free at the core (§3): on by default for everyone.
    if (d.kind === 'core') {
      if (ORG_KINDS.some((k) => !d.defaults[k])) err(d.id, 'is core, so it is on for every kind');
      if (d.legal) err(d.id, 'is core, so it can have no legal switch');
      if (d.licence) err(d.id, 'is core, so no licence can withhold it');
    }
    for (const dep of d.dependsOn ?? []) {
      const on = byId.get(dep);
      if (!on) err(d.id, `depends on ${dep}, which is not a module`);
      else if (d.kind === 'core' && on.kind !== 'core')
        err(d.id, `is core, so it can't depend on the add-on ${dep}`);
    }
    if (d.neverSold && d.kind !== 'addon') err(d.id, 'is never sold, so it must be an add-on');
    if (d.organiserDefaults && !d.competitionSwitch)
      err(d.id, 'takes organiser defaults only with a competition switch');
  }
  // No loops in the dependencies.
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, path: string[]): void => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      err(id, `depends on itself: ${[...path, id].join(' → ')}`);
      return;
    }
    state.set(id, 'visiting');
    for (const dep of byId.get(id)?.dependsOn ?? []) visit(dep, [...path, id]);
    state.set(id, 'done');
  };
  for (const d of list) visit(d.id, []);
  // Every site feature switch belongs to a module (MOD-4), once as a sub-switch at most.
  const claimed = new Map<Feature, string[]>();
  for (const d of list)
    for (const f of [...(d.feature ? [d.feature] : []), ...(d.subFeatures ?? [])])
      claimed.set(f, [...(claimed.get(f) ?? []), d.id]);
  for (const f of FEATURES) if (!claimed.has(f)) err('$', `site switch ${f} belongs to no module`);
  for (const d of list)
    for (const f of d.subFeatures ?? [])
      if ((claimed.get(f) ?? []).length > 1) err(d.id, `sub-switch ${f} belongs to another module`);
  const comp = list.filter((d) => d.competitionSwitch).map((d) => d.competitionSwitch);
  for (const s of COMPETITION_SWITCHES)
    if (comp.filter((c) => c === s).length !== 1)
      err('$', `competition switch ${s} must belong to exactly one module`);
  return out;
}

/** Why a module is off, in the order of spec §2; null when it is on. */
export type StoppedBy =
  | { level: 'unknown' }
  | { level: 'legal'; key: string }
  | { level: 'platform' }
  | { level: 'needs'; module: string; because: Exclude<StoppedBy, { level: 'needs' }> }
  | { level: 'organisation' }
  | { level: 'kind' }
  | { level: 'licence'; key: LicenceSwitch };

/** What the check knows about the person and where they are. Unknown levels allow. */
export interface ModuleContext {
  /** Is this legal switch on? The site can't know (the server checks); leave it out there. */
  legal?: (key: string) => boolean;
  /** The platform switch (level 2). On the site: the module's site feature switch. */
  platform?: (def: ModuleDef) => boolean;
  /** The person's organisation kind; `none` for people with no organisation. */
  orgKind?: OrgKind;
  /** The organisation's own setting (level 3), or undefined when it has none. */
  orgSetting?: (id: string) => boolean | undefined;
  /** The default for a kind (level 3); the register's defaults when left out. */
  kindDefault?: (def: ModuleDef, kind: OrgKind) => boolean;
  /** A foundation's licence (level 4); only asked for foundations. */
  licence?: (key: LicenceSwitch) => boolean;
}

/** The first level that stops a module here (MOD-2), or null when every level allows it. */
export function moduleStoppedBy(
  id: string,
  ctx: ModuleContext = {},
  seen = new Set<string>()
): StoppedBy | null {
  const def = BY_ID.get(id);
  if (!def || seen.has(id)) return { level: 'unknown' };
  if (def.legal && ctx.legal && !ctx.legal(def.legal)) return { level: 'legal', key: def.legal };
  if (ctx.platform && !ctx.platform(def)) return { level: 'platform' };
  for (const dep of def.dependsOn ?? []) {
    const why = moduleStoppedBy(dep, ctx, new Set([...seen, id]));
    if (why) return why.level === 'needs' ? why : { level: 'needs', module: dep, because: why };
  }
  if (def.kind === 'core') return null; // never withheld from one organisation (§3)
  if (ctx.orgKind) {
    const own = ctx.orgSetting?.(id);
    if (own === false) return { level: 'organisation' };
    if (own === undefined) {
      const dflt = ctx.kindDefault ? ctx.kindDefault(def, ctx.orgKind) : def.defaults[ctx.orgKind];
      if (!dflt) return { level: 'kind' };
    }
    if (ctx.orgKind === 'foundation' && def.licence && ctx.licence && !ctx.licence(def.licence))
      return { level: 'licence', key: def.licence };
  }
  return null;
}

/** Is the module on for this person, here (MOD-2)? */
export const moduleOn = (id: string, ctx: ModuleContext = {}): boolean =>
  moduleStoppedBy(id, ctx) === null;

/** The site's platform level: a module's site switch, or on when it has none. */
export const sitePlatform =
  (features: Record<Feature, boolean>) =>
  (def: ModuleDef): boolean =>
    def.feature ? features[def.feature] : true;
