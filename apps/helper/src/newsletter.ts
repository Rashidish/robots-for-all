// Newsletter NL-c2 (newsletter spec NL-5): AI writes a short opening for each edition of a month's
// issue. It is given only the month, lesson titles, competition names and how many competitions
// have results: never a person's name, nickname or school (the facts lines themselves are kept by
// the back office as the database gave them). The children's opening is checked with the same
// rules as the helper's answers; anything that fails is dropped, and a person edits the wording
// before the issue can be approved.
import { checkAnswer } from '../../../packages/safety/src/check.ts';

export const NEWSLETTER_PROMPT = `You write the opening of the monthly newsletter of Robots For All, a free STEM and robotics learning site for South Africa where learners build robots from cardboard, straws and one motor, then program them with a micro:bit.

You are given the month, the new lessons, the competitions open now or soon, and how many competitions have results. Write two short openings:
- "adult": for teachers, coaches, parents, schools and funders. Two or three sentences, friendly and plain, at most 60 words.
- "child": for learners in Grades 3 to 9. One or two short sentences with simple words, warm and encouraging, at most 35 words.

Rules:
- Use only the facts given. Never invent a lesson, competition, date, number, winner or prize.
- No names of people, no links, no web addresses, no emoji, no requests to sign up, buy or share anything.
- Never suggest mains electricity, coin or button cells, or anything unsafe.
- Write in the language asked for.
Reply with JSON only: {"adult": "...", "child": "..."}`;

export const MAX_ADULT = 450;
export const MAX_CHILD = 250;

export interface NewsletterFacts {
  month: string;
  lessons: string[];
  competitions: string[];
  results: number;
}

const line = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.trim() && v.length <= max ? v.replace(/\s+/g, ' ').trim() : null;

/** The request's facts, or null when they are not the expected shape. */
export function readFacts(body: Record<string, unknown>): NewsletterFacts | null {
  const month = line(body['month'], 40);
  const list = (v: unknown, n: number) =>
    Array.isArray(v) && v.length <= n ? v.map((x) => line(x, 120)) : null;
  const lessons = list(body['lessons'], 20);
  const competitions = list(body['competitions'], 10);
  const results = body['results'];
  if (!month || !lessons || !competitions) return null;
  if (lessons.includes(null) || competitions.includes(null)) return null;
  if (typeof results !== 'number' || !Number.isInteger(results) || results < 0 || results > 50)
    return null;
  return {
    month,
    lessons: lessons as string[],
    competitions: competitions as string[],
    results
  };
}

/** The facts as the model's context. */
export function factsText(f: NewsletterFacts): string {
  const list = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join('\n') : '- none');
  return [
    `Month: ${f.month}`,
    `New lessons:\n${list(f.lessons)}`,
    `Competitions open now or soon:\n${list(f.competitions)}`,
    `Competitions with results this month: ${String(f.results)}`
  ].join('\n\n');
}

/** The model's reply as two checked openings; null when either is missing or fails the checks. */
export function parseOpenings(reply: string): { adult: string; child: string } | null {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(reply.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const adult = typeof raw['adult'] === 'string' ? raw['adult'].trim() : '';
  const child = typeof raw['child'] === 'string' ? raw['child'].trim() : '';
  if (!adult || !child) return null;
  const a = checkAnswer(adult, MAX_ADULT);
  const c = checkAnswer(child, MAX_CHILD);
  if (a.blocked || c.blocked) return null;
  // One line each: the editor reads a line as a block.
  return { adult: a.text.replace(/\s+/g, ' '), child: c.text.replace(/\s+/g, ' ') };
}
