// Allowance levels (docs/specs/allowances.md AL-5 to AL-7; migration 0549): the levels below the
// platform at which an owner sets an allowance, with dates and a grace period. The database checks
// all of this again; these words and checks are for the form on Modules → Limits.

export const ALLOWANCE_LEVELS = [
  'kind',
  'school_type',
  'province',
  'district',
  'package',
  'organisation'
] as const;
export type AllowanceLevel = (typeof ALLOWANCE_LEVELS)[number];

export const ALLOWANCE_LEVEL_WORDS: Record<AllowanceLevel, string> = {
  kind: 'A kind (schools or clubs)',
  school_type: 'A school type (no-fee, fee-paying or a quintile)',
  province: 'A province',
  district: 'A district',
  package: 'A package',
  organisation: 'One school or club (an exception, with an end date)'
};

export const SCHOOL_TYPES: Record<string, string> = {
  no_fee: 'No-fee schools',
  fee_paying: 'Fee-paying schools',
  q1: 'Quintile 1',
  q2: 'Quintile 2',
  q3: 'Quintile 3',
  q4: 'Quintile 4',
  q5: 'Quintile 5'
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface AllowanceLevelInput {
  level: AllowanceLevel;
  match: string | null;
  org: string | null;
  value: number;
  starts: string | null;
  ends: string | null;
  grace: number | null;
}

/** Read the form, or say what is wrong in plain words. */
export function parseAllowanceLevel(f: {
  level: string;
  match: string;
  org: string;
  value: string;
  starts: string;
  ends: string;
  grace: string;
}): { input: AllowanceLevelInput } | { problem: string } {
  const level = f.level as AllowanceLevel;
  if (!ALLOWANCE_LEVELS.includes(level)) return { problem: 'Choose a level.' };
  const match = f.match.trim();
  const org = f.org.trim();
  if (level === 'organisation' && !UUID.test(org))
    return { problem: 'Give the school’s or club’s id.' };
  if (level === 'kind' && match !== 'school' && match !== 'club')
    return { problem: 'Allowances are for schools and clubs.' };
  if (level === 'school_type' && !(match in SCHOOL_TYPES))
    return { problem: 'Choose a school type.' };
  if (level !== 'organisation' && (match.length < 1 || match.length > 60))
    return { problem: 'Say which one it is for.' };
  if (!/^\d+$/.test(f.value.trim())) return { problem: 'Give a whole number.' };
  const starts = f.starts.trim() || null;
  const ends = f.ends.trim() || null;
  if ((starts && !DATE.test(starts)) || (ends && !DATE.test(ends)))
    return { problem: 'Dates as YYYY-MM-DD.' };
  if (level === 'organisation' && !ends) return { problem: 'An exception needs an end date.' };
  if (starts && ends && starts > ends) return { problem: 'The start comes before the end.' };
  const graceText = f.grace.trim();
  if (graceText && !/^\d+$/.test(graceText)) return { problem: 'Grace in whole days.' };
  const grace = graceText ? Number(graceText) : null;
  if (grace !== null && grace > 365) return { problem: 'A grace period of 0 to 365 days.' };
  return {
    input: {
      level,
      match: level === 'organisation' ? null : match,
      org: level === 'organisation' ? org.toLowerCase() : null,
      value: Number(f.value.trim()),
      starts,
      ends,
      grace
    }
  };
}

/** Where a value applies, in words. */
export function allowanceWhere(row: {
  level: string;
  match: string | null;
  organisation: string | null;
  organisation_id: string | null;
}): string {
  switch (row.level) {
    case 'kind':
      return row.match === 'club' ? 'Clubs' : 'Schools';
    case 'school_type':
      return SCHOOL_TYPES[row.match ?? ''] ?? String(row.match);
    case 'province':
      return `Province: ${row.match}`;
    case 'district':
      return `District: ${row.match}`;
    case 'package':
      return `Package: ${row.match}`;
    default:
      return `Exception: ${row.organisation ?? row.organisation_id}`;
  }
}

/** The dates and grace, in words. */
export function allowanceWhen(row: {
  starts_on: string | null;
  ends_on: string | null;
  grace_days: number;
}): string {
  const from = row.starts_on ? `from ${row.starts_on}` : 'from now';
  const to = row.ends_on ? ` to ${row.ends_on}, then ${row.grace_days} days’ grace` : ', no end';
  return from + to;
}
