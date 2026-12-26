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

// Replay in the back office (LS-REC4b2a, FR-28, FR-32): the session service (`/live/api/replay`
// on the site) asks the database as the signed-in person, writes the audit log and signs each
// finished file into a 3-hour link; the back office plays the files through its own address
// (`/live-recording/replay/<link>`), so its Content-Security-Policy stays `'self'`.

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

/** A replay link's last part: the signed body and its signature (packages/live/src/replay.ts). */
export const REPLAY_LINK = /^[A-Za-z0-9_-]{16,2048}\.[A-Za-z0-9_-]{43}$/;

/** The back office's address for a file the session service signed, or null for anything else. */
export function replayPath(url: string): string | null {
  const link = /^\/live\/api\/replay\/([^/?#]+)$/.exec(url)?.[1];
  return link && REPLAY_LINK.test(link) ? `/live-recording/replay/${link}` : null;
}

export const SOURCE_WORDS: Record<string, string> = {
  audio_screen: 'Voice and screen (less data)',
  camera: 'Coach’s camera',
  microphone: 'Coach’s voice',
  screen_share: 'Coach’s screen',
  screen_share_audio: 'Screen sound'
};

/** What a file is called on the page. */
export const fileWords = (f: ReplayFile): string =>
  SOURCE_WORDS[f.version === 'audio_screen' ? 'audio_screen' : f.source] ?? f.source;

/** A file with sound only is played in an audio element. */
export const isAudioOnly = (f: ReplayFile): boolean =>
  f.version === 'full' && (f.source === 'microphone' || f.source === 'screen_share_audio');

/** A time in the recording as m:ss or h:mm:ss. */
export function clock(ms: number): string {
  const s = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** One timeline line: never a learner's name (the database keeps none). */
export function timelineWords(e: TimelineEntry): string {
  switch (e.kind) {
    case 'code': {
      const name = typeof e.program?.name === 'string' ? e.program.name.slice(0, 80) : '';
      return name ? `Code shared: ${name}` : 'Code shared';
    }
    case 'hide':
      return 'Code hidden';
    case 'question':
      return 'A learner asked…';
    case 'question_shown':
      return `A learner asked: ${(e.body ?? '').slice(0, 500)}`;
    case 'hand':
      return 'A hand went up';
    default:
      return '';
  }
}

/** A media fragment that opens a file at a moment (no script needed). */
export const atMoment = (path: string, ms: number): string =>
  `${path}#t=${Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000))}`;

/** The audit lines the owner sees: openings and plays. */
export const AUDIT_ACTIONS = ['live.recording_opened', 'live.recording_played'] as const;
export const auditVerb = (action: string): string =>
  action === 'live.recording_played' ? 'played' : 'opened';
