import { describe, expect, it } from 'vitest';
import { camError, claim, codeFrom } from './cam';
import { camLink, camStatus, type PhoneCam } from './studio';

const CODE = 'ab'.repeat(32);

describe('phone camera (LS-5b)', () => {
  it('takes the code from the fragment only, and only in its exact shape', () => {
    expect(codeFrom(`#c=${CODE}`)).toBe(CODE);
    expect(codeFrom(`c=${CODE}`)).toBe(CODE);
    expect(codeFrom('#c=abc')).toBeNull();
    expect(codeFrom('')).toBeNull();
    expect(camLink('https://robotsforall.org.za', CODE)).toBe(
      `https://robotsforall.org.za/live/cam/#c=${CODE}`
    );
  });

  it('hands the code to the session service without a sign-in', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    const f = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({ message: 'This code has expired. Ask for a new one.' }),
        {
          status: 403
        }
      );
    }) as typeof fetch;
    expect(await claim(f, CODE)).toEqual({
      ok: false,
      error: 'This code has expired. Ask for a new one.'
    });
    expect(calls[0]?.url).toBe('/live/api/cam');
    expect(new Headers(calls[0]?.init?.headers).get('authorization')).toBeNull();
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({ code: CODE });
    expect(camError('This code has expired. Ask for a new one.')).toBe('live_cam_expired');
    expect(camError('offline')).toBe('live_offline');
    expect(camError('Live sessions are not on')).toBe('live_closed');
  });

  it("shows a phone as waiting, live, offline or joined from the studio's view of the room", () => {
    const cam = (over: Partial<PhoneCam>): PhoneCam => ({
      id: 1,
      name: 'Phone 1',
      expires_at: '2027-03-02T14:05:00Z',
      claimed: true,
      identity: 'a1b2c3d4e5f6a7b8c9',
      ...over
    });
    expect(camStatus(cam({ claimed: false, identity: null }), [], true)).toBe('waiting');
    expect(camStatus(cam({}), ['a1b2c3d4e5f6a7b8c9'], true)).toBe('live');
    expect(camStatus(cam({}), [], true)).toBe('offline');
    expect(camStatus(cam({}), [], false)).toBe('joined');
  });
});
