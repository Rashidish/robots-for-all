// Growth → Social (social posts SOC-a; docs/specs/social-posts.md SOC-1 to SOC-8, SOC-14,
// SOC-15; migration 0571): labels for sources, platforms, media and checks, the form readers for
// the settings, and the lesson and Nugget sources read from the repository (published only).
import type { GitHub } from './github';
import { summarise } from './lessons';

/** Where a post's one fact comes from (SOC-1). */
export const SOURCE_KINDS = {
  fact: 'Facts library',
  impact: 'Impact count (groups of 10 or more)',
  brief: 'Published STEM Brief',
  event: 'Event',
  lesson: 'Published lesson',
  nugget: 'Published Nugget',
  testimonial: 'Testimonial (social media consent)',
  note: 'My checked note'
} as const;
export type SourceKind = keyof typeof SOURCE_KINDS;
export const isSourceKind = (v: unknown): v is SourceKind =>
  typeof v === 'string' && Object.hasOwn(SOURCE_KINDS, v);

export const ACCOUNTS = {
  company: 'Robots For All accounts',
  founder: 'My own LinkedIn (founder)'
} as const;
export type Account = keyof typeof ACCOUNTS;

export const MEDIA = {
  text: 'Text',
  picture: 'Picture post',
  document: 'Document carousel',
  carousel: 'Carousel',
  video_script: 'Short video (script and caption)'
} as const;
export type Media = keyof typeof MEDIA;
export const isMedia = (v: unknown): v is Media => typeof v === 'string' && Object.hasOwn(MEDIA, v);

export const CHECKS: Record<string, string> = {
  source: 'Fact linked',
  claims: 'Claims check',
  employer: 'Founder’s two hats',
  voice: 'Voice profile',
  format: 'Platform format'
};

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** Why the helper service cut no drafts (SOC-a). */
export const SOCIAL_REASONS: Record<string, string> = {
  off: 'AI drafting of social posts is switched off (social_ai).',
  no_source: 'The source is no longer there (withdrawn, unpublished or under the minimum group).',
  done: 'Every platform already has a draft for this idea.',
  month_cap: 'AI drafting has reached this month’s cap.',
  budget: 'The AI helper has reached this month’s budget.',
  refused: 'The AI would not write this one.',
  blocked: 'The AI’s reply was not usable or failed the safety checks.',
  not_allowed: 'Your role can’t draft these posts.',
  unavailable: 'The AI helper did not answer. Try again later.'
};

export interface Check {
  check: string;
  text: string;
}
export interface SocialDraft {
  id: string;
  platform: string;
  label: string;
  media: Media;
  body: string;
  hashtags: string[];
  post_at: string | null;
  voice_version: number;
  ai: boolean;
  revised: boolean;
  checks: Check[];
  status: 'ready' | 'failed' | 'approved';
  by_hand: boolean;
}
export interface Idea {
  id: string;
  account: Account;
  source_kind: SourceKind;
  source_ref: string;
  source_title: string;
  source_text: string;
  created_at: string;
  drafts: SocialDraft[];
  missing: string[];
}
export interface Platform {
  key: string;
  label: string;
  account: Account;
  on: boolean;
  media: Media[];
  per_week_min: number;
  per_week_max: number;
  days: number[];
  times: string[];
  max_chars: number;
  max_hashtags: number;
  needs_link: boolean;
  by_hand: boolean;
}

/** One entry a line (or comma-separated), trimmed, empty ones and repeats dropped. */
export function parseList(text: string, comma = false): string[] {
  const parts = text.split(comma ? /[\r\n,]+/ : /\r?\n/);
  return [...new Set(parts.map((p) => p.trim()).filter(Boolean))];
}

/** Hashtags typed in a box: "#stem cardboard, #robots" → ["stem", "cardboard", "robots"]. */
export const parseHashtags = (text: string): string[] =>
  parseList(text.replace(/\s+/g, ','), true)
    .map((h) => h.replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, ''))
    .filter(Boolean);

/** Times typed as "08:00, 17:30": valid HH:MM only, sorted. */
export const parseTimes = (text: string): string[] =>
  parseList(text, true)
    .filter((t) => /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(t))
    .sort();

/** "Tue 08:00" in South African time, or a note when the week's rhythm is full. */
export function slotLabel(at: string | null): string {
  if (!at) return 'No free slot this week (the rhythm is full)';
  const d = new Date(new Date(at).getTime() + 2 * 3600 * 1000);
  const day = DAYS[d.getUTCDay()] ?? '';
  return `${day} ${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)}`;
}

/** The Monday of a week given as YYYY-MM-DD (any day of it), or null. */
export function mondayOf(text: string | null): string | null {
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const d = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

export const addDays = (monday: string, n: number): string => {
  const d = new Date(`${monday}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FRONT = /^---\n([\s\S]*?)\n---\n/;

/** A lesson's outcomes from its front matter (a YAML list of plain strings). */
export function outcomesOf(text: string): string[] {
  const front = FRONT.exec(text)?.[1] ?? '';
  const block = /^outcomes:[ \t]*\n((?:[ \t]+-.*\n?)+)/m.exec(front)?.[1];
  const inline = /^outcomes:[ \t]*\[(.*)\][ \t]*$/m.exec(front)?.[1];
  const items = block
    ? block.split('\n').map((l) => l.replace(/^[ \t]+-[ \t]*/, ''))
    : inline
      ? inline.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
      : [];
  return items.map((s) => s.trim().replace(/^(['"])(.*)\1$/, '$2')).filter(Boolean);
}

/**
 * A published lesson as a source: its title, grades and outcomes. Null when the lesson isn't
 * there or isn't published (SOC-1: published lessons only).
 */
export async function lessonSource(gh: GitHub, id: string): Promise<string | null> {
  if (!ID.test(id)) return null;
  let text: string;
  try {
    text = (await gh.readFile(`content/lessons/${id}/index.md`)).text;
  } catch {
    return null;
  }
  const s = summarise(id, text);
  if (s.status !== 'published') return null;
  const grades = s.grades.map((g) => (g === 0 ? 'R' : String(g))).join(', ');
  return [
    `Lesson: ${s.title}`,
    grades ? `Grades: ${grades}` : '',
    ...outcomesOf(text).map((o) => `Learners will: ${o}`),
    `On robotsforall.org.za/lessons/${id}/`
  ]
    .filter(Boolean)
    .join('\n');
}

/** A published Nugget as a source: its title and goal (English words). Null when not published. */
export async function nuggetSource(gh: GitHub, id: string): Promise<string | null> {
  if (!ID.test(id)) return null;
  try {
    const n = JSON.parse((await gh.readFile(`content/nuggets/${id}/nugget.json`)).text) as {
      status?: string;
      tool?: string;
      band?: string;
    };
    if (n.status !== 'published') return null;
    const words = JSON.parse((await gh.readFile('content/i18n/en.json')).text) as Record<
      string,
      unknown
    >;
    const key = `nugget_${id.replace(/-/g, '_')}`;
    const title = words[`${key}_title`];
    const goal = words[`${key}_goal`];
    if (typeof title !== 'string') return null;
    return [
      `Nugget: ${title}`,
      typeof goal === 'string' ? `Goal: ${goal}` : '',
      n.tool ? `In the ${n.tool} tool` : '',
      n.band ? `For Grades ${n.band}` : '',
      `On robotsforall.org.za/nuggets/${id}/`
    ]
      .filter(Boolean)
      .join('\n');
  } catch {
    return null;
  }
}
