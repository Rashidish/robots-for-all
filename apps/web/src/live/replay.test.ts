// LS-REC4b1: the organisation's replays (live sessions FR-28, FR-32).
import { describe, expect, it } from 'vitest';
import {
  clock,
  cueAt,
  firstFile,
  myRecordings,
  playRecording,
  readCaptions,
  saveCaptions,
  timelineLine
} from './replay';

const REC = '99999999-2222-4333-8444-555555555555';

describe('replays for teachers and coaches', () => {
  it('lists the organisation copies only, through /db/', async () => {
    const seen: { url: string; body: unknown }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init.body)) });
      return new Response('[]', { status: 200 });
    }) as typeof fetch;
    expect(await myRecordings(f, 'token')).toEqual({ ok: true, value: [] });
    expect(seen).toEqual([
      { url: '/db/rest/v1/rpc/live_recordings_list', body: { p_use: 'organisation' } }
    ]);
  });

  it('plays through the session service, audio and screen first', async () => {
    const files = [
      { version: 'full', source: 'camera', url: '/live/api/replay/a.b' },
      { version: 'audio_screen', source: 'audio_screen', url: '/live/api/replay/c.d' }
    ];
    const f = (async (url: string, init: RequestInit) => {
      expect(url).toBe('/live/api/replay');
      expect(JSON.parse(String(init.body))).toEqual({ recording: REC, use: 'organisation' });
      return new Response(JSON.stringify({ files, timeline: [] }), { status: 200 });
    }) as typeof fetch;
    const r = await playRecording(f, 'token', REC);
    expect(r.ok && firstFile(r.value.files)?.url).toBe('/live/api/replay/c.d');
    expect(firstFile([])).toBeNull();
    const refused = (async () =>
      new Response(JSON.stringify({ message: 'no such recording for you' }), {
        status: 403
      })) as unknown as typeof fetch;
    expect(await playRecording(refused, 'token', REC)).toEqual({
      ok: false,
      error: 'no such recording for you'
    });
    const offline = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await playRecording(offline, 'token', REC)).toEqual({ ok: false, error: 'offline' });
  });

  it('reads the timeline without anyone named', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(65_400)).toBe('1:05');
    expect(clock(3_725_000)).toBe('1:02:05');
    expect(timelineLine({ at_ms: 0, kind: 'code', body: null, program: { name: 'Go' } })).toEqual({
      key: 'live_replay_code',
      text: 'Go'
    });
    expect(timelineLine({ at_ms: 0, kind: 'question', body: null, program: null })).toEqual({
      key: 'live_replay_question',
      text: null
    });
    expect(
      timelineLine({ at_ms: 0, kind: 'question_shown', body: 'Why?', program: null }).text
    ).toBe('Why?');
    expect(timelineLine({ at_ms: 0, kind: 'hand', body: null, program: null }).key).toBe(
      'live_replay_hand'
    );
  });

  it('captions come cleaned into cues, unreadable ones left out (FR-33)', () => {
    const caps = readCaptions([
      { lang: 'en', vtt: 'WEBVTT\n\n00:01.000 --> 00:03.000\n<b>Turn</b> the crank\n' },
      { lang: 'zu', vtt: 'not captions' },
      { lang: 'EN!', vtt: 'WEBVTT\n\n00:01.000 --> 00:03.000\nx' },
      null
    ]);
    expect(caps).toEqual([
      { lang: 'en', cues: [{ startMs: 1000, endMs: 3000, text: 'Turn the crank' }] }
    ]);
    expect(readCaptions('x')).toEqual([]);
    const cues = caps[0]?.cues ?? [];
    expect(cueAt(cues, 500)).toBeNull();
    expect(cueAt(cues, 1000)?.text).toBe('Turn the crank');
    expect(cueAt(cues, 3000)).toBeNull();
  });

  it('adds captions through /db/ once the file reads well', async () => {
    const seen: { url: string; body: Record<string, unknown> }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return new Response('', { status: 200 });
    }) as typeof fetch;
    expect(await saveCaptions(f, 'token', REC, 'Hello')).toEqual({
      ok: false,
      error: 'captions',
      problems: [{ code: 'not_vtt', at: '' }]
    });
    expect(seen).toEqual([]);
    const r = await saveCaptions(
      f,
      'token',
      REC,
      'WEBVTT\n\n00:01.000 --> 00:02.000\nHi <i>all</i>'
    );
    expect(r).toEqual({ ok: true, value: 1 });
    expect(seen[0]?.url).toBe('/db/rest/v1/rpc/live_recording_captions_set');
    expect(seen[0]?.body).toEqual({
      p_recording: REC,
      p_use: 'organisation',
      p_lang: 'en',
      p_vtt: 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nHi all\n'
    });
    expect(await saveCaptions(f, 'token', REC, '  ')).toEqual({ ok: true, value: 0 });
    expect(seen[1]?.body['p_vtt']).toBe('');
  });
});
