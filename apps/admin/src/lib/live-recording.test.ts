import { describe, expect, it } from 'vitest';
import {
  atMoment,
  auditVerb,
  canSeeRecordingPage,
  clock,
  fileWords,
  isAudioOnly,
  replayPath,
  timelineWords,
  canSetRecording,
  daysFromForm,
  describeRule,
  minutesOf,
  retentionWords,
  ruleFromForm,
  sortRules,
  usesFor,
  whyOk,
  type RuleRow
} from './live-recording';

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const ORG = '0b7c1e2a-1111-4c2d-9e3f-0123456789ab';

const rule = (over: Partial<RuleRow> = {}): RuleRow => ({
  id: 1,
  scope: 'platform',
  audience: null,
  organisation_id: null,
  session_id: null,
  allow: true,
  always: false,
  reuse: false,
  set_at: '2026-12-26T10:00:00Z',
  ...over
});

describe('who sees the page (LS-REC4a)', () => {
  it('the owner sets rules; safeguarding and content editors only list their copies', () => {
    expect(canSetRecording(['owner'])).toBe(true);
    expect(canSetRecording(['support'])).toBe(false);
    expect(usesFor(['support'])).toEqual(['safeguarding']);
    expect(usesFor(['data_protection_officer'])).toEqual(['safeguarding']);
    expect(usesFor(['content_editor'])).toEqual(['platform']);
    expect(usesFor(['owner'])).toEqual(['platform']);
    expect(usesFor(['super_admin'])).toEqual(['safeguarding', 'platform']);
    expect(canSeeRecordingPage(['reviewer'])).toBe(false);
    expect(usesFor(['owner'])).not.toContain('organisation');
  });
});

describe('rules from the form (FR-25)', () => {
  it('takes every scope with what it needs', () => {
    expect(ruleFromForm(form({ scope: 'platform', allow: 'yes' }))).toEqual({
      p_scope: 'platform',
      p_audience: null,
      p_org: null,
      p_session: null,
      p_allow: true,
      p_always: false,
      p_reuse: false
    });
    expect(
      ruleFromForm(form({ scope: 'audience', audience: 'class', allow: 'yes', always: 'on' }))
    ).toMatchObject({ p_scope: 'audience', p_audience: 'class', p_always: true });
    expect(
      ruleFromForm(
        form({ scope: 'organisation', organisation: ORG.toUpperCase(), allow: 'yes', reuse: 'on' })
      )
    ).toMatchObject({ p_org: ORG, p_reuse: true, p_session: null });
    expect(ruleFromForm(form({ scope: 'session', session: ORG, allow: 'no' }))).toMatchObject({
      p_session: ORG,
      p_allow: false
    });
  });
  it('refuses always or reuse without allow, and missing or bad ids', () => {
    expect(ruleFromForm(form({ scope: 'platform', allow: 'no', always: 'on' }))).toHaveProperty(
      'error'
    );
    expect(ruleFromForm(form({ scope: 'platform', allow: 'no', reuse: 'on' }))).toHaveProperty(
      'error'
    );
    expect(ruleFromForm(form({ scope: 'audience', allow: 'yes' }))).toHaveProperty('error');
    expect(
      ruleFromForm(form({ scope: 'organisation', organisation: 'abc', allow: 'yes' }))
    ).toHaveProperty('error');
    expect(ruleFromForm(form({ scope: 'session', allow: 'yes' }))).toHaveProperty('error');
    expect(ruleFromForm(form({ scope: 'everything', allow: 'yes' }))).toHaveProperty('error');
  });
  it('describes and sorts rules as the database picks them', () => {
    expect(describeRule(rule({ allow: false }))).toBe('Every session: not recorded');
    expect(
      describeRule(rule({ scope: 'audience', audience: 'public', always: true, reuse: true }))
    ).toBe('Open sessions: always recorded; Robots For All may reuse');
    const sorted = sortRules([
      rule({ id: 1, scope: 'platform' }),
      rule({ id: 2, scope: 'session', session_id: ORG }),
      rule({ id: 3, scope: 'audience', audience: 'class' }),
      rule({ id: 4, scope: 'organisation', organisation_id: ORG })
    ]);
    expect(sorted.map((r) => r.id)).toEqual([2, 4, 3, 1]);
  });
});

