// Levels that feed the next one (event builder EV-90, EV-SF-d1; migration 0430) on
// /competitions/rounds/?c=<id>: what event_series returns, and the checks the page makes before it
// asks the database (which checks the same).
import {
  MEDAL_BANDS,
  SERIES_LEVELS,
  SERIES_LIMITS,
  type MedalBand,
  type SeriesLevel,
  type SeriesRule
} from '../../../../packages/events/src/blocks';

export { MEDAL_BANDS, SERIES_LEVELS, SERIES_LIMITS };
export type { MedalBand, SeriesLevel, SeriesRule };

export interface ChosenProject {
  stand: string;
  name: string;
  category: string;
  band: MedalBand | null;
  invited: boolean;
}
export interface RoundLink {
  id: string;
  code?: string | null;
  rule: SeriesRule;
  min_band: MedalBand | null;
  top_n: number | null;
  event: string | null;
  level: SeriesLevel | null;
  organisation: string | null;
  official: boolean;
  published: boolean;
  invited_at?: string | null;
  invited?: number;
  chosen: ChosenProject[];
}
export interface Series {
  on: boolean;
  may: boolean;
  exhibition: boolean;
  level: SeriesLevel | null;
  fed_by: RoundLink[];
  feeds: RoundLink | null;
}

/** The rule's words: "Silver or better" or "Top 3 in each category". */
export function ruleText(
  t: (key: string) => string,
  l: Pick<RoundLink, 'rule' | 'min_band' | 'top_n'>
) {
  if (l.rule === 'band')
    return t('comp_series_rule_band').replace('{band}', bandName(t, l.min_band));
  return t('comp_series_rule_top').replace('{n}', String(l.top_n ?? 0));
}

export const bandName = (t: (key: string) => string, b: MedalBand | null): string =>
  b ? t(`comp_exh_band_${b}`) : t('comp_series_no_band');

/** What to send for a new round code, or the key of the problem. */
export function codePayload(
  rule: SeriesRule,
  band: string,
  top: string
): { p_rule: SeriesRule; p_min_band: MedalBand | null; p_top_n: number | null } | string {
  if (rule === 'band') {
    if (!(MEDAL_BANDS as readonly string[]).includes(band)) return 'comp_series_band_bad';
    return { p_rule: 'band', p_min_band: band as MedalBand, p_top_n: null };
  }
  const n = Number(top);
  if (!Number.isInteger(n) || n < 1 || n > SERIES_LIMITS.topMax) return 'comp_series_top_bad';
  return { p_rule: 'top', p_min_band: null, p_top_n: n };
}

/** A round code as typed: 8 letters and digits, upper case, or null. */
export function cleanCode(typed: string): string | null {
  const c = typed.trim().toUpperCase();
  return /^[A-Z0-9]{8}$/.test(c) ? c : null;
}

/** Chosen projects grouped by category, in the database's order. */
export function byCategory(chosen: readonly ChosenProject[]): [string, ChosenProject[]][] {
  const out = new Map<string, ChosenProject[]>();
  for (const c of chosen) out.set(c.category, [...(out.get(c.category) ?? []), c]);
  return [...out];
}
