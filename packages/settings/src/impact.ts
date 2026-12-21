// The public impact page's snapshot (impact reporting spec §7, IR-6): content/site/impact.json.
// An admin publishes a report from the back office as a pull request; once a person merges it, the
// public build turns it into /impact/. It holds counts only, already rounded off by the database's
// small-group rule (stats_cells): a hidden cell is null, never a number under the minimum.
import { z } from 'astro/zod';

/** Measures the public page can show (their words are in content/i18n as impact_measure_<id>). */
export const PUBLIC_MEASURES = [
  'learners_enrolled',
  'active_learners',
  'taught_learners',
  'lessons_taught',
  'prints',
  'answer_sheets_returned',
  'badges_awarded',
  'teacher_observations',
  'learning_gain',
  'adults_active',
  'organisations',
  'paper_sheets',
  'active_users_place',
  'devices_active'
] as const;
export type PublicMeasure = (typeof PUBLIC_MEASURES)[number];

/**
 * Splits the public page can show. Never a lesson, school or user type: the page is about reach,
 * and a lesson × place table narrows groups for no public reason.
 */
export const PUBLIC_SPLITS = [
  'province',
  'quintile',
  'area',
  'gender',
  'age_band',
  'grade',
  'language',
  'kind'
] as const;
export type PublicSplit = (typeof PUBLIC_SPLITS)[number];

/** The kinds each measure may be split by, so every bar has words on the page. */
export const PUBLIC_KINDS: Partial<Record<PublicMeasure, readonly string[]>> = {
  organisations: ['school', 'club', 'family'],
  adults_active: ['teacher', 'coach', 'parent'],
  learning_gain: ['better', 'same', 'worse'],
  prints: ['handbook', 'slides', 'answer_sheet', 'template', 'mission_sheet'],
  paper_sheets: ['handbook', 'slides', 'answer_sheet', 'template', 'mission_sheet']
};

/**
 * IR-7b2b3: measures whose kind is the country (stats_daily keeps it as a lower-case ISO code);
 * the page names each country in words in its own language.
 */
export const COUNTRY_KIND_MEASURES: readonly PublicMeasure[] = [
  'active_users_place',
  'devices_active'
];

/** True when a table's kind split is the country. */
export const isCountryKind = (measure: PublicMeasure, split: PublicSplit | null): boolean =>
  split === 'kind' && COUNTRY_KIND_MEASURES.includes(measure);

/** Split values with words on the page; province names are proper nouns and stay as they are. */
export const PUBLIC_VALUES: Partial<Record<PublicSplit, readonly string[]>> = {
  province: [
    'Eastern Cape',
    'Free State',
    'Gauteng',
    'KwaZulu-Natal',
    'Limpopo',
    'Mpumalanga',
    'North West',
    'Northern Cape',
    'Western Cape'
  ],
  quintile: ['1', '2', '3', '4', '5'],
  area: ['urban', 'township', 'rural', 'farm'],
  gender: ['female', 'male'],
  age_band: ['5-6', '7-9', '10-12', '13-15', '16-17', '18-24', '25-34', '35-49', '50+'],
  grade: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']
};

/** The smallest minimum group size there is (ADR-0020); the back office can only raise it. */
export const MIN_GROUP_FLOOR = 10;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const impactRowSchema = z
  .object({
    /** The split's value (null: not given); null too for a table without a split. */
    key: z.string().nullable(),
    /** null: fewer than the minimum group size, so hidden. */
    value: z.number().int().nonnegative().nullable()
  })
  .strict();

export const impactTableSchema = z
  .object({
    measure: z.enum(PUBLIC_MEASURES),
    split: z.enum(PUBLIC_SPLITS).nullable(),
    /** The dates the counts cover (a month for people counted per month). */
    from: day,
    to: day,
    rows: z.array(impactRowSchema).max(60)
  })
  .strict();

export const impactSnapshotSchema = z
  .object({
    /** The day the snapshot was taken in the back office. */
    taken: day,
    from: day,
    to: day,
    min_group: z.number().int().min(MIN_GROUP_FLOOR),
    tables: z.array(impactTableSchema).min(1).max(20)
  })
  .strict();

export const impactFileSchema = z
  .object({
    /** null until the first snapshot is published: the page says the figures are coming. */
    snapshot: impactSnapshotSchema.nullable()
  })
  .strict();

export type ImpactRow = z.infer<typeof impactRowSchema>;
export type ImpactTable = z.infer<typeof impactTableSchema>;
export type ImpactSnapshot = z.infer<typeof impactSnapshotSchema>;
export type ImpactFile = z.infer<typeof impactFileSchema>;

/** Everything wrong with a snapshot that the schema alone can't see; empty when it's fine. */
export function impactProblems(s: ImpactSnapshot): string[] {
  const out: string[] = [];
  if (s.to < s.from) out.push('the period ends before it starts');
  for (const t of s.tables) {
    const name = `${t.measure}${t.split ? ` by ${t.split}` : ''}`;
    if (t.to < t.from) out.push(`${name}: the period ends before it starts`);
    if (t.split === null && t.rows.length > 1) out.push(`${name}: a total has one row`);
    for (const r of t.rows) {
      if (r.value !== null && r.value < s.min_group)
        out.push(`${name}: ${r.value} is under the minimum group size (${s.min_group})`);
      if (t.split === null && r.key !== null) out.push(`${name}: a total has no key`);
      if (t.split === null || r.key === null) continue;
      if (isCountryKind(t.measure, t.split)) {
        if (!/^[a-z]{2}$/.test(r.key)) out.push(`${name}: "${r.key}" is not a country code`);
        continue;
      }
      const allowed =
        t.split === 'kind'
          ? PUBLIC_KINDS[t.measure]
          : t.split === 'language'
            ? null
            : PUBLIC_VALUES[t.split];
      if (t.split === 'kind' && !allowed) out.push(`${name}: this measure has no kinds to show`);
      else if (t.split === 'language' && !/^[a-z]{2,3}$/.test(r.key))
        out.push(`${name}: "${r.key}" is not a language code`);
      else if (allowed && !allowed.includes(r.key))
        out.push(`${name}: "${r.key}" has no words on the page`);
    }
    const keys = t.rows.map((r) => r.key);
    if (new Set(keys).size !== keys.length) out.push(`${name}: a value appears twice`);
  }
  return out;
}

/** Reads and checks content/site/impact.json; throws with every problem listed. */
export function buildImpact(raw: unknown): ImpactFile {
  const file = impactFileSchema.parse(raw);
  const problems = file.snapshot ? impactProblems(file.snapshot) : [];
  if (problems.length > 0) throw new Error(`content/site/impact.json:\n  ${problems.join('\n  ')}`);
  return file;
}

/** The file's text, as the back office writes it. */
export const impactText = (file: ImpactFile): string => `${JSON.stringify(file, null, 2)}\n`;
