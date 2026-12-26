// Growth engine GE-a1 (docs/specs/growth-engine.md GE-1, GE-2, GE-4, GE-5; migration 0476): labels
// for drafts, the story fields and the claims list, and the form reader for a draft's sources.

export const DRAFT_KINDS = {
  proposal: 'Proposal',
  letter: 'Letter',
  newsletter: 'Newsletter issue',
  social: 'Social post',
  event_followup: 'Event follow-up'
} as const;
export type DraftKind = keyof typeof DRAFT_KINDS;
export const isDraftKind = (v: unknown): v is DraftKind =>
  typeof v === 'string' && Object.hasOwn(DRAFT_KINDS, v);

/** The story's five fields (GE-1), in the order they are read. */
export const STORY_FIELDS = {
  problem: 'The problem',
  who_we_serve: 'Who we serve',
  how_we_do_it: 'How we do it',
  proof: 'Proof',
  the_ask: 'The ask'
} as const;
export type StoryField = keyof typeof STORY_FIELDS;

/** The drafting switches (GE-2) and the drafts each one covers. */
export const SWITCHES = {
  funders_ai: 'Proposals and letters (funders_ai)',
  newsletter_ai: 'Newsletter issues and event follow-ups (newsletter_ai)',
  social_ai: 'Social posts (social_ai)'
} as const;

/** The switch that covers a kind of draft (as the database's ge_switch_for). */
export const switchFor = (kind: DraftKind): keyof typeof SWITCHES =>
  kind === 'proposal' || kind === 'letter'
    ? 'funders_ai'
    : kind === 'social'
      ? 'social_ai'
      : 'newsletter_ai';

/** Why the helper service gave no draft (GE-a2). */
export const AI_REASONS: Record<string, string> = {
  off: 'AI drafting is switched off for this kind.',
  month_cap: 'AI drafting has reached this month’s cap.',
  budget: 'The AI helper has reached this month’s budget.',
  refused: 'The AI would not write this one.',
  blocked: 'The AI’s reply was not a usable draft or failed the safety checks.',
  three_posts: 'This issue already has three posts.',
  not_allowed: 'Your role can’t draft this kind.',
  unavailable: 'The AI helper did not answer. Try again later.'
};

export const CLAIM_STATUS = {
  built: 'Built',
  in_development: 'In development',
  planned: 'Planned'
} as const;

/** Which kinds a person may write: proposals and letters for fundraising, the rest communications. */
export function kindsFor(roles: readonly string[]): DraftKind[] {
  const all = roles.includes('owner') || roles.includes('super_admin');
  return (Object.keys(DRAFT_KINDS) as DraftKind[]).filter((k) =>
    all
      ? true
      : k === 'proposal' || k === 'letter'
        ? roles.includes('fundraising')
        : roles.includes('communications')
  );
}

export interface Source {
  fact: string;
  source: string;
}

/**
 * The sources box: one per line, "fact | where it comes from". Empty lines are skipped; a line
 * without both halves is returned in `bad` so the page can say which.
 */
export function parseSources(text: string): { sources: Source[]; bad: string[] } {
  const sources: Source[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const at = line.indexOf('|');
    const fact = at < 0 ? '' : line.slice(0, at).trim();
    const source = at < 0 ? '' : line.slice(at + 1).trim();
    if (fact && source) sources.push({ fact: fact.slice(0, 2000), source: source.slice(0, 300) });
    else bad.push(line);
  }
  return { sources, bad };
}

export const sourcesText = (sources: readonly Source[]): string =>
  sources.map((s) => `${s.fact} | ${s.source}`).join('\n');

/** Testimonials (GE-13, migration 0500): who may give one (adults only) and where it may go. */
export const TESTIMONIAL_ROLES: readonly (readonly [string, string])[] = [
  ['teacher', 'Teacher'],
  ['principal', 'Principal'],
  ['coach', 'Coach'],
  ['parent', 'Parent'],
  ['funder', 'Funder']
];
export const TESTIMONIAL_USES: readonly (readonly [string, string])[] = [
  ['website', 'Website'],
  ['proposals', 'Proposals and letters'],
  ['newsletters', 'Newsletters and event follow-ups'],
  ['social', 'Social media']
];

/** The source line a draft uses for a testimonial: one line, "quote — credit | testimonial:id". */
export const testimonialSourceLine = (quote: string, credit: string, source: string): string =>
  `${quote.replace(/\s*[|\r\n]+\s*/g, ' ').trim()} — ${credit.replace(/[|\r\n]+/g, ' ')} | ${source}`;

export interface TestimonialArgs {
  p_name: string;
  p_role: string;
  p_organisation: string | null;
  p_quote: string;
  p_show_name: boolean;
  p_show_role: boolean;
  p_show_organisation: boolean;
  p_uses: string[];
  p_consent_version: string;
  p_consent_on: string;
  p_consent_how: string;
  p_no_child: boolean;
}

/** Reads the Record a testimonial form; the database checks it again. */
export function readTestimonial(form: FormData): { args: TestimonialArgs } | { error: string } {
  const text = (k: string) => String(form.get(k) ?? '').trim();
  const role = text('role');
  if (!TESTIMONIAL_ROLES.some(([k]) => k === role)) return { error: 'Choose their role.' };
  const uses = form
    .getAll('uses')
    .map(String)
    .filter((u) => TESTIMONIAL_USES.some(([k]) => k === u));
  if (uses.length === 0) return { error: 'Tick where they agreed it may be used.' };
  if (form.get('no_child') === null)
    return { error: 'Testimonials never quote, name or picture a child: tick to confirm.' };
  const organisation = text('organisation') || null;
  if (form.get('show_organisation') !== null && !organisation)
    return { error: 'Type the organisation to show it.' };
  const consentOn = text('consent_on');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(consentOn)) return { error: 'Give the date consent was given.' };
  return {
    args: {
      p_name: text('name'),
      p_role: role,
      p_organisation: organisation,
      p_quote: text('quote'),
      p_show_name: form.get('show_name') !== null,
      p_show_role: form.get('show_role') !== null,
      p_show_organisation: form.get('show_organisation') !== null,
      p_uses: uses,
      p_consent_version: text('consent_version') || '1.0',
      p_consent_on: consentOn,
      p_consent_how: ['email', 'form', 'paper'].includes(text('consent_how'))
        ? text('consent_how')
        : 'email',
      p_no_child: true
    }
  };
}
