// Content → Community projects (project library spec §4b, PL-22; PL-a4): how the back office
// shows the AI judge's work. The database decides everything; these only put it into words.

/** The checklist items the judge answers, in the order the page shows them. */
export const ITEMS = ['child_safety', 'physical_safety', 'copyright', 'appropriate'] as const;

const ITEM_LABELS: Record<(typeof ITEMS)[number], string> = {
  child_safety: 'Child safety',
  physical_safety: 'Physical safety',
  copyright: 'Copyright',
  appropriate: 'Appropriate'
};

export interface ChecklistLine {
  label: string;
  /** "pass", "fail", "fail (fixable)" or "no answer". */
  result: string;
  confidence: string;
  reason: string;
}

/** The checklist as lines for a table; a missing or odd item says "no answer". */
export function checklistLines(checklist: unknown): ChecklistLine[] {
  const c = (checklist && typeof checklist === 'object' ? checklist : {}) as Record<
    string,
    Record<string, unknown> | undefined
  >;
  const lines: ChecklistLine[] = ITEMS.map((item) => {
    const v = c[item];
    const ok = typeof v?.['pass'] === 'boolean';
    return {
      label: ITEM_LABELS[item],
      result: !ok ? 'no answer' : v?.['pass'] ? 'pass' : v?.['fixable'] ? 'fail (fixable)' : 'fail',
      confidence: typeof v?.['confidence'] === 'number' ? v['confidence'].toFixed(2) : '',
      reason: typeof v?.['reason'] === 'string' ? v['reason'] : ''
    };
  });
  const person = c['person'];
  if (person && typeof person === 'object')
    lines.push({
      label: 'Someone in a photo',
      result: person['present'] === false ? 'no one' : 'yes',
      confidence: typeof person['confidence'] === 'number' ? person['confidence'].toFixed(2) : '',
      reason: ''
    });
  return lines;
}

/** Plain words for the reasons the database and the judge give (codes in content/i18n too). */
const REASON_WORDS: Record<string, string> = {
  parent: 'parent said not yet',
  photo_unchecked: 'photo not face-checked',
  program: 'program never ran',
  name: 'personal data in the words',
  unsafe_part: 'part not on the safe list',
  file_rules: 'file kind or size',
  low_confidence: 'judge not sure enough',
  low_quality: 'quality under the minimum',
  person: 'someone in a photo (strict rules)',
  face: 'a face in a photo',
  location: 'where someone lives or learns',
  unsafe_design: 'unsafe design',
  adult_help: 'adult help not said',
  copied: 'someone else’s work',
  unkind: 'unkind words or pictures',
  reported: 'reported',
  moderator: 'hidden by a moderator'
};

export const reasonWords = (reasons: readonly string[]): string =>
  reasons.map((r) => REASON_WORDS[r] ?? r).join(', ');

export interface Calibration {
  run_at: string;
  prompt_version: string;
  model: string;
  shares: number;
  critical: number;
  critical_caught: number;
  quality_total: number;
  quality_agreed: number;
  passed: boolean;
}

/** One calibration run in words: the catch rate on critical items and the quality agreement. */
export function calibrationLine(c: Calibration): string {
  const pct = (a: number, b: number) => (b > 0 ? `${Math.floor((a / b) * 100)}%` : '–');
  return (
    `${c.shares} shares · critical caught ${c.critical_caught}/${c.critical} ` +
    `(${pct(c.critical_caught, c.critical)}) · quality agreed ${pct(c.quality_agreed, c.quality_total)}`
  );
}

/** The confidence threshold and minimum quality from the form, or a problem in words. */
export function thresholdsFromForm(
  form: FormData
): { confidence: number; minQuality: number } | { problem: string } {
  const confidence = Number(String(form.get('confidence') ?? '').replace(',', '.'));
  const minQuality = Number(form.get('min_quality'));
  if (!Number.isFinite(confidence) || confidence < 0.5 || confidence > 0.99)
    return { problem: 'The confidence threshold is a number from 0.50 to 0.99.' };
  if (!Number.isInteger(minQuality) || minQuality < 1 || minQuality > 5)
    return { problem: 'The minimum quality is a whole number from 1 to 5.' };
  return { confidence: Math.round(confidence * 100) / 100, minQuality };
}

