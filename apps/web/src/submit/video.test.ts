// Video hand-ins on the phone (SUB-6b1): the recording's limits, the data estimate, the face
// check's frames, and sending a clip from the outbox (Wi-Fi only unless chosen otherwise).
import { describe, expect, it } from 'vitest';
import { clipHeader, type FileItem, type HandIn, type HandInStore, sendHandIns } from './outbox';
import {
  clipProblem,
  clipSeconds,
  estimateBytes,
  megabytes,
  pickType,
  plainType,
  QUALITY,
  qualityFor,
  sampleTimes
} from './video';

describe('video limits (SUB-6b1)', () => {
  it('chooses the quality, the format and estimates the data', () => {
    expect(qualityFor(2, 8)).toBe(QUALITY.low);
    expect(qualityFor(4, 4)).toBe(QUALITY.low);
    expect(qualityFor(4, 8)).toBe(QUALITY.normal);
    expect(qualityFor(undefined, undefined)).toBe(QUALITY.normal);
    expect(estimateBytes(15, QUALITY.normal, false)).toBe(1_500_000);
    expect(megabytes(estimateBytes(15, QUALITY.normal, true))).toBe('1.5 MB');
    expect(pickType((t) => t === 'video/mp4')).toBe('video/mp4');
    expect(pickType(() => false)).toBeNull();
    expect(plainType('video/webm;codecs=vp8')).toBe('video/webm');
    expect(plainType('video/ogg')).toBeNull();
  });

  it('looks at two frames a second and refuses long, big or faced clips', () => {
    expect(sampleTimes(2)).toEqual([0.25, 0.75, 1.25, 1.75]);
    expect(sampleTimes(30)).toHaveLength(30);
    expect(sampleTimes(0.2)).toHaveLength(1);
    const ok = { bytes: 1_000_000, duration: 12, type: 'video/webm' };
    expect(clipProblem(ok, 0)).toBeNull();
    expect(clipProblem(ok, 1)).toBe('faces');
    expect(clipProblem({ ...ok, duration: 16 }, 0)).toBe('too_long');
    expect(clipProblem({ ...ok, bytes: 3_000_000 }, 0)).toBe('too_big');
    expect(clipProblem({ ...ok, type: 'video/ogg' }, 0)).toBe('format');
    // A school's shorter clip length (MOD-g4bh).
    expect(clipProblem({ ...ok, duration: 9 }, 0, 8)).toBe('too_long');
    expect(clipProblem({ ...ok, duration: 8.4 }, 0, 8)).toBeNull();
  });
});

describe('sending a clip (SUB-6b1)', () => {
  const ID = 'a'.repeat(64);
  const clip = (mobile = false): FileItem => ({
    type: 'video',
    position: 8,
    bytes: new Uint8Array([0x1a, 0x45, 0xdf, 0xa3]),
    meta: {
      duration_s: 12.4,
      has_audio: false,
      face_check: 'passed',
      source: 'camera',
      captured_at: '2027-02-10T08:00:00Z',
      mobile_data: mobile
    }
  });
  const handIn = (f: FileItem): HandIn => ({
    id: ID,
    learner_id: 'l1',
    lesson: 'p2-mcu-01',
    recorded_at: '2027-02-10T08:00:00Z',
    items: [],
    files: [f],
    textSent: true,
    filesSent: []
  });
  const memory = (h: HandIn): HandInStore & { rows: Map<string, HandIn> } => {
    const rows = new Map([[h.id, h]]);
    return {
      rows,
      pending: async () => [...rows.values()],
      put: async (x) => void rows.set(x.id, x),
      remove: async (id) => void rows.delete(id)
    };
  };

  it('sends only the fields the files service takes', () => {
    expect(JSON.parse(clipHeader(ID, clip()))).toEqual({
      submission: ID,
      position: 8,
      duration_s: 12.4,
      has_audio: false,
      face_check: 'passed',
      source: 'camera',
      captured_at: '2027-02-10T08:00:00Z'
    });
  });

  it('waits for Wi-Fi unless the learner chose mobile data', async () => {
    const calls: string[] = [];
    const doFetch = (async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return new Response('{}', { status: 201 });
    }) as typeof fetch;
    const waiting = memory(handIn(clip()));
    expect(await sendHandIns(waiting, 'l1', 'tok', doFetch, true)).toMatchObject({ sent: 0 });
    expect(calls).toEqual([]);
    expect(waiting.rows.size).toBe(1);
    expect(await sendHandIns(waiting, 'l1', 'tok', doFetch, false)).toMatchObject({ sent: 1 });
    expect(calls).toEqual(['/files/video']);

    const chosen = memory(handIn(clip(true)));
    expect(await sendHandIns(chosen, 'l1', 'tok', doFetch, true)).toMatchObject({ sent: 1 });
  });
});

describe('the clip length in use (MOD-g4bh)', () => {
  it('takes the server value between 5 and 15 seconds, else 15', () => {
    expect(clipSeconds(8)).toBe(8);
    expect(clipSeconds(2)).toBe(5);
    expect(clipSeconds(40)).toBe(15);
    expect(clipSeconds(undefined)).toBe(15);
    expect(clipSeconds(Number.NaN)).toBe(15);
  });
});
