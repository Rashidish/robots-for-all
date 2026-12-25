// LS-REC2a (live sessions FR-26, FR-32): what the egress records, read from the media server's
// lists and webhooks; never a learner's track.
import { createHash, createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { egressRequest, planEgress, readHook, roomTracks, verifyHook } from './egress';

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
      { sid: 'TR_cam', source: 'CAMERA' },
      { sid: 'TR_mic', source: 'MICROPHONE' }
    ]
  },
  { identity: PHONE, metadata: meta('phone'), tracks: [{ sid: 'TR_ph', source: 1 }] },
  // A learner the coach allowed to talk, wrongly named as a source below.
  {
    identity: LEARNER,
    metadata: meta('learner'),
    tracks: [{ sid: 'TR_kid', source: 'MICROPHONE' }]
  },
  // Metadata that can't be read counts as a learner.
  { identity: 'd0d0d0d0d0d0d0d0d0', metadata: '{', tracks: [{ sid: 'TR_x', source: 'CAMERA' }] }
];
const sources = [
  { identity: COACH, kind: 'coach' as const },
  { identity: PHONE, kind: 'phone' as const },
  { identity: LEARNER, kind: 'coach' as const }
];

describe('roomTracks', () => {
  it('reads sources and roles; unreadable roles are learners', () => {
    const t = roomTracks(participants);
    expect(t.map((x) => [x.sid, x.role, x.source])).toEqual([
      ['TR_cam', 'coach', 'camera'],
      ['TR_mic', 'coach', 'microphone'],
      ['TR_ph', 'phone', 'camera'],
      ['TR_kid', 'learner', 'microphone'],
      ['TR_x', 'learner', 'camera']
    ]);
  });
});

describe('planEgress (FR-26, FR-32)', () => {
  const tracks = roomTracks(participants);

  it("records each of the coach's tracks once and never a learner's, plus the audio version", () => {
    const plan = planEgress(REC, tracks, sources, [], 7);
    expect(plan.stop).toEqual([]);
    expect(plan.start.map((s) => s.key)).toEqual([
      `live/${REC}/track-TR_cam.webm`,
      `live/${REC}/track-TR_mic.ogg`,
      `live/${REC}/track-TR_ph.webm`,
      `live/${REC}/version-7.mp4`
    ]);
    const all = JSON.stringify(plan);
    expect(all).not.toContain('TR_kid');
    expect(all).not.toContain('TR_x');
  });

  it('skips tracks already recorded; a new screen replaces the audio-only version', () => {
    const active = [
      { egress_id: 'EG_1', kind: 'track' as const, track_sid: 'TR_cam', audio_sid: null },
      { egress_id: 'EG_2', kind: 'track' as const, track_sid: 'TR_mic', audio_sid: null },
      { egress_id: 'EG_3', kind: 'track' as const, track_sid: 'TR_ph', audio_sid: null },
      { egress_id: 'EG_v', kind: 'audio_screen' as const, track_sid: null, audio_sid: 'TR_mic' }
    ];
    expect(planEgress(REC, tracks, sources, active, 8)).toEqual({ start: [], stop: [] });
    const screen = {
      identity: COACH,
      role: 'coach' as const,
      source: 'screen_share' as const,
      sid: 'TR_scr'
    };
    const plan = planEgress(REC, [...tracks, screen], sources, active, 9);
    expect(plan.stop).toEqual(['EG_v']);
    expect(plan.start.map((s) => s.key)).toEqual([
      `live/${REC}/track-TR_scr.webm`,
      `live/${REC}/version-9.mp4`
    ]);
    const version = plan.start[1];
    expect(version?.kind === 'audio_screen' && version.screen?.sid).toBe('TR_scr');
  });

  it('records nothing without sources (the switch off, or not recording)', () => {
    expect(planEgress(REC, tracks, [], [], 1)).toEqual({ start: [], stop: [] });
  });
});

describe('egressRequest', () => {
  const bucket = { endpoint: 'https://r2.example', bucket: 'rec', accessKey: 'k', secret: 's' };
  it('writes each track to our bucket, and the version small', () => {
    const [track, , , version] = planEgress(REC, roomTracks(participants), sources, [], 1).start;
    if (!track || !version) throw new Error('plan');
    expect(egressRequest('room1', track, bucket)).toEqual({
      method: 'StartTrackEgress',
      body: {
        room_name: 'room1',
        track_id: 'TR_cam',
        file: {
          filepath: `live/${REC}/track-TR_cam.webm`,
          s3: {
            access_key: 'k',
            secret: 's',
            region: 'auto',
            endpoint: 'https://r2.example',
            bucket: 'rec',
            force_path_style: true
          }
        }
      }
    });
    const v = egressRequest('room1', version, bucket);
    expect(v.method).toBe('StartTrackCompositeEgress');
    expect(v.body).toMatchObject({ audio_track_id: 'TR_mic', advanced: { framerate: 10 } });
    expect(v.body).not.toHaveProperty('video_track_id');
  });
});

describe('readHook', () => {
  const room = 'ab'.repeat(16);
  it('reads published tracks and ended egresses', () => {
    expect(readHook({ event: 'track_published', room: { name: room } })).toEqual({
      kind: 'changed',
      room
    });
    expect(readHook({ event: 'track_published', room: { name: '../x' } })).toEqual({
      kind: 'other'
    });
    expect(
      readHook({
        event: 'egress_ended',
        egressInfo: { egressId: 'EG_1', status: 'EGRESS_COMPLETE', fileResults: [{ size: '1200' }] }
      })
    ).toEqual({ kind: 'ended', egress: 'EG_1', ok: true, bytes: 1200 });
    expect(
      readHook({ event: 'egress_ended', egressInfo: { egressId: 'EG_2', status: 'EGRESS_FAILED' } })
    ).toEqual({ kind: 'ended', egress: 'EG_2', ok: false, bytes: null });
    expect(
      readHook({
        event: 'egress_updated',
        egressInfo: { egressId: 'EG_3', status: 'EGRESS_ACTIVE' }
      })
    ).toEqual({ kind: 'other' });
    expect(readHook({ event: 'room_finished' })).toEqual({ kind: 'other' });
  });
});

describe('verifyHook', () => {
  const secret = 'a-secret-of-at-least-32-characters!!';
  const now = 1_700_000_000_000;
  const sign = (body: string, claims: object = {}, key = secret) => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const sha256 = createHash('sha256').update(body).digest('base64');
    const head = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
      iss: 'key',
      exp: now / 1000 + 300,
      sha256,
      ...claims
    })}`;
    return `${head}.${createHmac('sha256', key).update(head).digest('base64url')}`;
  };
  const check = (auth: string | null, body: string) =>
    verifyHook({ auth, body, apiKey: 'key', apiSecret: secret, now });

  it('accepts only our signature over this body, in its time', async () => {
    const body = '{"event":"track_published"}';
    expect(await check(sign(body), body)).toBe(true);
    expect(await check(sign(body), `${body} `)).toBe(false);
    expect(await check(sign(body, {}, 'another-secret-of-32-characters!!!!'), body)).toBe(false);
    expect(await check(sign(body, { iss: 'other' }), body)).toBe(false);
    expect(await check(sign(body, { exp: now / 1000 - 600 }), body)).toBe(false);
    expect(await check(null, body)).toBe(false);
    expect(await check('a.b', body)).toBe(false);
  });
});
