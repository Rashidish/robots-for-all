// Back-office roles (docs/specs/back-office.md §3, ADR-0010). The database enforces every rule;
// this file only decides what the pages show, so admins aren't offered buttons that would fail.

import { WITHDRAW_TYPES, type WithdrawType } from '../../../../packages/settings/src/withdrawn';

export const ROLES = [
  'super_admin',
  'owner',
  'content_editor',
  'reviewer',
  'build_tester',
  'translator',
  'competition_manager',
  'judge',
  'moderator',
  'coach_verifier',
  'shop_manager',
  'communications',
  'support',
  'data_protection_officer',
  // Impact reporting IR-3 (ADR-0020): reads aggregates only, never a person.
  'reports',
  // Teacher courses TPD-5a (teacher PD spec §7): course reports and flagged reflections.
  'pd_manager',
  // Teacher courses TPD-5b (PD-10): SACE's own reviewer, read only.
  'sace_reviewer',
  // Partners and funders register FR-a (funders register spec §10): the register only.
  'fundraising'
] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super admin',
  owner: 'Owner',
  content_editor: 'Content editor',
  reviewer: 'Reviewer',
  build_tester: 'Build tester',
  translator: 'Translator',
  competition_manager: 'Competition manager',
  judge: 'Judge',
  moderator: 'Moderator',
  coach_verifier: 'Coach verifier',
  shop_manager: 'Shop manager',
  communications: 'Communications',
  support: 'Support',
  data_protection_officer: 'Data protection officer',
  reports: 'Reports (impact numbers only)',
  pd_manager: 'PD manager (teacher courses)',
  sace_reviewer: 'SACE reviewer (read only)',
  fundraising: 'Fundraising (partners and funders register)'
};

export const isRole = (v: unknown): v is Role =>
  typeof v === 'string' && (ROLES as readonly string[]).includes(v);

/** A super admin has every role (as in the database's has_role). */
export const hasRole = (mine: readonly Role[], role: Role): boolean =>
  mine.includes('super_admin') || mine.includes(role);

/** The roles this person may give or take away: owners all below owner; super admins all. */
export function grantableRoles(mine: readonly Role[]): Role[] {
  if (mine.includes('super_admin')) return [...ROLES];
  if (mine.includes('owner')) return ROLES.filter((r) => r !== 'super_admin' && r !== 'owner');
  return [];
}

/** Configuration → Voices (voice VO-a1): owners change the register; content editors and owners the pronunciations. */
export const canEditPronunciations = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'content_editor') || hasRole(mine, 'owner');

/** Read to me files (voice VO-a2b2): content editors and owners upload; reviewers listen and approve. */
export const canSeeNarrations = (mine: readonly Role[]): boolean =>
  canEditPronunciations(mine) || hasRole(mine, 'reviewer');

/** Partners and funders register (funders register FR-a): the fundraising role and owners. */
export const canSeeFunders = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'fundraising') || hasRole(mine, 'owner');

/** Growth engine drafts (GE-a1): owners, fundraising and communications. */
export const canSeeGrowth = (mine: readonly Role[]): boolean =>
  canSeeFunders(mine) || hasRole(mine, 'communications');

/** The Outbox (OB-a1): owners, fundraising and communications read it; send roles are per kind. */
export const canSeeOutbox = (mine: readonly Role[]): boolean => canSeeGrowth(mine);

/** Owners and super admins see the roles screen and the audit log. */
export const canManagePeople = (mine: readonly Role[]): boolean => hasRole(mine, 'owner');

/** Shop → Price list (robot-parts-next spec §2.5): shop managers and owners (and super admins). */
export const canManageShop = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'shop_manager') || hasRole(mine, 'owner');

/** Season dates: competition managers and owners (docs/specs/back-office.md §6.5). */
export const canEditSeasons = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'competition_manager') || hasRole(mine, 'owner');

/** The Lessons screens: content editors, reviewers, build testers and owners. */
export const canSeeLessons = (mine: readonly Role[]): boolean =>
  (['content_editor', 'reviewer', 'build_tester', 'owner'] as const).some((r) => hasRole(mine, r));

/** Content → Videos (OV-a2a, OV-a2b): translators also see them, for their languages' words. */
export const canSeeVideos = (mine: readonly Role[]): boolean =>
  canSeeLessons(mine) || hasRole(mine, 'translator');

/** A video's captions and transcript in another language (OV-a2b): content editors, translators. */
export const canUploadVideoWords = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'content_editor') || hasRole(mine, 'translator');