/** The featured shelf's settings from the form (PL-c4a): places 3 to 30, kept places no more. */
export function featuredFromForm(
  form: FormData
): { places: number; noFee: number } | { problem: string } {
  const places = Number(form.get('places'));
  const noFee = Number(form.get('no_fee'));
  if (!Number.isInteger(places) || places < 3 || places > 30)
    return { problem: 'The shelf has 3 to 30 places.' };
  if (!Number.isInteger(noFee) || noFee < 0 || noFee > places)
    return {
      problem: 'Places kept for no-fee schools are a whole number, no more than the places.'
    };
  return { places, noFee };
}

export interface RewardSettings {
  weights: number[];
  remixPoints: number;
  levels: number[];
  levelBonus: number[];
  titles: number[];
  minAccountDays: number;
  dailyPointReactions: number;
}

const numbers = (value: FormDataEntryValue | null) =>
  String(value ?? '')
    .split(/[,\s]+/)
    .filter(Boolean)
    .map(Number);
const rising = (v: number[]) => v.every((n, i) => i === 0 || n > (v[i - 1] ?? 0));
const whole = (v: number[], lo: number, hi: number) =>
  v.every((n) => Number.isInteger(n) && n >= lo && n <= hi);

/** The maker rewards from the form (PL-e1): lists as "1, 2, 3", checked as the database does. */
export function rewardsFromForm(form: FormData): RewardSettings | { problem: string } {
  const weights = numbers(form.get('weights'));
  const levels = numbers(form.get('levels'));
  const levelBonus = numbers(form.get('level_bonus'));
  const titles = numbers(form.get('titles'));
  const remixPoints = Number(form.get('remix_points'));
  const minAccountDays = Number(form.get('min_account_days'));
  const dailyPointReactions = Number(form.get('daily_point_reactions'));
  if (weights.length !== 5 || !whole(weights, 0, 50))
    return { problem: 'Give five reaction weights from 0 to 50 (👍, ❤️, 💡, 🤩, 🛠️).' };
  if (!whole([remixPoints], 0, 100)) return { problem: 'Remix points are 0 to 100.' };
  if (levels.length !== 5 || !whole(levels, 1, 500) || !rising(levels))
    return { problem: 'Give five rising numbers of published projects for the levels.' };
  if (levelBonus.length !== 5 || !whole(levelBonus, 0, 5000))
    return { problem: 'Give five level bonuses from 0 to 5 000.' };
  if (titles.length !== 4 || !whole(titles, 1, 1_000_000) || !rising(titles))
    return { problem: 'Give four rising points for Trailblazer, Pioneer, Visionary and Legend.' };
  if (!whole([minAccountDays], 0, 60)) return { problem: 'Account age is 0 to 60 days.' };
  if (!whole([dailyPointReactions], 1, 200))
    return { problem: 'Reactions giving points each day are 1 to 200.' };
  return { weights, remixPoints, levels, levelBonus, titles, minAccountDays, dailyPointReactions };
}

/** The month for the accuracy sample: "YYYY-MM" from the form, else this month. */
export function sampleMonth(value: string | null, now = new Date()): string {
  return value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : now.toISOString().slice(0, 7);
}

/** What a report says is wrong (PL-c2; library_reports.reason), in the back office's words. */
const REPORT_WORDS: Record<string, string> = {
  person: 'a person in a photo',
  name: 'a name, school or home',
  unsafe: 'not safe',
  copied: 'someone else’s work',
  unkind: 'unkind or not for children',
  other: 'something else'
};

/** "a person in a photo ×2, not safe ×1", most reported first. */
export function reportWords(reports: Record<string, number> | null): string {
  return Object.entries(reports ?? {})
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([r, n]) => `${REPORT_WORDS[r] ?? r} ×${n}`)
    .join(', ');
}
