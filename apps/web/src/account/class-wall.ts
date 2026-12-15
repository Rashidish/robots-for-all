// The class badge wall (badge wall spec BW-5 to BW-8): each badge the class has earned and how many
// learners earned it, plus the class total this term. Worked out on the teacher's phone from the
// class's badge awards. Badges come in the order the class first earned them, never by count, and
// learners are only ever listed under a badge they earned, by nickname, A to Z: no ranking and no
// list of who has not earned one (BW-8).

export interface ClassAward {
  learner_id: string;
  badge_id: string;
  awarded_at: string;
}

export interface ClassBadge {
  badge_id: string;
  /** How many learners in the class earned it. */
  count: number;
  /** The learners who earned it, for the nicknames view only. */
  learners: string[];
}

/** The calendar quarter a day falls in, as the database's term_of: '2026-T4'. */
export const termOf = (iso: string): string => {
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-T${Math.floor(d.getUTCMonth() / 3) + 1}`;
};

/** Each badge the class earned with its learners; badges in the order first earned. */
export function classWall(awards: ClassAward[]): ClassBadge[] {
  const first: Record<string, string> = {};
  const learners: Record<string, string[]> = {};
  for (const a of awards) {
    const seen = first[a.badge_id];
    if (seen === undefined || a.awarded_at < seen) first[a.badge_id] = a.awarded_at;
    const list = (learners[a.badge_id] ??= []);
    if (!list.includes(a.learner_id)) list.push(a.learner_id);
  }
  return Object.keys(first)
    .sort((a, b) => (first[a] ?? '').localeCompare(first[b] ?? '') || a.localeCompare(b))
    .map((id) => {
      const list = learners[id] ?? [];
      return { badge_id: id, count: list.length, learners: list };
    });
}

/** How many badges the class earned this term (calendar quarter). */
export const termTotal = (awards: ClassAward[], today: string): number =>
  awards.filter((a) => termOf(a.awarded_at) === termOf(today)).length;

/** Nicknames A to Z for the learners under one badge (never an order of merit). */
export const nicknames = (ids: string[], nicknameOf: (id: string) => string): string[] =>
  ids
    .map(nicknameOf)
    .filter((n) => n !== '')
    .sort((a, b) => a.localeCompare(b));
