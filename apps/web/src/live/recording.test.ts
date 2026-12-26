import { describe, expect, it } from 'vitest';
import { buttonKind, noticeKind, recordingNotice, setRecording } from './recording';

const n = (over: object = {}) => ({
  recording: false,
  may_record: true,
  always: false,
  may_control: true,
  ...over
});

describe('the recording notice (FR-27)', () => {
  it('the sign while recording; before joining, also when the session may be recorded', () => {
    expect(noticeKind(n({ recording: true }))).toBe('on');
    expect(noticeKind(n({ recording: true }), true)).toBe('on');
    expect(noticeKind(n())).toBeNull();
    expect(noticeKind(n(), true)).toBe('may');
    expect(noticeKind(n({ may_record: false }), true)).toBeNull();
    expect(noticeKind(null, true)).toBeNull();
  });

  it('the record button only for those who may, never a stop when always recorded (FR-24, FR-25)', () => {
    expect(buttonKind(n())).toBe('start');
    expect(buttonKind(n({ recording: true }))).toBe('stop');
    expect(buttonKind(n({ recording: true, always: true, may_control: false }))).toBeNull();
    expect(buttonKind(n({ may_control: false }))).toBeNull();
    expect(buttonKind(n({ may_record: false }))).toBeNull();
  });

  it('asks the database and the session service on our own domain', async () => {
    const calls: { url: string; body: unknown }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(
        JSON.stringify(
          url.includes('/db/') ? [n({ recording: true })] : { recording: true, media: true }
        )
      );
    }) as typeof fetch;
    const got = await recordingNotice(f, 'tok', 's1');
    expect(got).toEqual({ ok: true, value: n({ recording: true }) });
    expect((await setRecording(f, 'tok', 's1', true)).ok).toBe(true);
    expect(calls).toEqual([
      { url: '/db/rest/v1/rpc/live_recording_notice', body: { p_session: 's1' } },
      { url: '/live/api/record', body: { session: 's1', on: true } }
    ]);
  });
});
