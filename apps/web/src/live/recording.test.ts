// LS-REC3 (live sessions FR-24, FR-27): the recording notice and button on the site.
import { describe, expect, it } from 'vitest';
import { noticeKey, recordError, recordingNotice, setRecording } from './recording';

const n = (over: Partial<Parameters<typeof noticeKey>[0] & object> = {}) => ({
  recording: false,
  may_record: false,
  always: false,
  may_control: false,
  ...over
});

describe('the recording notice (FR-27)', () => {
  it('says it is recorded on every screen, and before joining that it will or may be', () => {
    expect(noticeKey(n({ recording: true }), 'live')).toBe('live_recording_on');
    expect(noticeKey(n({ recording: true }), 'join')).toBe('live_recording_on');
    expect(noticeKey(n({ may_record: true, always: true }), 'join')).toBe('live_recording_always');
    expect(noticeKey(n({ may_record: true }), 'join')).toBe('live_recording_may');
    expect(noticeKey(n({ may_record: true }), 'live')).toBeNull();
    expect(noticeKey(n(), 'join')).toBeNull();
    expect(noticeKey(null, 'live')).toBeNull();
  });

  it('asks the database for its own session only, and starts or stops', async () => {
    const sent: { url: string; body: unknown }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      sent.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(
        url.endsWith('live_record') ? 'true' : JSON.stringify([n({ recording: true })])
      );
    }) as unknown as typeof fetch;
    expect(await recordingNotice(f, 't', 's1')).toEqual({
      ok: true,
      value: n({ recording: true })
    });
    await setRecording(f, 't', 's1', true);
    expect(sent).toEqual([
      { url: '/db/rest/v1/rpc/live_recording_notice', body: { p_session: 's1' } },
      { url: '/db/rest/v1/rpc/live_record', body: { p_session: 's1', p_on: true } }
    ]);
    const none = (async () => new Response('[]')) as unknown as typeof fetch;
    expect(await recordingNotice(none, 't', 's1')).toEqual({ ok: true, value: null });
  });

  it('says why the button did not work', () => {
    expect(recordError('offline')).toBe('live_offline');
    expect(recordError('live sessions: this session is always recorded')).toBe(
      'live_recording_always_on'
    );
    expect(recordError("live sessions: recording isn't allowed for this session")).toBe(
      'live_recording_not_allowed'
    );
    expect(recordError('42501')).toBe('live_problem');
  });
});
