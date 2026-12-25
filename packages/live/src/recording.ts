// Live session recording (spec docs/specs/live-sessions.md §4b, FR-26, FR-27; LS-REC1): which of
// a room's tracks a recording may hold. Only the coach is recorded: the coach's cameras, screen,
// voice and the shared code, and the phone cameras the coach added. A learner's or an observer's
// track is never recorded, whatever it is, and nothing is recorded that the session service
// didn't name as a source (`live_recording_sources`, migration 0465). The egress (LS-REC2) asks
// this before it records, so the rule is checked twice: in the database and here.

/** A track in the room, as the media server lists it. */
export interface RoomTrack {
  /** The participant's random identity (migration 0236). */
  identity: string;
  /** The participant's role, from its token. */
  role: 'coach' | 'cohost' | 'learner' | 'observer' | 'phone' | 'talker';
  source: 'camera' | 'microphone' | 'screen_share' | 'screen_share_audio' | 'data';
  /** The track's id on the media server. */
  sid: string;
}

/** A source the session service named (`live_recording_sources`). */
export interface RecordingSource {
  identity: string;
  kind: 'coach' | 'phone';
}

/** The sources a recording may take from each kind of participant. */
const ALLOWED: Record<RecordingSource['kind'], readonly RoomTrack['source'][]> = {
  coach: ['camera', 'microphone', 'screen_share', 'screen_share_audio', 'data'],
  phone: ['camera']
};

/**
 * The tracks to record: those of a named source whose role matches it (the coach for `coach`, a
 * phone camera for `phone`), and only the sources that kind may give. Everything else, every
 * learner's microphone above all, is left out.
 */
export function recordedTracks(
  tracks: readonly RoomTrack[],
  sources: readonly RecordingSource[]
): RoomTrack[] {
  const named = new Map(sources.map((s) => [s.identity, s.kind]));
  return tracks.filter((t) => {
    const kind = named.get(t.identity);
    if (!kind) return false;
    if (kind === 'coach' && t.role !== 'coach') return false;
    if (kind === 'phone' && t.role !== 'phone') return false;
    return ALLOWED[kind].includes(t.source);
  });
}

/**
 * How a learner's question or raised hand appears in a recording (FR-26): never a nickname or an
 * identity, only that a learner asked, and the question's words (which the coach may show).
 */
export interface RecordedQuestion {
  kind: 'question' | 'hand';
  body?: string;
}

export function recordedQuestion(q: {
  kind: 'question' | 'hand';
  body?: string | null;
}): RecordedQuestion {
  return q.kind === 'question' && q.body
    ? { kind: 'question', body: q.body.slice(0, 280) }
    : { kind: q.kind === 'question' ? 'question' : 'hand' };
}
