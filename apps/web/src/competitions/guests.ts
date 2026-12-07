// Guest teams (event builder spec EV-10 to EV-12; migrations 0103, 0104): the organiser's
// registration settings (blocks registration v2, categories and consents) as a small form, and the
// coach's registration form, sending exactly the fields the event asks. The checks here mirror
// the block schemas in packages/events (a unit test runs every result through them) without
// shipping the schema library to phones; the database and the certificate service check again.

export const GUEST_FIELDS = [
  'team_name',
  'member_names',
  'birth_year',
  'school',
  'province',
  'coach_name',
  'coach_email',
  'robot_name'
] as const;
export type GuestField = (typeof GUEST_FIELDS)[number];
export const CATEGORY_IDS = [
  'junior',
  'senior',
  'open',
  'primary',
  'secondary',
  'under_twelve',
  'under_fifteen',
  'under_nineteen'
] as const;
export const CONSENT_KINDS = [
  'take_part',
  'media_organiser',
  'media_outside_body',
  'results_public',
  'names_to_outside_body'
] as const;
export const PROVINCES = ['EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC'] as const;

export interface Range {
  id: string;
  from: number;
  to: number;
}

/** The organiser's form. */
export interface GuestSetup {
  guestTeams: boolean;
  platformTeams: boolean;
  teamMin: number;
  teamMax: number;
  fields: string[];
  deadlineDays: number;
  maxTeams: number;
  approval: boolean;
  /** 'none' leaves the categories block out. */
  by: 'none' | 'birth_year' | 'age';
  ranges: Range[];
  consents: string[];
  wording: number;
  year: number;
}

export const emptySetup = (year: number): GuestSetup => ({
  guestTeams: true,
  platformTeams: false,
  teamMin: 1,
  teamMax: 4,
  fields: ['team_name', 'member_names', 'birth_year', 'coach_name', 'coach_email'],
  deadlineDays: 0,
  maxTeams: 40,
  approval: true,
  by: 'none',
  ranges: [],
  consents: ['take_part'],
  wording: 1,
  year
});

const int = (n: unknown, min: number, max: number) =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max;
const ordered = <T extends string>(all: readonly T[], picked: string[]) =>
  all.filter((x) => picked.includes(x));

/** What is wrong with the organiser's form, as i18n keys (each once). */
export function setupProblems(s: GuestSetup): string[] {
  const out = new Set<string>();
  if (!int(s.year, 2020, 2100)) out.add('guest_bad_year');
  if (!int(s.teamMin, 1, 8) || !int(s.teamMax, 1, 8) || s.teamMin > s.teamMax)
    out.add('guest_bad_size');
  if (!s.fields.includes('team_name')) out.add('guest_needs_team_name');
  if (s.guestTeams && !(s.fields.includes('coach_name') && s.fields.includes('coach_email')))
    out.add('guest_needs_coach');
  if (!s.guestTeams && !s.platformTeams) out.add('guest_needs_who');
  if (!int(s.deadlineDays, 0, 60)) out.add('guest_bad_deadline');
  if (!int(s.maxTeams, 2, 500)) out.add('guest_bad_max');
  if (!s.consents.includes('take_part')) out.add('guest_needs_take_part');
  if (!int(s.wording, 1, 999)) out.add('guest_bad_wording');
  if (s.by !== 'none') {
    const r = s.ranges;
    const lo = s.by === 'age' ? 3 : 1900;
    const hi = s.by === 'age' ? 99 : 2100;
    if (r.length < 1 || r.length > 8) out.add('guest_bad_ranges');
    if (new Set(r.map((x) => x.id)).size !== r.length) out.add('guest_bad_ranges');
    for (const x of r)
      if (
        !(CATEGORY_IDS as readonly string[]).includes(x.id) ||
        !int(x.from, lo, hi) ||
        !int(x.to, lo, hi) ||
        x.from > x.to
      )
        out.add('guest_bad_ranges');
    if (r.some((a, i) => r.some((b, j) => i !== j && !(a.to < b.from || b.to < a.from))))
      out.add('guest_ranges_overlap');
    if (!s.fields.includes('birth_year')) out.add('guest_needs_birth_year');
  }
  return [...out];
}

/** The event settings to store (set_event_settings): only the three entry blocks. */
export function setupSettings(s: GuestSetup): Record<string, unknown> {
  const settings: Record<string, unknown> = {
    registration: {
      platform_teams: s.platformTeams,
      guest_teams: s.guestTeams,
      team_min: s.teamMin,
      team_max: s.teamMax,
      fields: ordered(GUEST_FIELDS, s.fields),
      coach_min_age: 18,
      deadline_days: s.deadlineDays,
      max_teams: s.maxTeams,
      approval: s.approval
    },
    consents: {
      kinds: ordered(CONSENT_KINDS, s.consents),
      wording_version: s.wording,
      parent_for_children: true
    }
  };
  if (s.by !== 'none')
    settings['categories'] = {
      by: s.by,
      ranges: s.ranges.map((r) => ({ id: r.id, from: r.from, to: r.to }))
    };
  return settings;
}

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const strings = (v: unknown) =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
const num = (v: unknown, d: number) => (typeof v === 'number' ? v : d);

