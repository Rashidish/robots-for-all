// LS-REC1 (live sessions FR-26): only the coach is recorded, never a learner.
import { describe, expect, it } from 'vitest';
import { recordedQuestion, recordedTracks, type RoomTrack } from './recording';

const COACH = 'c0c0c0c0c0c0c0c0c0';
const PHONE = 'f0f0f0f0f0f0f0f0f0';
const LEARNER = 'a1a1a1a1a1a1a1a1a1';
const COHOST = 'b2b2b2b2b2b2b2b2b2';

const room: RoomTrack[] = [
  { identity: COACH, role: 'coach', source: 'camera', sid: 'TR_1' },
  { identity: COACH, role: 'coach', source: 'microphone', sid: 'TR_2' },
  { identity: COACH, role: 'coach', source: 'screen_share', sid: 'TR_3' },
  { identity: COACH, role: 'coach', source: 'data', sid: 'TR_4' },
  { identity: PHONE, role: 'phone', source: 'camera', sid: 'TR_5' },
  { identity: LEARNER, role: 'learner', source: 'microphone', sid: 'TR_6' },
  { identity: COHOST, role: 'cohost', source: 'microphone', sid: 'TR_7' },
  { identity: COHOST, role: 'cohost', source: 'camera', sid: 'TR_8' }
];
const sources = [
  { identity: COACH, kind: 'coach' as const },
  { identity: PHONE, kind: 'phone' as const }
];

describe('recordedTracks (FR-26)', () => {
  it("records the coach's cameras, screen, voice and code, and the coach's phone camera", () => {
    expect(recordedTracks(room, sources).map((t) => t.sid)).toEqual([
      'TR_1',
      'TR_2',
      'TR_3',
      'TR_4',
      'TR_5'
    ]);
  });

  it('never records an audio track from anyone but the coach', () => {
    const audio = recordedTracks(room, sources).filter(
      (t) => t.source === 'microphone' || t.source === 'screen_share_audio'
    );
    expect(audio.every((t) => t.identity === COACH && t.role === 'coach')).toBe(true);
  });

  it("leaves a learner out even when a learner's identity is named as a source", () => {
    const wrong = [...sources, { identity: LEARNER, kind: 'coach' as const }];
    expect(recordedTracks(room, wrong).some((t) => t.role === 'learner')).toBe(false);
    const phoneWrong = [{ identity: LEARNER, kind: 'phone' as const }];
    expect(recordedTracks(room, phoneWrong)).toEqual([]);
  });

  it('a phone camera gives video only, and nothing is recorded without sources', () => {
    const phoneMic: RoomTrack = { identity: PHONE, role: 'phone', source: 'microphone', sid: 'X' };
    expect(recordedTracks([phoneMic], sources)).toEqual([]);
    expect(recordedTracks(room, [])).toEqual([]);
  });
});

describe('recordedQuestion (FR-26)', () => {
  it('keeps no nickname or identity, only the words', () => {
    const q = recordedQuestion({ kind: 'question', body: 'Why does the gear slip?' });
    expect(q).toEqual({ kind: 'question', body: 'Why does the gear slip?' });
    expect(Object.keys(recordedQuestion({ kind: 'hand' }))).toEqual(['kind']);
  });
});
