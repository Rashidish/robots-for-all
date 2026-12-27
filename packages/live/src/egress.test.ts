// LS-REC2a (live sessions FR-26, FR-32): what the egress records, and the media server's webhooks.
import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { egressBytes, egressCall, egressPlan, roomTracks, verifyWebhook } from './egress';

const COACH = 'c0c0c0c0c0c0c0c0c0';
const PHONE = 'f0f0f0f0f0f0f0f0f0';
const LEARNER = 'a1a1a1a1a1a1a1a1a1';
const REC = '11111111-2222-4333-8444-555555555555';
const meta = (role: string) => JSON.stringify({ role });

const participants = [
  {
    identity: COACH,
    metadata: meta('coach'),
    tracks: [
      { sid: 'TR_cam', type: 'VIDEO', source: 'CAMERA' },
      { sid: 'TR_mic', type: 'AUDIO', source: 'MICROPHONE' },
      { sid: 'TR_scr', type: 'VIDEO', source: 'SCREEN_SHARE' },
      { sid: 'TR_dat', type: 'DATA', source: 'UNKNOWN' }
    ]
  },
  { identity: PHONE, metadata: meta('phone'), tracks: [{ sid: 'TR_ph', type: 1, source: 1 }] },
  {
    identity: LEARNER,
    metadata: meta('learner'),
    tracks: [{ sid: 'TR_kid', type: 'AUDIO', source: 'MICROPHONE' }]
  },
  // A learner pretending to be the coach by identity still has the learner's token metadata.
  {
    identity: 'b0b0b0b0b0b0b0b0b0',
    metadata: 'not json',
    tracks: [{ sid: 'TR_odd', type: 'AUDIO', source: 'MICROPHONE' }]
  }
];
const sources = [
  { identity: COACH, kind: 'coach' as const },
  { identity: PHONE, kind: 'phone' as const },
  // Even if a learner were wrongly named, its track is never recorded.
  { identity: LEARNER, kind: 'coach' as const }
];
const none = { tracks: new Set<string>(), audioScreen: false };

describe('roomTracks', () => {
  it('reads audio and video tracks with their role; data and unknown roles are left out', () => {
    expect(roomTracks(participants).map((t) => `${t.role}:${t.source}:${t.sid}`)).toEqual([
      'coach:camera:TR_cam',
      'coach:microphone:TR_mic',
      'coach:screen_share:TR_scr',
      'phone:camera:TR_ph',
      'learner:microphone:TR_kid'
    ]);
  });
});

describe('egressPlan (FR-26, FR-32)', () => {
  it("records the coach's tracks and phone camera, one file each, plus audio and screen", () => {
    const plan = egressPlan(REC, roomTracks(participants), sources, none);
    expect(plan.map((r) => r.key)).toEqual([
      `live-recordings/${REC}/TR_cam.webm`,
      `live-recordings/${REC}/TR_mic.ogg`,
      `live-recordings/${REC}/TR_scr.webm`,
      `live-recordings/${REC}/TR_ph.webm`,
      `live-recordings/${REC}/audio-and-screen.mp4`
    ]);
    // No learner audio track is ever in a recording.
    const sids = plan.flatMap((r) =>
      r.version === 'full' ? [r.track.sid] : [r.audio.sid, r.screen.sid]
    );
    expect(sids).not.toContain('TR_kid');
    expect(sids).not.toContain('TR_odd');
  });

  it('skips what is already recorded, and waits for the screen before audio and screen', () => {
    const done = { tracks: new Set(['TR_cam', 'TR_mic', 'TR_scr', 'TR_ph']), audioScreen: true };
    expect(egressPlan(REC, roomTracks(participants), sources, done)).toEqual([]);
    const noScreen = roomTracks(participants).filter((t) => t.source !== 'screen_share');
    expect(egressPlan(REC, noScreen, sources, none).map((r) => r.version)).toEqual([
      'full',
      'full',
      'full'
    ]);
    expect(egressPlan('not-a-uuid', roomTracks(participants), sources, none)).toEqual([]);
  });

  it('asks the media server for a track file or a small audio-and-screen file', () => {
    const [first, ...rest] = egressPlan(REC, roomTracks(participants), sources, none);
    const last = rest.at(-1);
    if (!first || !last) throw new Error('no plan');
    expect(egressCall('room1', first)).toEqual({
      method: 'StartTrackEgress',
      body: {
        room_name: 'room1',
        track_id: 'TR_cam',
        file: { filepath: `live-recordings/${REC}/TR_cam.webm` }
      }
    });
    const composite = egressCall('room1', last);
    expect(composite.method).toBe('StartTrackCompositeEgress');
    expect(composite.body).toMatchObject({
      audio_track_id: 'TR_mic',
      video_track_id: 'TR_scr',
      advanced: { framerate: 15, video_bitrate: 600 }
    });
  });
});

describe('verifyWebhook', () => {
  const secret = 'a-secret-of-at-least-32-characters!!';
  const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url');
  const sign = (body: string, claims: object = {}, key = secret) => {
    const h = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const p = b64url(
      JSON.stringify({
        iss: 'key',
        exp: 2_000_000_000,
        sha256: createHash('sha256').update(body).digest('base64'),
        ...claims
      })
    );
    return `${h}.${p}.${createHmac('sha256', key).update(`${h}.${p}`).digest('base64url')}`;
  };
  const check = (body: string, authorization: string | null) =>
    verifyWebhook({
      body,
      authorization,
      apiKey: 'key',
      apiSecret: secret,
      now: 1_700_000_000_000
    });

  it('accepts only a webhook signed with our key for this body', async () => {
    const body = '{"event":"track_published"}';
    expect(await check(body, sign(body))).toBe(true);
    expect(await check(body, `Bearer ${sign(body)}`)).toBe(true);
    expect(await check(`${body} `, sign(body))).toBe(false);
    expect(await check(body, sign(body, {}, 'another-secret-of-32-characters-or-so'))).toBe(false);
    expect(await check(body, sign(body, { iss: 'other' }))).toBe(false);
    expect(await check(body, sign(body, { exp: 1_600_000_000 }))).toBe(false);
    expect(await check(body, null)).toBe(false);
    expect(await check(body, 'a.b')).toBe(false);
  });
});

describe('the size of an ended egress (LS-REC4b2a, FR-32)', () => {
  it('adds up the file results, given as numbers or strings of digits', () => {
    expect(egressBytes({ fileResults: [{ size: '5000000' }, { size: 2500 }] })).toBe(5002500);
    expect(egressBytes({ file: { size: '1234' } })).toBe(1234);
    expect(egressBytes({ fileResults: [], file: { size: 7 } })).toBe(7);
  });

  it('is unknown for anything else, never a guess', () => {
    expect(egressBytes(undefined)).toBeNull();
    expect(egressBytes({})).toBeNull();
    expect(egressBytes({ file: { size: -1 } })).toBeNull();
    expect(egressBytes({ file: { size: '12abc' } })).toBeNull();
    expect(egressBytes({ file: { size: 1.5 } })).toBeNull();
    expect(egressBytes({ fileResults: [{ size: '10' }, { size: 'x' }] })).toBeNull();
    expect(egressBytes({ file: { size: String(2 * 1024 ** 4) } })).toBeNull();
  });
});
