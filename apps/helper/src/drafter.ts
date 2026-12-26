// Growth engine GE-a2 (growth engine spec GE-3; private prompt drafter-v1): AI drafts of
// proposals, letters, newsletter issues, social posts and event follow-ups for the back office.
// The inputs come only from the database's allow-list (ge_draft_take: the approved story, the
// facts library, the live impact counts, the outcome packages and a funding call's public text);
// this file keeps only those keys and strips anything that looks like personal data before the
// call (acceptance 4). The reply is a title, the text and the sources of its facts; a person
// approves it after the claims check (GE-4, GE-5). Nothing is sent from here.

export const DRAFTER_VERSION = 'drafter-v1';

export const DRAFTER_PROMPT = `You draft writing for Robots For All, a free STEM and robotics learning platform in South Africa: learners from Grade R start with cardboard and one motor, then program robots with a micro:bit. Teachers, coaches and parents get ready-made lessons.

You are given the kind of draft and the only facts you may use: our story, the facts library, live impact counts, our outcome packages, for a proposal or letter the funding call, for a newsletter issue this month's lessons and competitions, for a social post the approved issue it is cut from, and for an event follow-up the event's name and dates. Write one draft of that kind:
- proposal: a short proposal to the funder for the call: the problem, who we serve, how we do it, proof, the ask, and how the call's money would be used. At most 600 words.
- letter: a first letter to the funder about the call. At most 250 words.
- newsletter: a monthly issue for teachers, parents and partners. At most 400 words.
- social: one short post for LinkedIn, plain and warm, at most 80 words, no hashtags beyond two. When an approved issue is given, cut the post from it and use only what it says.
- event_followup: a thank-you and results summary for an event's organiser and partners. At most 250 words. You are not given the places: say the results are on the event's results page.

Rules:
- Use only the facts given. Never invent a number, name, partner, funder, quote, date or result. Every number you use must come from the facts, and you list it in sources.
- A package marked not available, and anything the facts call planned or in development, must be described as planned.
- Never name a person, a child, a school or any partner or funder except the funder of the call.
- No links, no emoji, no prices.
- Plain South African English.
Reply with JSON only: {"title": "...", "body": "...", "sources": [{"fact": "the fact as used", "source": "where it comes from, e.g. Impact reporting, Story: proof, Facts library: Our mission, Funding call"}]}`;

const MAX_BODY = 8000;

const text = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() ? v.replace(/\s+/g, ' ').trim().slice(0, max) : null;
const count = (v: unknown): string | null =>
  typeof v === 'number' && Number.isFinite(v) ? String(v) : null;

const STORY: Record<string, string> = {
  problem: 'The problem',
  who_we_serve: 'Who we serve',
  how_we_do_it: 'How we do it',
  proof: 'Proof',
  the_ask: 'The ask'
};
const LIVE: Record<string, string> = {
  learners_enrolled: 'Learners enrolled',
  schools_and_clubs: 'Schools and clubs',
  lessons_taught: 'Lessons taught in the last 12 months',
  answer_sheets: 'Answer sheets returned in the last 12 months',
  badges_awarded: 'Badges earned in the last 12 months'
};
export const KINDS = ['proposal', 'letter', 'newsletter', 'social', 'event_followup'] as const;
export type DraftKind = (typeof KINDS)[number];
export const isKind = (v: unknown): v is DraftKind =>
  typeof v === 'string' && (KINDS as readonly string[]).includes(v);

const obj = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

/**
 * The database's inputs as the model's context: only the allow-listed keys, each value stripped
 * of anything that looks like an email, phone, ID number, link or a name after "my name is".
 */
