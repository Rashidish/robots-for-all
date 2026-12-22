// Partners and funders register (docs/specs/funders-register.md, FR-a; migration 0355): the
// labels, the views the register page filters (FR-26), the form readers and the CSV export.
// The database works out the score and enforces every rule; this file only shapes the page.

export const KINDS = {
  corporate_csi: 'Corporate CSI',
  foundation_trust: 'Private foundation or trust',
  government: 'Government or statutory',
  international: 'International funder',
  university: 'University or research partner',
  nonprofit: 'Fellow non-profit',
  in_kind: 'In-kind partner'
} as const;
export type Kind = keyof typeof KINDS;

export const GIVES = {
  grants: 'Grants',
  sponsorship: 'Sponsorship',
  in_kind: 'In-kind goods',
  volunteers: 'Volunteers',
  distribution: 'Distribution to schools',
  endorsement: 'Endorsement'
} as const;

export const REGIONS = {
  EC: 'Eastern Cape',
  FS: 'Free State',
  GP: 'Gauteng',
  KZN: 'KwaZulu-Natal',
  LP: 'Limpopo',
  MP: 'Mpumalanga',
  NC: 'Northern Cape',
  NW: 'North West',
  WC: 'Western Cape',
  national: 'National',
  africa: 'Africa',
  global: 'Global'
} as const;

export const NEEDS = {
  pbo_18a: 'PBO and section 18A',
  npo: 'NPO number',
  bbbee: 'B-BBEE certificate',
  audited: 'Audited statements'
} as const;

export const STAGES = {
  to_check: 'To check',
  researched: 'Researched',
  contacted: 'Contacted',
  meeting: 'Meeting',
  proposal_sent: 'Proposal sent',
  funded: 'Funded',
  reporting: 'Reporting',
  renewal: 'Renewal',
  declined: 'Declined'
} as const;
export type Stage = keyof typeof STAGES;

export const OPPORTUNITY_STATUS = {
  open: 'Open',
  closed: 'Closed',
  applied: 'Applied',
  won: 'Won',
  lost: 'Lost'
} as const;

export const ACTIVITY_KINDS = {
  email_sent: 'Email sent',
  meeting: 'Meeting',
  proposal_sent: 'Proposal sent',
  report_due: 'Report due',
  decision: 'Decision',
  note: 'Note'
} as const;

/** The register's views (FR-26). */
export const VIEWS = {
  all: 'All',
  month: 'This month',
  pipeline: 'Pipeline board',
  reports: 'Reports due',
  ready: 'Ready now',
  later: 'After registration'
} as const;
export type View = keyof typeof VIEWS;
export const isView = (v: unknown): v is View => typeof v === 'string' && v in VIEWS;

export interface FunderRow {
  id: string;
  name: string;
  website: string | null;
  domain: string | null;
  kind: Kind | null;
  gives: string[];
  fit_tags: string[];
  regions: string[];
  needs: string[];
  stage: Stage;
  declined_reason: string | null;
  try_again_on: string | null;
  card: 'to_check' | 'kept' | 'rejected' | 'snoozed';
  card_reason: string | null;
  fit: number;
  size: number;
  likelihood: number;
  score: number;
  ready: boolean;
  next_deadline: string | null;
  report_due: string | null;
  sources: number;
  found: string | null;
}

export interface Filters {
  kind?: string;
  tag?: string;
  region?: string;
}

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** The rows for a view and the theme filters (kind, fit tag, region; national counts everywhere). */
export function viewRows(
  rows: readonly FunderRow[],
  view: View,
  f: Filters,
  today: string
): FunderRow[] {
  const in30 = addDays(today, 30);
  return rows.filter((r) => {
    if (f.kind && r.kind !== f.kind) return false;
    if (f.tag && !r.fit_tags.includes(f.tag)) return false;
    if (
      f.region &&
      !r.regions.includes(f.region) &&
      !(/^[A-Z]{2,3}$/.test(f.region) && r.regions.includes('national'))
    )
      return false;
    switch (view) {
      case 'month':
        return r.next_deadline !== null && r.next_deadline >= today && r.next_deadline <= in30;
      case 'reports':
        return r.report_due !== null;
      case 'ready':
        return r.ready;
      case 'later':
        return !r.ready;
      default:
        return true;
    }
  });
}

/** "This month" sorted by deadline, "Reports due" by report date; others keep the score order. */
export function sortForView(rows: FunderRow[], view: View): FunderRow[] {
  if (view === 'month')
    return [...rows].sort((a, b) => (a.next_deadline ?? '').localeCompare(b.next_deadline ?? ''));
  if (view === 'reports')
    return [...rows].sort((a, b) => (a.report_due ?? '').localeCompare(b.report_due ?? ''));
  return rows;
}

/** The pipeline board: kept organisations under each stage after To check, in stage order. */
export function byStage(rows: readonly FunderRow[]): { stage: Stage; rows: FunderRow[] }[] {
  return (Object.keys(STAGES) as Stage[])
    .filter((s) => s !== 'to_check')
    .map((stage) => ({ stage, rows: rows.filter((r) => r.stage === stage) }));
}

