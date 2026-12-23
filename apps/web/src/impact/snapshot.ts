// The public impact page's figures (impact reporting spec §7, IR-6): content/site/impact.json,
// checked when the site is built, turned into words and bar lengths. Counts only; a hidden group
// (null) says "fewer than N", never a number.
import raw from '../../../../content/site/impact.json';
import sample from '../../../../content/site/impact-sample.json';
import languages from '../../../../content/i18n/languages.json';
import {
  buildImpact,
  isCountryKind,
  type ImpactSnapshot,
  type ImpactTable,
  type PublicSplit
} from '../../../../packages/settings/src/impact';

export const loadImpact = (): ImpactSnapshot | null => buildImpact(raw).snapshot;

/**
 * The sample report for evaluation pass holders (access and profile AP-10, AP-b6b): the same
 * format and checks, with made-up figures that describe no real child, school or place.
 */
export const loadSampleImpact = (): ImpactSnapshot | null => buildImpact(sample).snapshot;

/** The words the page needs, passed in so this file stays free of the message bundle. */
export interface Words {
  notGiven: string;
  fewer: string;
  quintile: (n: string) => string;
  grade: (g: string) => string;
  /** A country's name from its two-letter code (IR-7b2b3), in the page's language. */
  country: (code: string) => string;
  /** Keyed by split value (gender, area, age band, kind). */
  values: Readonly<Record<string, string>>;
}

const LANGUAGE_NAMES = new Map(languages.languages.map((l) => [l.code, l.native] as const));

/** A split value as words on the page. */
export function valueLabel(
  split: PublicSplit,
  key: string | null,
  w: Words,
  measure?: ImpactTable['measure']
): string {
  if (key === null) return w.notGiven;
  if (measure && isCountryKind(measure, split)) return w.country(key);
  if (split === 'province') return key;
  if (split === 'quintile') return w.quintile(key);
  if (split === 'grade') return w.grade(key);
  if (split === 'language') return LANGUAGE_NAMES.get(key) ?? key;
  return w.values[`${split}:${key}`] ?? key;
}

export interface Bar {
  label: string;
  /** The number as shown, or "fewer than N". */
  shown: string;
  /** 0–100: the bar's length against the biggest shown number (hidden groups get none). */
  percent: number;
}

/** One split table as bars, biggest first; hidden groups and "not given" last. */
export function bars(t: ImpactTable, w: Words, format: (n: number) => string): Bar[] {
  if (!t.split) return [];
  const split = t.split;
  const top = Math.max(1, ...t.rows.map((r) => r.value ?? 0));
  return [...t.rows]
    .sort(
      (a, b) =>
        Number(a.key === null) - Number(b.key === null) ||
        (b.value ?? -1) - (a.value ?? -1) ||
        String(a.key).localeCompare(String(b.key))
    )
    .map((r) => ({
      label: valueLabel(split, r.key, w, t.measure),
      shown: r.value === null ? w.fewer : format(r.value),
      percent: r.value === null ? 0 : Math.round((r.value / top) * 100)
    }));
}

/** A total's number as shown ("fewer than N" when hidden, or no row at all yet). */
export const totalShown = (t: ImpactTable, w: Words, format: (n: number) => string): string => {
  const v = t.rows[0]?.value;
  return v === null || v === undefined ? w.fewer : format(v);
};
