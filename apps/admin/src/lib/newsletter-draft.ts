// "Draft from this month" (newsletter NL-c1, NL-5, NL-6): the month's facts (migration 0138) as
// plain lines for the issue editor (src/lib/newsletter.ts), both editions. Facts only, no AI: the
// writer changes the words, saves, and someone else approves. Results come from the leaderboard
// with its own naming rules: a hidden nickname is empty there, written as "Learner from <school>".

export interface Facts {
  month: string;
  lessons: string[];
  competitions: { name: string; opens_at: string; closes_at: string; official: boolean }[];
  results: {
    competition: string;
    places: {
      bracket: string;
      place: number;
      kind: 'team' | 'learner' | 'adult';
      name: string | null;
      organisation: string | null;
    }[];
  }[];
}
export interface SiteLesson {
  id: string;
  title: string;
  phase: number;
  grades: number[];
}
export interface Draft {
  adultTitle: string;
  adultBody: string;
  childTitle: string;
  childBody: string;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December'
];
const ORDINAL = ['', '1st', '2nd', '3rd'];
/** Editor lines split on "|", so a name may not carry one. */
const clean = (s: string) => s.replace(/[|\s]+/g, ' ').trim();
const day = (iso: string) => {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]?.slice(0, 3) ?? ''}`;
};
const grades = (g: number[]) =>
  g.length === 0
    ? ''
    : `Grade${g.length > 1 ? 's' : ''} ${g.map((n) => (n === 0 ? 'R' : String(n))).join('–')}`;

/** Who placed, as the leaderboard names them. */
export function placeName(p: Facts['results'][number]['places'][number]): string {
  if (p.name) return clean(p.name) + (p.organisation ? `, ${clean(p.organisation)}` : '');
  const from = p.organisation ? ` from ${clean(p.organisation)}` : '';
  return p.kind === 'adult' ? `An adult${from}` : `Learner${from}`;
}

/** The draft for one month. `impact` says whether the public /impact/ page has figures. */
export function draftFromFacts(facts: Facts, lessons: SiteLesson[], impact: boolean): Draft {
  const [year, m] = facts.month.split('-');
  const monthName = `${MONTHS[Number(m) - 1] ?? ''} ${year ?? ''}`.trim();
  const byId = new Map(lessons.map((l) => [l.id, l]));
  const newLessons = facts.lessons.map((id) => byId.get(id)).filter((l): l is SiteLesson => !!l);
  const adult: string[] = [];
  const child: string[] = [];

  if (newLessons.length) {
    adult.push('# New lessons');
    child.push('# New things to build');
    for (const l of newLessons) {
      adult.push(`- ${clean(l.title)} | ${grades(l.grades)} | /lessons/${l.id}/`);
      child.push(`- ${clean(l.title)} | | /lessons/${l.id}/`);
    }
    adult.push('');
    child.push('');
  }
  if (facts.competitions.length) {
    adult.push('# Competitions');
    child.push('# Competitions');
    for (const c of facts.competitions) {
      const when = `${day(c.opens_at)} to ${day(c.closes_at)}`;
      adult.push(`- ${clean(c.name)} | ${c.official ? 'Official, ' : ''}${when} | /competitions/`);
      child.push(`- ${clean(c.name)} | ${when} | /competitions/`);
    }
    adult.push('');
    child.push('');
  }
  const results = facts.results.filter((r) => r.places.length > 0);
  if (results.length) {
    adult.push('# Results');
    child.push('# Well done!');
    for (const r of results) {
      adult.push(`${clean(r.competition)}:`, '');
      child.push(`${clean(r.competition)}:`, '');
      const brackets = new Set(r.places.map((p) => p.bracket));
      for (const p of r.places) {
        const label = `${ORDINAL[p.place] ?? p.place}${brackets.size > 1 ? ` (Grades ${p.bracket})` : ''}`;
        adult.push(`- ${label} | ${placeName(p)}`);
        child.push(`- ${label} | ${placeName(p)}`);
      }
      adult.push('');
      child.push('');
    }
  }
  if (impact) adult.push('[See what we did together](/impact/)', '');
  if (adult.length === 0) adult.push('Nothing new from the site this month: write the news here.');
  if (child.length === 0) child.push('Write something for learners here.');
  return {
    adultTitle: `Robots For All news: ${monthName}`,
    adultBody: adult.join('\n').trim(),
    childTitle: `What's new in ${MONTHS[Number(m) - 1] ?? monthName}`,
    childBody: child.join('\n').trim()
  };
}

/**
 * NL-c2: what the helper service gets to write the openings: the month's name, lesson titles,
 * competition names and how many competitions have results. Never who placed (names, nicknames
 * or schools): those stay in the facts lines only.
 */
export function aiFacts(
  facts: Facts,
  lessons: SiteLesson[]
): { month: string; lessons: string[]; competitions: string[]; results: number } {
  const [year, m] = facts.month.split('-');
  const byId = new Map(lessons.map((l) => [l.id, l]));
  return {
    month: `${MONTHS[Number(m) - 1] ?? ''} ${year ?? ''}`.trim(),
    lessons: facts.lessons
      .map((id) => byId.get(id)?.title)
      .filter((t): t is string => !!t)
      .map(clean)
      .slice(0, 20),
    competitions: facts.competitions.map((c) => clean(c.name)).slice(0, 10),
    results: facts.results.length
  };
}

/** The draft with an AI opening as the first text line of each edition. */
export function withOpenings(d: Draft, o: { adult: string; child: string }): Draft {
  const add = (opening: string, body: string) =>
    [clean(opening), body].filter((s) => s.trim()).join('\n');
  return { ...d, adultBody: add(o.adult, d.adultBody), childBody: add(o.child, d.childBody) };
}

/** A fingerprint of both bodies, to tell on save whether anyone changed the AI wording. */
export async function wordingHash(adultBody: string, childBody: string): Promise<string> {
  const norm = (s: string) => s.replace(/\r\n/g, '\n').trim();
  const bytes = new TextEncoder().encode(`${norm(adultBody)}\u0000${norm(childBody)}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