/** A website typed without its scheme gets https://; blank stays empty. */
export function website(v: string): string {
  const s = v.trim();
  if (!s) return '';
  return /^https?:\/\//i.test(s) ? s : `https://${s}`;
}

/** Whole rand from a form field ("R 500 000", "500000"); blank or not a number is empty. */
export function rand(v: string): string {
  const s = v.replace(/[Rr\s,]/g, '');
  return /^\d{1,10}$/.test(s) ? String(Number(s)) : '';
}

export const formatRand = (n: number | null | undefined): string =>
  n === null || n === undefined ? '' : `R ${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;

/** The organisation form's fields as the database's save expects them. */
export function organisationFromForm(form: FormData): Record<string, unknown> {
  const all = (k: string) => form.getAll(k).map(String);
  const part = (k: string) => {
    const v = String(form.get(k) ?? '');
    return /^[1-5]$/.test(v) ? v : '';
  };
  return {
    name: String(form.get('name') ?? '').trim(),
    website: website(String(form.get('website') ?? '')),
    kind: String(form.get('kind') ?? ''),
    gives: all('gives').filter((g) => g in GIVES),
    fit_tags: all('fit_tags'),
    regions: all('regions').filter((g) => g in REGIONS),
    needs: all('needs').filter((g) => g in NEEDS),
    how_to_apply: String(form.get('how_to_apply') ?? ''),
    gives_to_similar: form.get('gives_to_similar') === 'on',
    fit_set: part('fit_set'),
    size_set: part('size_set'),
    likelihood_set: part('likelihood_set')
  };
}

/** A CSV cell, quoted when needed; a leading = + - @ is escaped so a spreadsheet won't run it. */
const cell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** FR-26: the rows on screen as CSV for the owner, with labels rather than codes. */
export function fundersCsv(rows: readonly FunderRow[], tags: Record<string, string>): string {
  const head = [
    'Name',
    'Website',
    'Kind',
    'Gives',
    'Fit tags',
    'Where',
    'Stage',
    'Score',
    'Fit',
    'Size',
    'Likelihood',
    'Ready now',
    'Next deadline',
    'Report due',
    'Source'
  ];
  const lines = rows.map((r) =>
    [
      r.name,
      r.website ?? '',
      r.kind ? KINDS[r.kind] : '',
      r.gives.map((g) => GIVES[g as keyof typeof GIVES] ?? g).join('; '),
      r.fit_tags.map((g) => tags[g] ?? g).join('; '),
      r.regions.map((g) => REGIONS[g as keyof typeof REGIONS] ?? g).join('; '),
      STAGES[r.stage],
      String(r.score),
      String(r.fit),
      String(r.size),
      String(r.likelihood),
      r.ready ? 'yes' : 'no',
      r.next_deadline ?? '',
      r.report_due ?? '',
      r.found ?? ''
    ]
      .map(cell)
      .join(',')
  );
  return `${[head.join(','), ...lines].join('\r\n')}\r\n`;
}

/** Today in South Africa, as YYYY-MM-DD. */
export const todaySA = (now = new Date()): string =>
  new Date(now.getTime() + 2 * 3600_000).toISOString().slice(0, 10);

// --- Templates and the facts library (FR-23, FR-24; migration 0378) -------------------------

export const TEMPLATE_KINDS = {
  letter: 'Letter',
  proposal: 'Proposal',
  report: 'Report'
} as const;
export type TemplateKind = keyof typeof TEMPLATE_KINDS;

/** The live counts' fields, filled in from impact reporting (hidden under the minimum group). */
export const LIVE_FIELDS = {
  learners_enrolled: 'Learners enrolled',
  schools_and_clubs: 'Schools and clubs',
  lessons_taught: 'Lessons taught',
  answer_sheets: 'Answer sheets returned',
  badges_awarded: 'Badges earned',
  period: 'The period the counts cover'
} as const;

/** The fields filled in from the organisation and the call the letter is about. */
export const RECORD_FIELDS = {
  organisation: "The organisation's name",
  opportunity: "The funding call's title",
  deadline: "The call's deadline",
  amount: "The call's amount",
  contact_role: 'The first contact role (for example CSI manager)',
  today: "Today's date"
} as const;

/**
 * Fills {{field}} in a template (simple fields only, no AI). A live count hidden because the group
 * is too small reads "(too few to show)"; an unknown or empty field stays marked so a person
 * notices it before sending.
 */
export function mergeTemplate(
  body: string,
  fields: Readonly<Record<string, string | number | null | undefined>>
): { text: string; missing: string[] } {
  const missing = new Set<string>();
  const text = body.replace(/\{\{\s*([a-z]+(?:_[a-z]+)*)\s*\}\}/g, (_m, key: string) => {
    const v = fields[key];
    if (v === null && key in LIVE_FIELDS) return '(too few to show)';
    if (v === undefined || v === null || v === '') {
      missing.add(key);
      return `[${key}]`;
    }
    return typeof v === 'number' ? v.toLocaleString('en-ZA') : v;
  });
  return { text, missing: [...missing] };
}
