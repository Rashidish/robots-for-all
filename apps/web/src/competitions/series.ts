// Rounds of a series (event builder EV-90, EV-SF-d1; migration 0432): the organiser's view of the
// event's round, the round it feeds, who goes through and how many earlier rounds send.
import {
  ADVANCE_TOP_MAX,
  type AdvanceRule,
  advanceRule,
  type MedalBand,
  SERIES_ROUNDS,
  type SeriesRound
} from '../../../../packages/events/src/blocks';

export { SERIES_ROUNDS, ADVANCE_TOP_MAX };
export type { SeriesRound, AdvanceRule };

export interface RoundProject {
  id: string;
  name: string;
  category: string;
  final: number | null;
  band: MedalBand | null;
  goes: boolean;
}
export interface SeriesRoundView {
  id: string;
  name: string;
  on: boolean;
  bands_on: boolean;
  round: SeriesRound | null;
  code: string | null;
  feeds: { name: string; round: SeriesRound } | null;
  rule: AdvanceRule | null;
  projects: RoundProject[];
  fed_by: { name: string; round: SeriesRound; going: number }[];
}

/** The rule form: by band or the top N, with both kept so switching back keeps what was typed. */
export interface RuleForm {
  by: 'none' | 'band' | 'top';
  band: MedalBand;
  top: string;
}
export const ruleForm = (rule: AdvanceRule | null): RuleForm => ({
  by: rule?.by ?? 'none',
  band: rule?.by === 'band' ? rule.band : 'gold',
  top: rule?.by === 'top' ? String(rule.top) : '3'
});

/** The rule to send, null for none, or undefined when what was typed isn't a rule. */
export function rulePayload(f: RuleForm): AdvanceRule | null | undefined {
  if (f.by === 'none') return null;
  const r = f.by === 'band' ? { by: 'band', band: f.band } : { by: 'top', top: Number(f.top) };
  const ok = advanceRule.safeParse(r);
  return ok.success ? ok.data : undefined;
}

/** A round code as typed: letters and digits only, in capitals. */
export const cleanCode = (typed: string): string =>
  typed.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

/** The projects grouped by category, in the order the database gives (best first). */
export function byCategory(projects: readonly RoundProject[]): [string, RoundProject[]][] {
  const out = new Map<string, RoundProject[]>();
  for (const p of projects) out.set(p.category, [...(out.get(p.category) ?? []), p]);
  return [...out.entries()];
}

/** How many projects go through. */
export const goingCount = (projects: readonly RoundProject[]): number =>
  projects.filter((p) => p.goes).length;
