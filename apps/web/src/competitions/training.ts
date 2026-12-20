// Competitions CPT-4d part 2 (spec CP-28): volunteer training. Each role's training is a short
// read and four questions with three choices; the database holds the right answers
// (migration 0056 volunteer_training_answers) and records a pass. Words live in content/i18n as
// comp_train_<role>_read_<a..c>, comp_train_<role>_q_<a..d> and its choices _x, _y, _z.

export const ROLES = ['judge', 'referee', 'inspector', 'scorekeeper', 'door_sales'] as const;
export type Role = (typeof ROLES)[number];
export const READ = ['a', 'b', 'c'] as const;
export const QUESTIONS = ['a', 'b', 'c', 'd'] as const;
export const CHOICES = ['x', 'y', 'z'] as const;
/** Read for everyone, every role: fairness and keeping children safe. */
export const COMMON = ['fair', 'safety', 'names'] as const;

export interface RoleState {
  role: Role;
  allowed: boolean;
  trained: boolean;
}

/**
 * Whether a screen needing any of `needed` may open, and if not, which role to train for. With no
 * answer from the database (offline, or not a volunteer here) the screen opens: the database
 * refuses the work later if it must.
 */
export function gate(
  states: readonly RoleState[] | null,
  needed: readonly Role[]
): { open: true } | { open: false; train: Role | null } {
  if (states === null || states.length === 0) return { open: true };
  if (states.some((s) => needed.includes(s.role) && s.allowed)) return { open: true };
  const held = states.find((s) => needed.includes(s.role) && !s.trained);
  return { open: false, train: held?.role ?? null };
}
