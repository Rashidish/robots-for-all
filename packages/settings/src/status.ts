// The status page (resilience and security RS-12, docs/specs/resilience-security.md): which parts
// of Robots For All are working, on our own domain at /status/. content/site/status.json, changed
// from the back office (Configuration → Status) through a pull request and built into the static
// site, so the page needs no database or service to show. One check for both: the public build
// fails on a bad file, and the back office refuses to send one.

/** The parts people see, in the order the page lists them. */
export const SERVICES = [
  'site',
  'accounts',
  'helper',
  'messages',
  'certificates',
  'competitions',
  'files',
  'store'
] as const;
export type Service = (typeof SERVICES)[number];

/** Working; slow or partly working; not working; switched off on purpose for planned work. */
export const STATES = ['ok', 'degraded', 'down', 'maintenance'] as const;
export type State = (typeof STATES)[number];

export const NOTE_LANGUAGES = ['en'] as const;
export const NOTE_MAX = 400;

export interface Status {
  /** When the owner last changed it, an ISO time in UTC, e.g. 2027-01-06T08:30Z. */
  updated: string;
  services: Record<Service, State>;
  /** What happened and what to do, per language; null when all is well. */
  note: Record<string, string> | null;
}

export interface StatusProblem {
  path: string;
  message: string;
}

const TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
const isObject = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

/** Every problem with a status file. */
export function checkStatus(spec: unknown): StatusProblem[] {
  const out: StatusProblem[] = [];
  const err = (path: string, message: string) => out.push({ path, message });
  if (!isObject(spec)) return [{ path: '$', message: 'must be an object' }];
  for (const k of Object.keys(spec))
    if (!['updated', 'services', 'note'].includes(k)) err(`$.${k}`, 'is not a status field');
  const u = spec['updated'];
  if (typeof u !== 'string' || !TIME_RE.test(u) || Number.isNaN(Date.parse(u.replace('Z', ':00Z'))))
    err('$.updated', 'must be a time like 2027-01-06T08:30Z (UTC)');
  const s = spec['services'];
  if (!isObject(s)) {
    err('$.services', `must give the state of each part: ${SERVICES.join(', ')}`);
  } else {
    for (const k of Object.keys(s))
      if (!(SERVICES as readonly string[]).includes(k)) err(`$.services.${k}`, 'is not a part');
    for (const k of SERVICES)
      if (!(STATES as readonly unknown[]).includes(s[k]))
        err(`$.services.${k}`, `must be one of ${STATES.join(', ')}`);
  }
  const n = spec['note'];
  if (n !== null) {
    if (!isObject(n)) {
      err('$.note', 'must be null (no note) or the words per language, e.g. { "en": "…" }');
    } else {
      if (typeof n['en'] !== 'string' || n['en'].trim() === '')
        err('$.note.en', 'English is required');
      for (const [lang, words] of Object.entries(n)) {
        if (!(NOTE_LANGUAGES as readonly string[]).includes(lang))
          err(`$.note.${lang}`, `is not a site language (${NOTE_LANGUAGES.join(', ')})`);
        else if (typeof words !== 'string') err(`$.note.${lang}`, 'must be text');
        else if (words.length > NOTE_MAX)
          err(`$.note.${lang}`, `must be at most ${String(NOTE_MAX)} characters`);
        else if (/[<>]/.test(words)) err(`$.note.${lang}`, 'must not contain < or >');
      }
    }
  }
  return out;
}

/** The checked status for the build; a bad file stops it. */
export function buildStatus(raw: unknown): Status {
  const problems = checkStatus(raw);
  if (problems.length)
    throw new Error(
      `content/site/status.json: ${problems.map((p) => `${p.path} ${p.message}`).join('; ')}`
    );
  return raw as Status;
}

/** The worst state across the parts: what the page's headline says. */
export function overall(s: Status): State {
  for (const state of ['down', 'degraded', 'maintenance'] as const)
    if (SERVICES.some((k) => s.services[k] === state)) return state;
  return 'ok';
}
