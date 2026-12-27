// People → Live recording (live sessions spec §4b, FR-25, FR-28, FR-29; LS-REC4a). The database
// (migrations 0474, 0478, 0494) checks who may do each thing and keeps the audit; this file
// shapes the forms and what the page shows. Everything is behind the `live_recording` legal switch.

import {
  cleanCaptions,
  parseCaptions,
  problemWords,
  type Cue
} from '../../../../packages/live/src/captions';
import { hasRole, type Role } from './roles';

export type RecordingUse = 'safeguarding' | 'organisation' | 'platform';
export type RuleScope = 'platform' | 'audience' | 'organisation' | 'session';
export type Audience = 'class' | 'organisation' | 'public';

export const USES: readonly RecordingUse[] = ['safeguarding', 'organisation', 'platform'];

export const USE_WORDS: Record<RecordingUse, string> = {
  safeguarding: 'Safeguarding (our safeguarding team only; never reused)',
  organisation: 'The organisation (its teachers and coaches, with their own learners)',
  platform: 'Robots For All (our own reuse, where the software contract allows it)'
};

export const SCOPE_WORDS: Record<RuleScope, string> = {
  platform: 'Every session',
  audience: 'A kind of session',
  organisation: 'One organisation',
  session: 'One session'
};

export const AUDIENCE_WORDS: Record<Audience, string> = {
  class: 'Class sessions',
  organisation: "An organisation's sessions",
  public: 'Open sessions'
};

/** The owner sets rules and retention (the database's live_recording_admin). */
export const canSetRecording = (mine: readonly Role[]): boolean => hasRole(mine, 'owner');

/** Safeguarding copies: support, moderators and the DPO (the database's live_is_safeguarding). */
export const canSeeSafeguardingCopies = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'support') ||
  hasRole(mine, 'moderator') ||
  hasRole(mine, 'data_protection_officer');

/** Robots For All's own copies: owners and content editors. */
export const canSeePlatformCopies = (mine: readonly Role[]): boolean =>
  hasRole(mine, 'owner') || hasRole(mine, 'content_editor');

export const canSeeRecordingPage = (mine: readonly Role[]): boolean =>
  canSetRecording(mine) || canSeeSafeguardingCopies(mine) || canSeePlatformCopies(mine);

/** The uses this person may list in the back office (the organisation's are in its own pages). */
export function usesFor(mine: readonly Role[]): RecordingUse[] {
  const out: RecordingUse[] = [];
  if (canSeeSafeguardingCopies(mine)) out.push('safeguarding');
  if (canSeePlatformCopies(mine)) out.push('platform');
  return out;
}

export interface RuleRow {
  id: number;
  scope: RuleScope;
  audience: Audience | null;
  organisation_id: string | null;
  session_id: string | null;
  allow: boolean;
  always: boolean;
  reuse: boolean;
  set_at: string;
}

export interface RecordingSettings {
  switch_on: boolean;
  rules: RuleRow[];
  retention: Partial<Record<RecordingUse, number | null>>;
}

