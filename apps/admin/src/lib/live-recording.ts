// People → Live recording (live sessions spec §4b, FR-25, FR-28, FR-29; LS-REC4a). The database
// (migrations 0474, 0478, 0494) checks who may do each thing and keeps the audit; this file
// shapes the forms and what the page shows. Everything is behind the `live_recording` legal switch.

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

// --- Replay (LS-REC4b2a, FR-28, FR-32) -------------------------------------------------------
// The session service (/live/api/replay on the site) asks the database as the person, writes the
// play to the audit log and gives short-lived links on our own domain; the back office only shows
// them. The audio-and-screen file comes first (low data).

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
}

const REPLAY_PATH = /^\/live\/api\/replay\/[A-Za-z0-9._~-]{10,2000}$/;
const SOURCES = new Set([
  'camera',
  'microphone',
  'screen_share',
  'screen_share_audio',
  'audio_screen'
]);
const KINDS = new Set(['code', 'hide', 'question', 'question_shown', 'hand']);

/**
 * The session service's answer, checked: only replay links on the site's own path, absolute on
 * the site's origin (the back office is on its own host); anything else is dropped.
 */
export function parseReplay(body: unknown, siteUrl: string): Replay {
  const origin = new URL(siteUrl).origin;
  const r = (body ?? {}) as { files?: unknown; timeline?: unknown };
  const files: ReplayFile[] = [];
  for (const f of Array.isArray(r.files) ? r.files : []) {
    const x = f as Partial<ReplayFile>;
    if (
      (x.version === 'full' || x.version === 'audio_screen') &&
      typeof x.source === 'string' &&
      SOURCES.has(x.source) &&
      typeof x.url === 'string' &&
      REPLAY_PATH.test(x.url)
    ) {
      files.push({ version: x.version, source: x.source, url: `${origin}${x.url}` });
    }
  }
  files.sort((a, b) => Number(b.version === 'audio_screen') - Number(a.version === 'audio_screen'));
  const timeline: TimelineEntry[] = [];
  for (const e of Array.isArray(r.timeline) ? r.timeline : []) {
    const x = e as Partial<TimelineEntry>;
    if (typeof x.at_ms !== 'number' || !Number.isFinite(x.at_ms) || !KINDS.has(String(x.kind)))
      continue;
    timeline.push({
      at_ms: Math.max(0, x.at_ms),
      kind: x.kind as TimelineEntry['kind'],
      body: typeof x.body === 'string' ? x.body.slice(0, 500) : null,
      program: x.program && typeof x.program === 'object' ? x.program : null
    });
  }
  timeline.sort((a, b) => a.at_ms - b.at_ms);
  return { files, timeline };
}

/** The media origin the back office's Content-Security-Policy allows for replays. */
export function mediaOrigin(siteUrl: string): string {
  return new URL(siteUrl).origin;
}

export const SOURCE_WORDS: Record<string, string> = {
  audio_screen: 'Audio and screen (small file)',
  camera: 'Coach’s camera',
  microphone: 'Coach’s voice',
  screen_share: 'Coach’s screen',
  screen_share_audio: 'Sound from the coach’s screen'
};

/** Plays as audio only (no picture) or as video. */
export function isAudioOnly(f: ReplayFile): boolean {
  return f.source === 'microphone' || f.source === 'screen_share_audio';
}

/** "m:ss" or "h:mm:ss" from the start of the recording. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** A timeline entry in words; never who asked (the database keeps no one's name, FR-26). */
export function timelineWords(e: TimelineEntry): string {
  switch (e.kind) {
    case 'code': {
      const name = typeof e.program?.name === 'string' ? e.program.name.slice(0, 80) : '';
      return name ? `Code shared: ${name}` : 'Code shared';
    }
    case 'hide':
      return 'Code hidden';
    case 'question':
      return 'A learner asked a question';
    case 'question_shown':
      return e.body ? `A learner asked: ${e.body}` : 'A learner asked a question (shown)';
    default:
      return 'A hand went up';
  }
}

/** Words for the session service's refusal. */
export function replayError(status: number, message: unknown): string {
  if (status === 0) return 'The session service did not answer. Try again.';
  if (typeof message === 'string' && message.length > 0 && message.length < 200) return message;
  if (status === 401) return 'Your sign-in has ended. Sign in again.';
  if (status === 503) return 'Replays are not set up on the session service yet.';
  return `The session service refused the replay (${status}).`;
}
