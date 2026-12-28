// Configuration → Modules → Allowances (docs/specs/allowances.md AL-12, AL-13, AL-16; migrations
// 0553, 0554): the six allowance limits at each level of AL-5 (school type, quintile, province,
// district, one organisation), with dates and grace, previewed before saving. Back office only
// (private class). The database checks everything again and writes the audit log.
import { LIMIT_BY_ID, type LimitDef } from './limits';

/** The six allowance limits, in the order the screen shows them (AL-2). */
export const ALLOWANCE_LIMITS = [
  'accounts.teachers_per_organisation',
  'accounts.grades_per_organisation',
  'accounts.teachers_per_grade',
  'accounts.classes_per_teacher',
  'accounts.learners_per_class',
  'accounts.learners_per_organisation'
] as const;
export type AllowanceLimit = (typeof ALLOWANCE_LIMITS)[number];
export const isAllowanceLimit = (id: string): id is AllowanceLimit =>
  (ALLOWANCE_LIMITS as readonly string[]).includes(id);

export const ALLOWANCE_WORDS: Record<AllowanceLimit, string> = {
  'accounts.teachers_per_organisation': 'Teachers per school or club',
  'accounts.grades_per_organisation': 'Grades per school or club',
  'accounts.teachers_per_grade': 'Teachers per grade',
  'accounts.classes_per_teacher': 'Classes per teacher',
  'accounts.learners_per_class': 'Learners per class',
  'accounts.learners_per_organisation': 'Learners per school or club'
};

/** AL-5's levels below the platform and kind of organisation, widest first. */
export const ALLOWANCE_LEVELS = [
  'school_type',
  'quintile',
  'province',
  'district',
  'organisation'
] as const;
export type AllowanceLevel = (typeof ALLOWANCE_LEVELS)[number];
export const isAllowanceLevel = (s: string): s is AllowanceLevel =>
  (ALLOWANCE_LEVELS as readonly string[]).includes(s);

export const LEVEL_WORDS: Record<AllowanceLevel, string> = {
  school_type: 'School type',
  quintile: 'Quintile',
  province: 'Province',
  district: 'District',
  organisation: 'One organisation (an exception)'
};

