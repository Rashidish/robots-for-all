import { describe, expect, it } from 'vitest';
import {
  adminPlayPath,
  captionsFromForm,
  captionsOf,
  clock,
  fetchReplay,
  isAudioOnly,
  timelineWords,
  canSeeRecordingPage,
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

describe('replay in the back office (LS-REC4b2b, FR-28, FR-32)', () => {
  const LINK = `${'a'.repeat(40)}.${'B_c-'.repeat(10)}`;

  it("plays only the session service's replay links, through this Worker", () => {
    expect(adminPlayPath(`/live/api/replay/${LINK}`)).toBe(`/live-recording/play/${LINK}`);
    expect(adminPlayPath(`https://evil.example/live/api/replay/${LINK}`)).toBeNull();
    expect(adminPlayPath(`/live/api/replay/${LINK}/../x`)).toBeNull();
    expect(adminPlayPath('/live/api/replay/not-a-link')).toBeNull();
  });

  it('asks the session service as the signed-in person, with the use and the reason', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          files: [
            { version: 'full', source: 'camera', url: `/live/api/replay/${LINK}` },
            { version: 'audio_screen', source: 'audio_screen', url: `/live/api/replay/${LINK}` },
            { version: 'full', source: 'screen_share', url: 'https://elsewhere.example/x' }
          ],
          timeline: [{ at_ms: 61000, kind: 'question', body: null, program: null }],
          captions: [{ lang: 'en', vtt: 'WEBVTT\n\n00:02.000 --> 00:03.000\nHello' }]
        }),
        { status: 200 }
      );
    }) as typeof fetch;
    const got = await fetchReplay(
      f,
      'https://robotsforall.org.za',
      'tok',
      'rec-1',
      'safeguarding',
      ' A report '
    );
    expect(calls[0]?.url).toBe('https://robotsforall.org.za/live/api/replay');
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBe('Bearer tok');
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      recording: 'rec-1',
      use: 'safeguarding',
      why: 'A report'
    });
    expect(got.ok && got.replay.files.map((x) => x.source)).toEqual(['audio_screen', 'camera']);
    expect(got.ok && got.replay.files[0]?.url).toBe(`/live-recording/play/${LINK}`);
    expect(got.ok && got.replay.timeline).toHaveLength(1);
    expect(got.ok && got.replay.captions).toEqual([
      { lang: 'en', cues: [{ startMs: 2000, endMs: 3000, text: 'Hello' }] }
    ]);
  });

  it('captions: the transcript from clean cues, and a file checked before saving (FR-33)', () => {
    expect(
      captionsOf([
        { lang: 'en', vtt: 'nope' },
        { lang: 1, vtt: 'WEBVTT' }
      ])
    ).toEqual([]);
    expect(captionsOf(null)).toEqual([]);
    expect(captionsFromForm('', false)).toEqual({ error: 'Choose a captions file (.vtt).' });
    expect(captionsFromForm('Hello', false)).toEqual({
      error: 'The captions file must be WebVTT: its first line is WEBVTT.'
    });
    expect(captionsFromForm('', true)).toEqual({ vtt: '', cues: 0 });
    expect(captionsFromForm('WEBVTT\n\n00:01.000 --> 00:02.000\n<i>Hi</i>', false)).toEqual({
      vtt: 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi\n',
      cues: 1
    });
  });

  it("passes on the database's refusal, and needs a sign-in", async () => {
    const f = (async () =>
      new Response(JSON.stringify({ message: 'live sessions: no such recording for you' }), {
        status: 403
      })) as unknown as typeof fetch;
    expect(await fetchReplay(f, 'https://x', 'tok', 'r', 'platform', '')).toEqual({
      ok: false,
      error: 'live sessions: no such recording for you'
    });
    expect((await fetchReplay(f, 'https://x', undefined, 'r', 'platform', '')).ok).toBe(false);
    const down = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await fetchReplay(down, 'https://x', 'tok', 'r', 'platform', '')).toEqual({
      ok: false,
      error: 'The session service did not answer.'
    });
  });

  it('the timeline in words, never who asked', () => {
    expect(clock(61000)).toBe('1:01');
    expect(clock(3723000)).toBe('1:02:03');
    expect(
      timelineWords({ at_ms: 0, kind: 'code', body: null, program: { name: 'Line follower' } })
    ).toBe('The coach shared code: Line follower');
    expect(
      timelineWords({ at_ms: 0, kind: 'question_shown', body: 'Why left?', program: null })
    ).toBe('A learner asked: Why left?');
    expect(timelineWords({ at_ms: 0, kind: 'hand', body: null, program: null })).toBe(
      'A learner raised a hand'
    );
    expect(isAudioOnly({ version: 'full', source: 'microphone', url: '' })).toBe(true);
    expect(isAudioOnly({ version: 'audio_screen', source: 'audio_screen', url: '' })).toBe(false);
  });
});