/** The open designs register and adapt workflow (OD-21): content editors and owners. */
export const canAdaptOpenDesigns = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'content_editor') || hasRole(mine, 'owner');

/** Lessons → Start from a project (project library PL-10): content editors and owners. */
export const canStartLessonFromProject = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'content_editor') || hasRole(mine, 'owner');

/** Withdraw and restore (more content spec §2.4): owners, reviewers, competition managers. */
export const canWithdraw = (mine: readonly Role[]): boolean =>
  (['owner', 'reviewer', 'competition_manager'] as const).some((r) => hasRole(mine, r));

/** Competition managers may withdraw only worlds and seasons. */
export const withdrawTypesFor = (mine: readonly Role[]): WithdrawType[] =>
  hasRole(mine, 'owner') || hasRole(mine, 'reviewer')
    ? [...WITHDRAW_TYPES]
    : hasRole(mine, 'competition_manager')
      ? ['world', 'season']
      : [];

/** Content → Languages: owners, translators and reviewers see it; only owners add or remove. */
export const canSeeLanguages = (mine: readonly Role[]): boolean =>
  (['owner', 'translator', 'reviewer'] as const).some((r) => hasRole(mine, r));

/** Build together (build together BT-22): owners switch it; support sees the monitoring. */
export const canMonitorRooms = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'owner') || hasRole(mine, 'support');

/** Content → Community projects (project library PL-a4): owners and moderators see the judge's
 * decisions and hide a project at once; only owners switch auto-publishing and the thresholds. */
export const canSeeLibrary = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'owner') || hasRole(mine, 'moderator');

/** People → Organisations (M5 spec §7.4): coach verifiers and support verify schools and clubs. */
export const canVerifyOrganisations = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'coach_verifier') || hasRole(mine, 'support');

/** People → Live coaches (live sessions spec §8, LS-7b): coach verifiers and support. */
export const canVerifyCoaches = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'coach_verifier') || hasRole(mine, 'support');

/** People → Live reports (live sessions FR-14, LS-7b): support, moderators and the DPO. */
export const canSeeLiveReports = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'support') ||
  hasRole(mine, 'moderator') ||
  hasRole(mine, 'data_protection_officer');

/** People → Lost boards (electronics lab EL-44, migration 0337): support and the DPO check held reports. */
export const canCheckLostBoards = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'support') || hasRole(mine, 'data_protection_officer');

/** Opening a session's log on request (live sessions §8): support and the DPO only. */
export const canOpenLiveLogs = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'support') || hasRole(mine, 'data_protection_officer');

/** Reports (impact reporting §6, ADR-0020): the reports role and owners; aggregates only. */
export const canRunReports = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'reports') || hasRole(mine, 'owner');

/** Content → Courses: whoever sees lessons, and PD managers (read only unless they also review). */
export const canSeeCourses = (mine: readonly Role[]): boolean =>
  canSeeLessons(mine) || hasRole(mine, 'pd_manager') || hasRole(mine, 'sace_reviewer');

/** Course reports and endorsement status (PD-10): also the SACE reviewer, read only. */
export const canReadCourseReports = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'pd_manager') || hasRole(mine, 'owner') || hasRole(mine, 'sace_reviewer');

/** Courses → Reports and flagged reflections (teacher PD spec §7): PD managers and owners. */
export const canManageCourses = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'pd_manager') || hasRole(mine, 'owner');

/** Competitions → Moderation (competitions spec CP-3): moderators. */
export const canModerateCompetitions = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'moderator');

/** Competitions → Official (competitions spec CP-1): competition managers. */
export const canRunOfficialCompetitions = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'competition_manager');

/** Competitions → Event tickets (event builder EV-42, EV-46, EV-48): owners set fees and link accounts; competition managers let our own events charge. */
export const canSeeEventTickets = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'owner') || hasRole(mine, 'competition_manager');

/** Events → Templates (event builder EV-31): only competition managers build and publish templates. */
export const canBuildEventTemplates = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'competition_manager');

/** Privacy → Due for deletion (M5 spec v0.5 §7.5): the data protection officer confirms. */
export const canConfirmDeletions = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'data_protection_officer');

/** Parent message templates and notices (parent engagement PE-15, PE-16). */
export const canCommunicate = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'owner') || hasRole(mine, 'communications');
/** Templates are also reviewed by reviewers (the database: template_review). */
export const canReviewTemplates = (mine: readonly Role[]): boolean =>
  canCommunicate(mine) || hasRole(mine, 'reviewer');