/** South Africa's nine provinces, as organisations name them when they register. */
export const PROVINCES = [
  'Eastern Cape',
  'Free State',
  'Gauteng',
  'KwaZulu-Natal',
  'Limpopo',
  'Mpumalanga',
  'North West',
  'Northern Cape',
  'Western Cape'
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** One value as allowance_values_list gives it (migration 0553). */
export interface AllowanceValue {
  id: string;
  limit_id: string;
  level: AllowanceLevel;
  school_type: 'no_fee' | 'fee_paying' | null;
  quintile: number | null;
  province: string | null;
  district: string | null;
  organisation_id: string | null;
  value: number;
  starts_on: string | null;
  ends_on: string | null;
  grace_days: number;
  reason: string;
  set_at: string;
}

/** What allowance_value_preview gives (migration 0554). */
export interface AllowancePreview {
  organisations: number;
  over: number;
  over_list: { id: string; name: string; used: number }[];
  set_now: number | null;
  platform: number | null;
}

/** A value to set, as the form gives it, checked; or the first problem in plain words. */
export interface AllowanceDraft {
  limit: AllowanceLimit;
  level: AllowanceLevel;
  place: string | null;
  org: string | null;
  value: number;
  starts: string | null;
  ends: string | null;
  grace: number;
  reason: string;
}

export function readDraft(f: Record<string, string>): AllowanceDraft | { problem: string } {
  const limit = f.limit ?? '';
  const level = f.level ?? '';
  if (!isAllowanceLimit(limit)) return { problem: 'Choose one of the six allowances.' };
  if (!isAllowanceLevel(level)) return { problem: 'Choose a level.' };
  const l: LimitDef | undefined = LIMIT_BY_ID.get(limit);
  let place: string | null = null;
  let org: string | null = null;
  if (level === 'school_type') {
    if (f.school_type !== 'no_fee' && f.school_type !== 'fee_paying')
      return { problem: 'Choose no-fee or fee-paying.' };
    place = f.school_type;
  } else if (level === 'quintile') {
    if (!/^[1-5]$/.test(f.quintile ?? '')) return { problem: 'Choose a quintile from 1 to 5.' };
    place = f.quintile ?? null;
  } else if (level === 'province' || level === 'district') {
    const province = (f.province ?? '').trim();
    if (!(PROVINCES as readonly string[]).includes(province))
      return { problem: 'Choose the province.' };
    if (level === 'province') place = province;
    else {
      const district = (f.district ?? '').trim();
      if (district.length < 2 || district.length > 60 || district.includes('/'))
        return { problem: 'Name the district (2 to 60 characters).' };
      place = `${province}/${district}`;
    }
  } else {
    const id = (f.organisation ?? '').trim();
    if (!UUID.test(id)) return { problem: 'Give the school’s or club’s id.' };
    org = id.toLowerCase();
  }
  const text = (f.value ?? '').trim();
  if (!/^\d+$/.test(text)) return { problem: 'Give a whole number.' };
  const value = Number(text);
  if (l && (value < l.floor || value > l.ceiling))
    return { problem: `The value must be from ${l.floor} to ${l.ceiling}.` };
  const starts = (f.starts ?? '').trim() || null;
  const ends = (f.ends ?? '').trim() || null;
  if ((starts && !DATE.test(starts)) || (ends && !DATE.test(ends)))
    return { problem: 'Give dates as yyyy-mm-dd.' };
  if (starts && ends && starts > ends) return { problem: 'The end date comes after the start.' };
  if (level === 'organisation' && !ends) return { problem: 'An exception needs an end date.' };
  const graceText = (f.grace ?? '').trim();
  const grace = graceText === '' ? 30 : Number(graceText);
  if (!Number.isInteger(grace) || grace < 0 || grace > 365)
    return { problem: 'A grace period is 0 to 365 days.' };
  const reason = (f.reason ?? '').trim();
  if (reason.length < 10 || reason.length > 300)
    return { problem: 'Give a reason (10 to 300 characters).' };
  return { limit, level, place, org, value, starts, ends, grace, reason };
}

/** Where a value is set, in words. */
export function placeWords(v: {
  level: AllowanceLevel;
  school_type: string | null;
  quintile: number | null;
  province: string | null;
  district: string | null;
  organisation_id: string | null;
}): string {
  switch (v.level) {
    case 'school_type':
      return v.school_type === 'no_fee'
        ? 'No-fee schools (quintiles 1 to 3)'
        : 'Fee-paying schools (quintiles 4 and 5)';
    case 'quintile':
      return `Quintile ${v.quintile} schools`;
    case 'province':
      return `Schools and clubs in ${v.province}`;
    case 'district':
      return `Schools and clubs in ${v.district}, ${v.province}`;
    case 'organisation':
      return `Organisation ${v.organisation_id}`;
  }
}

/** The dates in words, grace included (AL-7). */
export function datesWords(v: {
  starts_on: string | null;
  ends_on: string | null;
  grace_days: number;
}): string {
  if (!v.starts_on && !v.ends_on) return 'No end date';
  const from = v.starts_on ? `From ${v.starts_on}` : 'Now';
  const to = v.ends_on ? ` to ${v.ends_on}, then ${v.grace_days} days’ grace` : ', no end date';
  return from + to;
}

/** The preview's sentence (AL-13): "This change affects 214 schools; 12 are over the new value". */
export function previewWords(p: AllowancePreview): string {
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const reach = `This change affects ${n(p.organisations, 'school or club', 'schools and clubs')}`;
  if (p.over === 0) return `${reach}; none is over the new value.`;
  return `${reach}; ${p.over} ${p.over === 1 ? 'is' : 'are'} over the new value.`;
}

/**
 * A second confirm (AL-13, MOD-28) when the change lowers the value for more than one school or
 * club: below what is set at that level now, or, with nothing set there, below the platform's.
 */
export function needsSecondConfirm(value: number, p: AllowancePreview): boolean {
  if (p.organisations <= 1) return false;
  const now = p.set_now ?? p.platform;
  return now !== null && value < now;
}

// --- The usage report (AL-d2a, AL-14; migration 0555) ------------------------------------------

export const USAGE_BY = ['kind', 'school_type', 'province', 'grade'] as const;
export type UsageBy = (typeof USAGE_BY)[number];
export const USAGE_BY_WORDS: Record<UsageBy, string> = {
  kind: 'By kind',
  school_type: 'By school type',
  province: 'By province',
  grade: 'By grade (a school or club counts in each grade it teaches)'
};

/** One group in the report: counts of schools and clubs only, never names. */
export interface UsageRow {
  limit: string;
  by: string;
  group: string;
  organisations: number;
  at: number;
  over: number;
}

const GROUP_WORDS: Record<string, string> = {
  school: 'Schools',
  club: 'Clubs',
  no_fee: 'No-fee (quintiles 1 to 3)',
  fee_paying: 'Fee-paying (quintiles 4 and 5)',
  not_a_school: 'Clubs (not a school)',
  unknown: 'Not given'
};

/** A group's name in plain words: a grade band as "Grades 3–4", a club's ages as they are. */
export function groupWords(by: string, group: string): string {
  if (by === 'grade') {
    if (group.startsWith('ages ')) return `Ages ${group.slice(5).replace('-', '–')}`;
    if (group === 'R-2') return 'Grades R–2';
    return `Grades ${group.replace('-', '–')}`;
  }
  return GROUP_WORDS[group] ?? group;
}

/** The share of a group at or over its allowance, as a whole percentage. */
export function atOrOverShare(r: UsageRow): number {
  return r.organisations === 0 ? 0 : Math.round(((r.at + r.over) / r.organisations) * 100);
}

/** The report's rows for one allowance, grouped by USAGE_BY in order, groups by size. */
export function usageFor(rows: UsageRow[], limit: string): { by: UsageBy; rows: UsageRow[] }[] {
  return USAGE_BY.map((by) => ({
    by,
    rows: rows
      .filter((r) => r.limit === limit && r.by === by)
      .sort((a, b) => b.organisations - a.organisations || a.group.localeCompare(b.group))
  })).filter((g) => g.rows.length > 0);
}

// --- Sponsor deals (AL-e1, AL-15; migrations 0557, 0558) ---------------------------------------

/** A sponsor deal as the form gives it, checked before the database checks it again. */
export interface DealDraft {
  id: string | null;
  sponsor: string;
  name: string;
  values: Partial<Record<AllowanceLimit, number>>;
  orgs: string[];
  starts: string | null;
  ends: string;
  grace: number;
  reason: string;
}

/** The deal form's fields other than its schools and clubs. */
function readDealCommon(f: Record<string, string>): Omit<DealDraft, 'orgs'> | { problem: string } {
  const id = (f.id ?? '').trim() || null;
  if (id && !UUID.test(id)) return { problem: 'That deal isn’t there any more.' };
  const sponsor = (f.sponsor ?? '').trim();
  if (!UUID.test(sponsor)) return { problem: 'Choose the sponsor from the funders register.' };
  const name = (f.name ?? '').trim();
  if (name.length < 3 || name.length > 120)
    return { problem: 'Name the deal (3 to 120 characters).' };
  const values: Partial<Record<AllowanceLimit, number>> = {};
  for (const limit of ALLOWANCE_LIMITS) {
    const text = (f[`value_${limit}`] ?? '').trim();
    if (text === '') continue;
    if (!/^\d+$/.test(text))
      return { problem: `Give a whole number for ${ALLOWANCE_WORDS[limit]}.` };
    const value = Number(text);
    const l = LIMIT_BY_ID.get(limit);
    if (l && (value < l.floor || value > l.ceiling))
      return {
        problem: `${ALLOWANCE_WORDS[limit]}: the value must be from ${l.floor} to ${l.ceiling}.`
      };
    values[limit] = value;
  }
  if (Object.keys(values).length === 0) return { problem: 'Give the deal at least one value.' };
  const starts = (f.starts ?? '').trim() || null;
  const ends = (f.ends ?? '').trim();
  if ((starts && !DATE.test(starts)) || !DATE.test(ends))
    return { problem: 'A deal needs an end date; give dates as yyyy-mm-dd.' };
  if (starts && starts > ends) return { problem: 'The end date comes after the start.' };
  const graceText = (f.grace ?? '').trim();
  const grace = graceText === '' ? 30 : Number(graceText);
  if (!Number.isInteger(grace) || grace < 0 || grace > 365)
    return { problem: 'A grace period is 0 to 365 days.' };
  const reason = (f.reason ?? '').trim();
  if (reason.length < 10 || reason.length > 300)
    return { problem: 'Give a reason (10 to 300 characters).' };
  return { id, sponsor, name, values, starts, ends, grace, reason };
}

/** Read the deal form: values in fields `value_<allowance>` (blank leaves one out). */
export function readDeal(f: Record<string, string>): DealDraft | { problem: string } {
  const common = readDealCommon(f);
  if ('problem' in common) return common;
  const ids = (f.organisations ?? '').split(/[\s,]+/).filter(Boolean);
  if (ids.length === 0 || ids.length > 500)
    return { problem: 'Give 1 to 500 school or club ids, one per line.' };
  const bad = ids.find((x) => !UUID.test(x));
  if (bad) return { problem: `Not an organisation id: ${bad.slice(0, 40)}` };
  const orgs = [...new Set(ids.map((x) => x.toLowerCase()))];
  return { ...common, orgs };
}

// --- Deals by a rule (AL-e2, AL-15; migration 0560) ---------------------------------------------
export interface DealRule {
  kind?: 'school' | 'club';
  quintiles?: number[];
  province?: string;
  district?: string;
}
export interface DealRuleDraft extends Omit<DealDraft, 'orgs'> {
  rule: DealRule;
  upTo: number;
}

/**
 * Read the rule form: `rule_kind` (school, club or blank), `rule_q1` to `rule_q5` ticked,
 * `rule_province`, `rule_district` and `rule_up_to`, with the deal's other fields.
 */
export function readDealRule(f: Record<string, string>): DealRuleDraft | { problem: string } {
  const common = readDealCommon(f);
  if ('problem' in common) return common;
  const rule: DealRule = {};
  const kind = (f.rule_kind ?? '').trim();
  if (kind === 'school' || kind === 'club') rule.kind = kind;
  else if (kind !== '') return { problem: 'The kind is schools or clubs.' };
  const quintiles = [1, 2, 3, 4, 5].filter((q) => f[`rule_q${q}`] === 'yes');
  if (quintiles.length > 0) {
    if (rule.kind === 'club') return { problem: 'Quintiles are for schools.' };
    rule.quintiles = quintiles;
  }
  const province = (f.rule_province ?? '').trim();
  const district = (f.rule_district ?? '').trim();
  if (province !== '') {
    if (!(PROVINCES as readonly string[]).includes(province))
      return { problem: 'Choose the province.' };
    rule.province = province;
  }
  if (district !== '') {
    if (!rule.province) return { problem: 'A district needs its province.' };
    if (district.length < 2 || district.length > 60)
      return { problem: 'Name the district (2 to 60 characters).' };
    rule.district = district;
  }
  if (Object.keys(rule).length === 0)
    return { problem: 'Give the rule a kind, quintiles, a province or a district.' };
  const upTo = Number((f.rule_up_to ?? '').trim());
  if (!Number.isInteger(upTo) || upTo < 1 || upTo > 500)
    return { problem: 'A rule picks 1 to 500 schools or clubs.' };
  return { ...common, rule, upTo };
}

/** A rule in words: "Quintile 1, 2 and 3 schools in Vhembe, Limpopo, up to 20". */
export function ruleWords(rule: DealRule, upTo: number): string {
  const list = (xs: number[]) =>
    xs.length === 1 ? `${xs[0]}` : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
  const who =
    rule.kind === 'club'
      ? 'clubs'
      : rule.kind === 'school' || rule.quintiles
        ? 'schools'
        : 'schools and clubs';
  const q = rule.quintiles ? `Quintile ${list(rule.quintiles)} ` : '';
  const where = rule.district
    ? ` in ${rule.district}, ${rule.province}`
    : rule.province
      ? ` in ${rule.province}`
      : '';
  const text = `${q}${who}${where}, up to ${upTo}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A deal's values in words, in the register's order. */
export function dealValuesWords(values: Record<string, number>): string {
  return ALLOWANCE_LIMITS.filter((l) => values[l] !== undefined)
    .map((l) => `${ALLOWANCE_WORDS[l]}: ${values[l]}`)
    .join('; ');
}

// --- The package level (AL-b2, AL-5 to AL-7; migrations 0558, 0559) ----------------------------
export interface PackageValueDraft {
  pkg: string;
  limit: AllowanceLimit;
  value: number;
  starts: string | null;
  ends: string | null;
  grace: number;
  reason: string;
}

/** Read the package value form, checked; or the first problem in plain words. */
export function readPackageValue(
  f: Record<string, string>
): PackageValueDraft | { problem: string } {
  const pkg = (f.package ?? '').trim();
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(pkg)) return { problem: 'Choose a package.' };
  const limit = f.limit ?? '';
  if (!isAllowanceLimit(limit)) return { problem: 'Choose one of the six allowances.' };
  const text = (f.value ?? '').trim();
  if (!/^\d+$/.test(text)) return { problem: 'Give a whole number.' };
  const value = Number(text);
  const l = LIMIT_BY_ID.get(limit);
  if (l && (value < l.floor || value > l.ceiling))
    return { problem: `The value must be from ${l.floor} to ${l.ceiling}.` };
  const starts = (f.starts ?? '').trim() || null;
  const ends = (f.ends ?? '').trim() || null;
  if ((starts && !DATE.test(starts)) || (ends && !DATE.test(ends)))
    return { problem: 'Give dates as yyyy-mm-dd.' };
  if (starts && ends && starts > ends) return { problem: 'The end date comes after the start.' };
  const graceText = (f.grace ?? '').trim();
  const grace = graceText === '' ? 30 : Number(graceText);
  if (!Number.isInteger(grace) || grace < 0 || grace > 365)
    return { problem: 'A grace period is 0 to 365 days.' };
  const reason = (f.reason ?? '').trim();
  if (reason.length < 10 || reason.length > 300)
    return { problem: 'Give a reason (10 to 300 characters).' };
  return { pkg, limit, value, starts, ends, grace, reason };
}
