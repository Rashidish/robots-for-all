// The weekly question (parent engagement PE-2, PE-5, PE-6): once a day at 17:00 South African
// time, the parents whose chosen day it is get one question for the week, written to their inbox
// and queued on their first channel. For each child the question comes from, in order: the
// teacher's choice for the week, the lesson the class recorded in the last seven days, the lesson
// after the last one it recorded, else the national question for the child's grade band. A week
// or school switched off sends nothing for that child. With two children, the class question from
// a lesson recorded this week wins, then any class question, then the national one; one message.

export interface HomeWords {
  lessons: Record<string, { grades: number[]; next: string | null; q: Record<string, string> }>;
  national: {
    week: string;
    band: string;
    question: Record<string, string>;
    lesson: string | null;
  }[];
}

export interface DueChild {
  week: string;
  user_id: string;
  learner_id: string;
  grade: number;
  language: string;
  class_id: string | null;
  class_language: string | null;
  lesson: string | null;
  off: boolean;
  recent_lesson: string | null;
  last_lesson: string | null;
}

export interface Question {
  user: string;
  learner: string;
  lesson: string | null;
  body: string;
  language: string;
  /** 0: a lesson the class recorded this week or the teacher chose; 1: other class; 2: national. */
  rank: number;
}

export function bandOf(grade: number): string {
  if (grade <= 2) return 'R-2';
  if (grade <= 4) return '3-4';
  if (grade <= 6) return '5-6';
  if (grade <= 9) return '7-9';
  return '10-12';
}

/** The question for one child, or null (switched off, or nothing to ask). */
export function questionFor(child: DueChild, words: HomeWords): Question | null {
  if (child.off) return null;
  const lang = child.language || 'en';
  const say = (q: Record<string, string>) =>
    q[lang]
      ? { body: q[lang], language: lang }
      : q['en']
        ? { body: q['en'], language: 'en' }
        : null;
  if (child.class_id) {
    const chosen = child.lesson ?? child.recent_lesson;
    const lesson =
      chosen ?? (child.last_lesson ? (words.lessons[child.last_lesson]?.next ?? null) : null);
    const w = lesson ? words.lessons[lesson] : undefined;
    const said = w ? say(w.q) : null;
    if (lesson && said)
      return {
        user: child.user_id,
        learner: child.learner_id,
        lesson,
        ...said,
        rank: chosen ? 0 : 1
      };
  }
  const n = words.national.find((x) => x.week === child.week && x.band === bandOf(child.grade));
  const said = n ? say(n.question) : null;
  return n && said
    ? { user: child.user_id, learner: child.learner_id, lesson: n.lesson, ...said, rank: 2 }
    : null;
}

/** One question per parent (PE-5), from all their children's rows. */
export function questionsFor(rows: readonly DueChild[], words: HomeWords): Question[] {
  const best = new Map<string, Question>();
  for (const row of rows) {
    const q = questionFor(row, words);
    const had = best.get(row.user_id);
    if (q && (!had || q.rank < had.rank)) best.set(row.user_id, q);
  }
  return [...best.values()];
}

/** Quiet hours (PE-5, default 19:00 to 07:00 South African time): nothing is sent then. */
export function quiet(now: Date, from = 19, to = 7): boolean {
  const hour = (now.getUTCHours() + 2) % 24;
  return from > to ? hour >= from || hour < to : hour >= from && hour < to;
}
