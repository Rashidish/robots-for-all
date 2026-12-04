// The week's question for a class as the teacher sees it (parent engagement PE-6), worked out the
// same way as the notify service's daily job (apps/notify/src/weekly.ts): the teacher's choice,
// the lesson recorded this week, the lesson after the last one recorded, else the national one.

export interface HomeLessons {
  [id: string]: { title: string; grades: number[]; next: string | null; q: Record<string, string> };
}

export interface WeekPlan {
  week: string;
  lesson: string | null;
  off: boolean;
  school_off: boolean;
  recent_lesson: string | null;
  last_lesson: string | null;
  sent: number;
  replies: { did_it: number; not_yet: number; help: number } | null;
  help: { nickname: string; lesson: string | null; at: string }[];
}

/** The lesson and question this week in `lang` (else English), or no lesson (national). */
export function planned(
  plan: WeekPlan,
  lessons: HomeLessons,
  lang = 'en'
): { lesson: string | null; question: string } {
  const lesson =
    plan.lesson ??
    plan.recent_lesson ??
    (plan.last_lesson ? (lessons[plan.last_lesson]?.next ?? null) : null);
  const q = lesson ? lessons[lesson]?.q : undefined;
  const question = q?.[lang] ?? q?.['en'];
  return lesson && question ? { lesson, question } : { lesson: null, question: '' };
}
