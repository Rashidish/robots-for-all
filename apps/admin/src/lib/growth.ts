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

/** Testimonials (GE-13; migration 0506): where a quote may be used, as the person consented. */
export const TESTIMONIAL_USES = {
  website: 'Our website',
  proposals: 'Proposals and letters',
  newsletter: 'The newsletter',
  social: 'Social media'
} as const;
export type TestimonialUse = keyof typeof TESTIMONIAL_USES;

/** Adults only: never a learner (GE-13). */
export const GIVER_KINDS = {
  teacher: 'Teacher',
  principal: 'Principal',
  coach: 'Coach',
  parent: 'Parent',
  funder: 'Funder'
} as const;

/** The wording in lawyer review §3.18, until the lawyer's own wording replaces it. */
export const CONSENT_WORDING =
  'I agree that Robots For All may use this quote, with my name, role and organisation as I have chosen, on its website, proposals, newsletters and social media. I can withdraw at any time at privacy@robotsforall.org.za and it will be removed within 7 days.';

/** The uses ticked on the form, known ones only, each once. */
export const parseUses = (values: readonly unknown[]): TestimonialUse[] => [
  ...new Set(
    values.filter(
      (v): v is TestimonialUse => typeof v === 'string' && Object.hasOwn(TESTIMONIAL_USES, v)
    )
  )
];

/**
 * A quote as it goes into a draft: the quote in marks and, on its own line, the attribution the
 * person chose. Withdrawing the quote (ge_testimonial_withdraw) takes out exactly this.
 */
export const quoteBlock = (quote: string, attribution: string): string =>
  attribution ? `“${quote}”\n— ${attribution}` : `“${quote}”`;