export interface RuleInput {
  p_scope: RuleScope;
  p_audience: Audience | null;
  p_org: string | null;
  p_session: string | null;
  p_allow: boolean;
  p_always: boolean;
  p_reuse: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const isScope = (v: string): v is RuleScope => v in SCOPE_WORDS;
const isAudience = (v: string): v is Audience => v in AUDIENCE_WORDS;

/** A rule from the form, or what is wrong with it. Always and reuse need allow (as the database). */
export function ruleFromForm(form: {
  get(name: string): FormDataEntryValue | null;
}): RuleInput | { error: string } {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const scope = text('scope');
  if (!isScope(scope)) return { error: 'Choose what the rule is for.' };
  const allow = text('allow') === 'yes';
  const always = form.get('always') === 'on';
  const reuse = form.get('reuse') === 'on';
  if (!allow && (always || reuse)) {
    return { error: 'Always record and reuse need recording to be allowed.' };
  }
  let audience: Audience | null = null;
  let org: string | null = null;
  let session: string | null = null;
  if (scope === 'audience') {
    const a = text('audience');
    if (!isAudience(a)) return { error: 'Choose the kind of session.' };
    audience = a;
  } else if (scope === 'organisation') {
    org = text('organisation').toLowerCase();
    if (!UUID.test(org)) return { error: "Give the organisation's id (36 characters)." };
  } else if (scope === 'session') {
    session = text('session').toLowerCase();
    if (!UUID.test(session)) return { error: "Give the session's id (36 characters)." };
  }
  return {
    p_scope: scope,
    p_audience: audience,
    p_org: org,
    p_session: session,
    p_allow: allow,
    p_always: always,
    p_reuse: reuse
  };
}

/** Days from the form: a whole number 1 to 3650, or empty for "until we take it down" (not safeguarding). */
export function daysFromForm(
  use: string,
  raw: string
): { use: RecordingUse; days: number | null } | { error: string } {
  if (!(USES as readonly string[]).includes(use)) return { error: 'Unknown use.' };
  const t = raw.trim();
  if (t === '') {
    if (use === 'safeguarding') return { error: 'Safeguarding copies need a number of days.' };
    return { use: use as RecordingUse, days: null };
  }
  if (!/^\d{1,4}$/.test(t)) return { error: 'Give a whole number of days.' };
  const days = Number(t);
  if (days < 1 || days > 3650) return { error: 'Give 1 to 3,650 days.' };
  return { use: use as RecordingUse, days };
}

/** One line for a rule: where it applies and what it says. */
export function describeRule(r: RuleRow): string {
  const where =
    r.scope === 'audience' && r.audience
      ? AUDIENCE_WORDS[r.audience]
      : r.scope === 'organisation'
        ? `Organisation ${r.organisation_id ?? '?'}`
        : r.scope === 'session'
          ? `Session ${r.session_id ?? '?'}`
          : SCOPE_WORDS.platform;
  if (!r.allow) return `${where}: not recorded`;
  const what = [r.always ? 'always recorded' : 'may be recorded'];
  if (r.reuse) what.push('Robots For All may reuse');
  return `${where}: ${what.join('; ')}`;
}

/** Most specific first, as the database picks them: session, organisation, kind, every session. */
export function sortRules(rules: readonly RuleRow[]): RuleRow[] {
  const order: Record<RuleScope, number> = {
    session: 0,
    organisation: 1,
    audience: 2,
    platform: 3
  };
  return [...rules].sort(
    (a, b) => order[a.scope] - order[b.scope] || a.set_at.localeCompare(b.set_at)
  );
}

export const retentionWords = (days: number | null | undefined): string =>
  days == null ? 'Until we take it down (as licensed)' : `${days} days`;

export interface RecordingRow {
  id: string;
  title: string;
  organisation_id: string | null;
  started_at: string;
  stopped_at: string | null;
  status: 'recording' | 'processing' | 'ready' | 'failed';
  always: boolean;
  delete_after: string | null;
}

export const STATUS_WORDS: Record<RecordingRow['status'], string> = {
  recording: 'Recording now',
  processing: 'Being made ready',
  ready: 'Ready',
  failed: 'Failed (no file was saved)'
};

/** Length in minutes, for the list (a recording still running has none). */
export function minutesOf(r: Pick<RecordingRow, 'started_at' | 'stopped_at'>): number | null {
  if (!r.stopped_at) return null;
  const ms = Date.parse(r.stopped_at) - Date.parse(r.started_at);
  return Number.isFinite(ms) && ms >= 0 ? Math.max(1, Math.round(ms / 60000)) : null;
}

/** Why a copy is opened: safeguarding needs 3 to 500 characters (the database checks it again). */
export function whyOk(use: RecordingUse, why: string): boolean {
  const t = why.trim();
  if (use !== 'safeguarding') return t.length <= 500;
  return t.length >= 3 && t.length <= 500;
}

export interface OpeningRow {
  at: string;
  user_id: string | null;
  action: string;
  target: string | null;
  after: { use?: string; why?: string | null } | null;
}

// ---- Replay in the back office (LS-REC4b2b, FR-28, FR-32) ----
// Opening a copy also asks the session service (`/live/api/replay` on the site) for its finished
// files, as the signed-in person: the database checks the use again and audits the play
// (`live_recording_play`, migration 0511). The links it gives are played through this Worker
// (`/live-recording/play/<link>`), so the back office's strict CSP stays as it is.

export interface ReplayFile {
  version: 'full' | 'audio_screen';
  source: string;
  url: string;
}

export interface TimelineEntry {
  at_ms: number;
  kind: 'code' | 'hide' | 'question' | 'question_shown' | 'hand';
  body: string | null;
  program: { name?: unknown } | null;
}

export interface Replay {
  files: ReplayFile[];
  timeline: TimelineEntry[];
  /** Captions a person added (LS-REC4b2c1, FR-33), cleaned into cues: the transcript. */
  captions: { lang: string; cues: Cue[] }[];
}

/** The session service's captions cleaned into cues; a file that can't be read is left out. */
export function captionsOf(raw: unknown): Replay['captions'] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c: { lang?: unknown; vtt?: unknown } | null) => {
    if (typeof c?.lang !== 'string' || !/^[a-z]{2,3}$/.test(c.lang)) return [];
    if (typeof c.vtt !== 'string') return [];
    const { cues } = parseCaptions(c.vtt);
    return cues.length ? [{ lang: c.lang, cues }] : [];
  });
}

