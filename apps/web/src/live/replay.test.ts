// LS-REC4b1: the organisation's replays (live sessions FR-28, FR-32).
import { describe, expect, it } from 'vitest';
import { clock, firstFile, myRecordings, playRecording, timelineLine } from './replay';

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
});
