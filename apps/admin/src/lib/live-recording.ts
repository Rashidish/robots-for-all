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

// --- Replay (LS-REC4b2a; FR-28, FR-32) ---------------------------------------------------------
// Opening a copy also asks the session service (`/live/api/replay` on the site, as the signed-in
// person, so the database checks the use again and audits the play) for the recording's finished
// files. Each file's link is played through this back office (`/live-recording/replay/<link>`), so
// the page's strict policy (media from 'self' only) stays as it is and nothing else is fetched.

export interface ReplayFile {
  version: 'full' | 'audio_screen';
  source: string;
  url: string;
  bytes: number | null;
}

export interface TimelineEntry {
  at_ms: number;
  kind: 'code' | 'hide' | 'question' | 'question_shown' | 'hand';
  body: string | null;
  program: { name?: unknown } | null;
}

/** The last part of a replay link the session service signed (body.signature, base64url). */
export const REPLAY_LINK = /^[A-Za-z0-9_-]{10,500}\.[A-Za-z0-9_-]{20,100}$/;

/** A file from the session service, played through this back office, or null if it isn't one. */
export function replayFile(raw: unknown): ReplayFile | null {
  const f = raw as Partial<Record<keyof ReplayFile, unknown>> | null;
  if (!f || (f.version !== 'full' && f.version !== 'audio_screen')) return null;
  if (typeof f.url !== 'string' || !f.url.startsWith('/live/api/replay/')) return null;
  const link = f.url.slice('/live/api/replay/'.length);
  if (!REPLAY_LINK.test(link)) return null;
  const bytes = typeof f.bytes === 'number' && Number.isSafeInteger(f.bytes) && f.bytes >= 0;
  return {
    version: f.version,
    source: typeof f.source === 'string' ? f.source.slice(0, 40) : '',
    url: `/live-recording/replay/${link}/`,
    bytes: bytes ? (f.bytes as number) : null
  };
}

/** The session service's answer as files (audio and screen first, FR-32) and a timeline. */
export function replayFrom(raw: unknown): { files: ReplayFile[]; timeline: TimelineEntry[] } {
  const r = raw as { files?: unknown; timeline?: unknown } | null;
  const files = (Array.isArray(r?.files) ? r.files : [])
    .map(replayFile)
    .filter((f): f is ReplayFile => f !== null)
    .sort((a, b) => Number(b.version === 'audio_screen') - Number(a.version === 'audio_screen'));
  const timeline = (Array.isArray(r?.timeline) ? r.timeline : []).filter(
    (e): e is TimelineEntry =>
      typeof (e as TimelineEntry | null)?.at_ms === 'number' &&
      ['code', 'hide', 'question', 'question_shown', 'hand'].includes((e as TimelineEntry).kind)
  );
  return { files, timeline };
}

export const SOURCE_WORDS: Record<string, string> = {
  audio_screen: 'Audio and screen (small, plays first)',
  camera: "The coach's camera",
  microphone: "The coach's voice",
  screen_share: "The coach's screen",
  screen_share_audio: "The screen's sound"
};

/** A file's size in words (decimal megabytes, as phone data is counted). */
export function sizeWords(bytes: number | null): string {
  if (bytes === null) return 'size not known';
  if (bytes < 1_000_000) return `${Math.max(1, Math.round(bytes / 1000))} KB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(2)} GB`;
}

/** A sound-only file plays in an audio player; the rest in a video player. */
export const isAudioOnly = (f: ReplayFile): boolean =>
  f.source === 'microphone' || f.source === 'screen_share_audio';

/** "m:ss" or "h:mm:ss" from the start of the recording. */
export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** One timeline line in words: never who asked (the database keeps no one's name, FR-26). */
export function timelineWords(e: TimelineEntry): string {
  switch (e.kind) {
    case 'code': {
      const name = typeof e.program?.name === 'string' ? e.program.name.slice(0, 80) : null;
      return name ? `Code shared: ${name}` : 'Code shared';
    }
    case 'hide':
      return 'Code hidden';
    case 'question':
      return 'A learner asked…';
    case 'question_shown':
      return `Question shown: ${(e.body ?? '').slice(0, 300)}`;
    default:
      return 'A hand went up';
  }
}

/** Headers passed on from a replay file (nothing that names the session service's own origin). */
export const REPLAY_HEADERS = [
  'content-type',
  'content-length',
  'content-range',
  'accept-ranges'
] as const;