/**
 * A captions file from the form, cleaned for `live_recording_captions_set` (Robots For All's own
 * reuse, FR-33): the clean WebVTT, an empty text to remove them, or the problems in words.
 */
export function captionsFromForm(
  text: string,
  remove: boolean
): { vtt: string; cues: number } | { error: string } {
  if (remove) return { vtt: '', cues: 0 };
  if (!text.trim()) return { error: 'Choose a captions file (.vtt).' };
  const clean = cleanCaptions(text);
  if (!clean.ok) return { error: clean.problems.slice(0, 5).map(problemWords).join(' ') };
  return { vtt: clean.vtt, cues: clean.cues };
}

/** A replay link's last part: the signed body and its signature, nothing else. */
export const REPLAY_LINK = /^[A-Za-z0-9_-]{10,2000}\.[A-Za-z0-9_-]{20,100}$/;

/** The session service's link as this Worker's own path, or null when it isn't a replay link. */
export function adminPlayPath(url: string): string | null {
  const m = /^\/live\/api\/replay\/([^/?#]+)$/.exec(url);
  return m?.[1] && REPLAY_LINK.test(m[1]) ? `/live-recording/play/${m[1]}` : null;
}

/** Asks the session service for a copy's files and timeline. */
export async function fetchReplay(
  f: typeof fetch,
  site: string,
  token: string | undefined,
  recording: string,
  use: RecordingUse,
  why: string
): Promise<{ ok: true; replay: Replay } | { ok: false; error: string }> {
  if (!token) return { ok: false, error: 'Sign in again to replay.' };
  try {
    const res = await f(`${site}/live/api/replay`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ recording, use, why: why.trim() || null })
    });
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = null;
    }
    if (!res.ok) {
      const m = (parsed as { message?: unknown } | null)?.message;
      return {
        ok: false,
        error: typeof m === 'string' ? m : `The session service said ${res.status}.`
      };
    }
    const r = parsed as Partial<Replay> | null;
    const files = (Array.isArray(r?.files) ? r.files : []).flatMap((x) => {
      const path = typeof x?.url === 'string' ? adminPlayPath(x.url) : null;
      return path && (x.version === 'full' || x.version === 'audio_screen')
        ? [{ version: x.version, source: String(x.source ?? ''), url: path }]
        : [];
    });
    files.sort(
      (a, b) => Number(b.version === 'audio_screen') - Number(a.version === 'audio_screen')
    );
    return {
      ok: true,
      replay: {
        files,
        timeline: Array.isArray(r?.timeline) ? r.timeline : [],
        captions: captionsOf((parsed as { captions?: unknown } | null)?.captions)
      }
    };
  } catch {
    return { ok: false, error: 'The session service did not answer.' };
  }
}

export const SOURCE_WORDS: Record<string, string> = {
  audio_screen: 'Audio and screen (small file)',
  camera: "The coach's camera",
  microphone: "The coach's voice",
  screen_share: "The coach's screen",
  screen_share_audio: "The coach's screen sound"
};

/** Plays as audio only (no picture to show). */
export const isAudioOnly = (f: ReplayFile): boolean =>
  f.source === 'microphone' || f.source === 'screen_share_audio';

/** "m:ss" or "h:mm:ss" from the start of the recording. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(ms) ? ms / 1000 : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** A timeline entry in words: never who asked (the database keeps no learner's name, FR-26). */
export function timelineWords(e: TimelineEntry): string {
  switch (e.kind) {
    case 'code': {
      const name = typeof e.program?.name === 'string' ? e.program.name.slice(0, 80) : '';
      return name ? `The coach shared code: ${name}` : 'The coach shared code';
    }
    case 'hide':
      return 'The coach hid the code';
    case 'question':
      return 'A learner asked a question';
    case 'question_shown':
      return `A learner asked: ${String(e.body ?? '').slice(0, 300)}`;
    default:
      return 'A learner raised a hand';
  }
}