export function inputsText(inputs: unknown, strip: (s: string) => string): string {
  const i = obj(inputs);
  const out: string[] = [];
  const kind = isKind(i['kind']) ? i['kind'] : 'newsletter';
  out.push(`Kind of draft: ${kind}`);
  const story = obj(i['story']);
  const storyLines = Object.entries(STORY)
    .map(([k, label]) => {
      const v = text(story[k], 2000);
      return v ? `- ${label}: ${strip(v)}` : null;
    })
    .filter((x): x is string => x !== null);
  out.push(`Our story:\n${storyLines.join('\n') || '- none approved yet'}`);
  const facts = Object.entries(obj(i['facts']))
    .slice(0, 40)
    .map(([label, v]) => {
      const l = text(label, 80);
      const value = text(v, 2000);
      return l && value ? `- ${strip(l)}: ${strip(value)}` : null;
    })
    .filter((x): x is string => x !== null);
  out.push(`Facts library:\n${facts.join('\n') || '- none'}`);
  const live = obj(i['live']);
  const liveLines = Object.entries(LIVE)
    .map(([k, label]) => {
      const v = count(live[k]);
      return v ? `- ${label}: ${v}` : null;
    })
    .filter((x): x is string => x !== null);
  out.push(`Impact reporting (live counts):\n${liveLines.join('\n') || '- none to show yet'}`);
  const packages = (Array.isArray(i['packages']) ? i['packages'] : [])
    .slice(0, 10)
    .map((p) => {
      const o = obj(p);
      const name = text(o['name'], 80);
      const outcome = text(o['outcome'], 400);
      const audience = text(o['audience'], 120);
      if (!name || !outcome) return null;
      const status = o['available'] === false ? ' (planned, not available yet)' : '';
      return `- ${strip(name)}${status}, for ${strip(audience ?? 'organisations')}: ${strip(outcome)}`;
    })
    .filter((x): x is string => x !== null);
  out.push(`Outcome packages:\n${packages.join('\n') || '- none'}`);
  if (kind === 'proposal' || kind === 'letter') {
    const c = obj(i['call']);
    const lines = [
      ['Funder', text(c['funder'], 160)],
      ['Call', text(c['title'], 200)],
      ['Pays for', text(c['pays_for'], 500)],
      ['Who may apply', text(c['eligibility'], 500)],
      ['Smallest amount (rand)', count(c['amount_min'])],
      ['Largest amount (rand)', count(c['amount_max'])],
      ['Deadline', text(c['deadline'], 20)]
    ]
      .filter((x): x is [string, string] => x[1] !== null)
      .map(([k, v]) => `- ${k}: ${strip(v)}`);
    out.push(`Funding call:\n${lines.join('\n') || '- none given'}`);
  }
  if (kind === 'newsletter') {
    // GE-b1: the month's lesson ids and competition names only, never a place or a learner.
    const m = obj(i['month']);
    const lines = [
      ['Month', text(m['month'], 7)],
      ['Lessons approved this month', text(m['lessons'], 1500)],
      ['Competitions open', text(m['competitions'], 1500)],
      ['Competitions with results confirmed', text(m['results'], 1500)]
    ]
      .filter((x): x is [string, string] => x[1] !== null)
      .map(([k, v]) => `- ${k}: ${strip(v)}`);
    out.push(`This month:\n${lines.join('\n') || '- nothing new this month'}`);
  }
  if (kind === 'event_followup') {
    // GE-b2: the event's name, kind and dates only; never a place, a team or a learner.
    const e = obj(i['event']);
    const lines = [
      ['Event', text(e['name'], 160)],
      [
        'Official Robots For All event',
        e['official'] === true ? 'yes' : e['official'] === false ? 'no' : null
      ],
      ['Kind', text(e['format'], 40)],
      ['Opened', text(e['opened'], 10)],
      ['Closed', text(e['closed'], 10)]
    ]
      .filter((x): x is [string, string] => x[1] !== null)
      .map(([k, v]) => `- ${k}: ${strip(v)}`);
    out.push(`The event:\n${lines.join('\n') || '- none given'}`);
  }
  if (kind === 'social') {
    // GE-b1: the approved issue the post is cut from, when there is one.
    const issue = obj(i['issue']);
    const title = text(issue['title'], 160);
    const body = text(issue['body'], 6000);
    if (title && body)
      out.push(`The approved issue to cut the post from:\n${strip(title)}\n${strip(body)}`);
  }
  return out.join('\n\n');
}

export interface Drafted {
  title: string;
  body: string;
  sources: { fact: string; source: string }[];
}

/** The model's reply as a draft; null when it is not the expected shape. */
export function parseDraft(reply: string, fallbackTitle: string): Drafted | null {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = obj(JSON.parse(reply.slice(start, end + 1)));
  } catch {
    return null;
  }
  const body = typeof raw['body'] === 'string' ? raw['body'].trim().slice(0, MAX_BODY) : '';
  if (!body) return null;
  const title = text(raw['title'], 160) ?? fallbackTitle;
  const sources = (Array.isArray(raw['sources']) ? raw['sources'] : [])
    .slice(0, 30)
    .map((s) => {
      const o = obj(s);
      const fact = text(o['fact'], 300);
      const source = text(o['source'], 300);
      return fact && source ? { fact, source } : null;
    })
    .filter((x): x is { fact: string; source: string } => x !== null);
  return { title: title.length >= 2 ? title : fallbackTitle, body, sources };
}
