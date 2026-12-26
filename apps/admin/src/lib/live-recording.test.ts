import { describe, expect, it } from 'vitest';
import {
  REPLAY_LINK,
  canSeeRecordingPage,
  clock,
  canSetRecording,
  daysFromForm,
  describeRule,
  minutesOf,
  replayFrom,
  retentionWords,
  sizeWords,
  timelineWords,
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

describe('replay in the back office (LS-REC4b2a)', () => {
  const LINK = 'eyJrIjoibGl2ZS1yZWNvcmRpbmdzIn0.' + 'a'.repeat(43);
  it('plays only the session service’s own links, through this back office, audio and screen first', () => {
    const r = replayFrom({
      files: [
        { version: 'full', source: 'camera', url: `/live/api/replay/${LINK}`, bytes: 52000000 },
        {
          version: 'audio_screen',
          source: 'audio_screen',
          url: `/live/api/replay/${LINK}`,
          bytes: null
        },
        { version: 'full', source: 'camera', url: 'https://elsewhere.example/x.webm' },
        { version: 'full', source: 'camera', url: '/live/api/replay/../../db/' },
        { version: 'other', source: 'camera', url: `/live/api/replay/${LINK}` }
      ],
      timeline: [{ at_ms: 90500, kind: 'question', body: null, program: null }, { kind: 'x' }]
    });
    expect(r.files.map((f) => [f.version, f.url, f.bytes])).toEqual([
      ['audio_screen', `/live-recording/replay/${LINK}/`, null],
      ['full', `/live-recording/replay/${LINK}/`, 52000000]
    ]);
    expect(r.timeline).toHaveLength(1);
    expect(replayFrom(null)).toEqual({ files: [], timeline: [] });
    expect(REPLAY_LINK.test('../x.y')).toBe(false);
    expect(REPLAY_LINK.test(LINK)).toBe(true);
  });

  it('says sizes, times and what happened without naming anyone', () => {
    expect(sizeWords(null)).toBe('size not known');
    expect(sizeWords(400)).toBe('1 KB');
    expect(sizeWords(9_000_000)).toBe('9.0 MB');
    expect(sizeWords(2_500_000_000)).toBe('2.50 GB');
    expect(clock(90500)).toBe('1:30');
    expect(clock(3_725_000)).toBe('1:02:05');
    expect(timelineWords({ at_ms: 0, kind: 'question', body: 'secret', program: null })).toBe(
      'A learner asked…'
    );
    expect(timelineWords({ at_ms: 0, kind: 'code', body: null, program: { name: 'Gears' } })).toBe(
      'Code shared: Gears'
    );
    expect(
      timelineWords({ at_ms: 0, kind: 'question_shown', body: 'How fast?', program: null })
    ).toBe('Question shown: How fast?');
  });
});