describe('retention (FR-29)', () => {
  it('takes 1 to 3650 days, or empty except for safeguarding', () => {
    expect(daysFromForm('safeguarding', '90')).toEqual({ use: 'safeguarding', days: 90 });
    expect(daysFromForm('platform', '')).toEqual({ use: 'platform', days: null });
    expect(daysFromForm('safeguarding', '')).toHaveProperty('error');
    expect(daysFromForm('organisation', '0')).toHaveProperty('error');
    expect(daysFromForm('organisation', '3651')).toHaveProperty('error');
    expect(daysFromForm('organisation', '1.5')).toHaveProperty('error');
    expect(daysFromForm('learners', '30')).toHaveProperty('error');
    expect(retentionWords(null)).toMatch(/take it down/);
    expect(retentionWords(365)).toBe('365 days');
  });
});

describe('the lists (FR-28)', () => {
  it('safeguarding openings need a reason', () => {
    expect(whyOk('safeguarding', '  ')).toBe(false);
    expect(whyOk('safeguarding', 'A report on 26 Dec')).toBe(true);
    expect(whyOk('platform', '')).toBe(true);
    expect(whyOk('platform', 'x'.repeat(501))).toBe(false);
  });
  it('gives the length in minutes once stopped', () => {
    expect(minutesOf({ started_at: '2026-12-26T10:00:00Z', stopped_at: null })).toBeNull();
    expect(
      minutesOf({ started_at: '2026-12-26T10:00:00Z', stopped_at: '2026-12-26T10:45:20Z' })
    ).toBe(45);
    expect(
      minutesOf({ started_at: '2026-12-26T10:00:00Z', stopped_at: '2026-12-26T10:00:10Z' })
    ).toBe(1);
  });
});

describe('replay in the back office (LS-REC4b2a, FR-28, FR-32)', () => {
  const link = `${'a'.repeat(40)}.${'B'.repeat(43)}`;

  it('plays only links the session service signed, through the back office', () => {
    expect(replayPath(`/live/api/replay/${link}`)).toBe(`/live-recording/replay/${link}`);
    expect(replayPath(`https://elsewhere.example/live/api/replay/${link}`)).toBeNull();
    expect(replayPath(`/live/api/replay/${link}/../x`)).toBeNull();
    expect(replayPath(`/live/api/replay/not-a-link`)).toBeNull();
    expect(replayPath(`/live/api/replay/${link}?x=1`)).toBeNull();
  });

  it('names each version, audio and screen first, and plays sound in an audio element', () => {
    const small = { version: 'audio_screen' as const, source: 'audio_screen', url: '' };
    const voice = { version: 'full' as const, source: 'microphone', url: '' };
    const cam = { version: 'full' as const, source: 'camera', url: '' };
    expect(fileWords(small)).toBe('Voice and screen (less data)');
    expect(fileWords(voice)).toBe('Coach’s voice');
    expect(isAudioOnly(voice)).toBe(true);
    expect(isAudioOnly(cam)).toBe(false);
    expect(isAudioOnly(small)).toBe(false);
  });

  it('the timeline: times, words without names, and a link to the moment', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(65_400)).toBe('1:05');
    expect(clock(3_725_000)).toBe('1:02:05');
    expect(clock(Number.NaN)).toBe('0:00');
    expect(timelineWords({ at_ms: 1, kind: 'code', body: null, program: { name: 'Gears' } })).toBe(
      'Code shared: Gears'
    );
    expect(timelineWords({ at_ms: 1, kind: 'question', body: 'secret', program: null })).toBe(
      'A learner asked…'
    );
    expect(
      timelineWords({ at_ms: 1, kind: 'question_shown', body: 'Why gears?', program: null })
    ).toBe('A learner asked: Why gears?');
    expect(timelineWords({ at_ms: 1, kind: 'hand', body: null, program: null })).toBe(
      'A hand went up'
    );
    expect(atMoment('/live-recording/replay/x', 65_900)).toBe('/live-recording/replay/x#t=65');
    expect(auditVerb('live.recording_played')).toBe('played');
    expect(auditVerb('live.recording_opened')).toBe('opened');
  });
});