/** The form from stored settings (event_setup), or a fresh one. */
export function setupFrom(settings: unknown, year: number | null, fallbackYear: number) {
  const s = rec(settings);
  const fresh = emptySetup(year ?? fallbackYear);
  if (!('registration' in s)) return fresh;
  const reg = rec(s['registration']);
  const cat = rec(s['categories']);
  const con = rec(s['consents']);
  const by = cat['by'] === 'age' || cat['by'] === 'birth_year' ? cat['by'] : 'none';
  return {
    guestTeams: reg['guest_teams'] === true,
    platformTeams: reg['platform_teams'] === true,
    teamMin: num(reg['team_min'], fresh.teamMin),
    teamMax: num(reg['team_max'], fresh.teamMax),
    fields: strings(reg['fields']),
    deadlineDays: num(reg['deadline_days'], 0),
    maxTeams: num(reg['max_teams'], fresh.maxTeams),
    approval: reg['approval'] !== false,
    by,
    ranges: Array.isArray(cat['ranges'])
      ? cat['ranges'].map((r) => {
          const x = rec(r);
          return { id: String(x['id']), from: num(x['from'], 0), to: num(x['to'], 0) };
        })
      : [],
    consents: strings(con['kinds']),
    wording: num(con['wording_version'], 1),
    year: year ?? fallbackYear
  } satisfies GuestSetup;
}

/** The registration link a coach opens (the code is in the hash, so it isn't in server logs). */
export const registerLink = (origin: string, code: string) => `${origin}/events/register/#${code}`;
export const cleanCode = (raw: string): string | null => {
  const c = raw.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-Z2-9]{10}$/.test(c) ? c : null;
};

/** The coach's form. */
export interface TeamForm {
  name: string;
  school: string;
  province: string;
  robotName: string;
  coachName: string;
  /** Gender is always asked, female or male (EV-f part 3; migration 0114). */
  members: { name: string; birthYear: string; gender: '' | 'female' | 'male' }[];
  adult: boolean;
}
export const emptyTeam = (size: number): TeamForm => ({
  name: '',
  school: '',
  province: '',
  robotName: '',
  coachName: '',
  members: Array.from({ length: Math.max(1, size) }, () => ({
    name: '',
    birthYear: '',
    gender: '' as const
  })),
  adult: false
});

const LABEL = /^[\p{L}\p{N}][\p{L}\p{N} '’.&-]{1,79}$/u;
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ');
const label = (s: string, max: number) => {
  const v = tidy(s);
  return v.length <= max && LABEL.test(v);
};
/** The certificate service's name rule (apps/cert cleanName). */
const fullName = (s: string) =>
  /^[\p{L}\p{M}][\p{L}\p{M} '’.-]{1,79}$/u.test(tidy(s.normalize('NFC')));

/** The registration settings a coach sees (guest_event). */
export interface AskedRegistration {
  fields: string[];
  team_min: number;
  team_max: number;
}

/** What is wrong with the coach's form, as i18n keys. */
export function teamProblems(f: TeamForm, asked: AskedRegistration, year: number): string[] {
  const has = (k: GuestField) => asked.fields.includes(k);
  const out = new Set<string>();
  if (!f.adult) out.add('guest_coach_adult');
  if (!label(f.name, 30)) out.add('guest_team_name_bad');
  if (has('school') && !label(f.school, 80)) out.add('guest_school_bad');
  if (has('robot_name') && !label(f.robotName, 30)) out.add('guest_robot_bad');
  if (has('province') && !(PROVINCES as readonly string[]).includes(f.province))
    out.add('guest_province_bad');
  if (has('coach_name') && !fullName(f.coachName)) out.add('guest_coach_name_bad');
  if (f.members.length < asked.team_min || f.members.length > Math.min(asked.team_max, 8))
    out.add('guest_bad_size');
  for (const m of f.members) {
    if (has('member_names') && !fullName(m.name)) out.add('guest_member_name_bad');
    if (m.gender !== 'female' && m.gender !== 'male') out.add('guest_member_gender_bad');
    if (has('birth_year')) {
      const y = Number(m.birthYear);
      if (!Number.isInteger(y) || y < year - 99 || y > year - 3) out.add('guest_member_year_bad');
    }
  }
  return [...out];
}

/** The body for /cert/guest-team: exactly the fields asked, nothing more (EV-10). */
export function teamBody(code: string, f: TeamForm, asked: AskedRegistration) {
  const has = (k: GuestField) => asked.fields.includes(k);
  const team: Record<string, string> = { name: tidy(f.name) };
  if (has('school')) team['school'] = tidy(f.school);
  if (has('province')) team['province'] = f.province;
  if (has('robot_name')) team['robot_name'] = tidy(f.robotName);
  return {
    code,
    adult: f.adult,
    team,
    ...(has('coach_name') ? { coach_name: tidy(f.coachName) } : {}),
    members: f.members.map((m) => ({
      ...(has('member_names') ? { name: tidy(m.name) } : {}),
      ...(has('birth_year') ? { birth_year: Number(m.birthYear) } : {}),
      gender: m.gender
    }))
  };
}

/** A guest member as the coach sees them (guest_team_members): never a name. */
export interface GuestMember {
  id: string;
  seat: number;
  birth_year: number | null;
  child: boolean;
  consents: string[];
  /** The consents the event asks, in its order. */
  needed: string[];
}

/** The consents a member still needs, in the event's order. */
export const consentsMissing = (m: GuestMember) => m.needed.filter((k) => !m.consents.includes(k));
