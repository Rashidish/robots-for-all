// The Lookout talk kit (cyber spec CY-11): a 15-minute session for a club, a school, a foundation
// or a workplace, one per Book 3 chapter, built from that chapter's activity lesson: ask its home
// question, read its Cyber topic aloud, talk about the red flags, do its Try at home. The words
// come from the reviewed lessons and topics; the kit only orders them.

/** Book 3's activity lessons, in chapter order (cyber spec §5). */
export const BOOK3_LESSONS = [
  'p2-readend-01',
  'p2-heartbeat-01',
  'p2-callback-01',
  'p2-lookalike-01',
  'p2-double-01',
  'p2-cheap-01',
  'p2-lockbox-01'
] as const;

/** The four parts of a session and their minutes (15 in all). */
export const TALK_STEPS = [
  { step: 'ask', minutes: 2 },
  { step: 'read', minutes: 3 },
  { step: 'talk', minutes: 5 },
  { step: 'do', minutes: 5 }
] as const;

export interface TalkLesson {
  id: string;
  cyber: readonly string[];
  home_question?: string | undefined;
}

export interface TalkSession {
  chapter: number;
  lesson: string;
  topic: string;
  question: string;
}

/**
 * One session per Book 3 lesson that is on the site, in chapter order. A lesson without a Cyber
 * topic or a home question can't make a session and is left out.
 */
export function talkSessions(lessons: readonly TalkLesson[]): TalkSession[] {
  const byId = new Map(lessons.map((l) => [l.id, l]));
  return BOOK3_LESSONS.flatMap((id, i) => {
    const l = byId.get(id);
    const topic = l?.cyber[0];
    if (!l || !topic || !l.home_question) return [];
    return [{ chapter: i + 1, lesson: id, topic, question: l.home_question }];
  });
}
