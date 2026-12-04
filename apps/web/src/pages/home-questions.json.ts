// The words of the weekly question for parents (parent engagement PE-2), read only by the notify
// service's daily job: each live lesson with a Try at home section, its grades, the lesson after
// it, and its home question in every language it has live; plus the national questions (reviewed
// only on the live site). Built from the same content as the pages, so withdrawn lessons are gone.
import type { APIRoute } from 'astro';
import homeQuestions from '../../../../content/home/questions.json';
import { hasHome } from '../lessons/home';
import { getLessons } from '../lessons/load';
import { localLesson } from '../lessons/translations';
import { siteLanguages } from '../site-languages';
import { hidden } from '../withdrawn';

export const GET: APIRoute = async () => {
  const all = await getLessons();
  const lessons: Record<
    string,
    {
      title: string;
      grades: number[];
      next: string | null;
      q: Record<string, string>;
    }
  > = {};
  for (const lesson of all) {
    if (hidden('lesson', lesson.id)) continue;
    const steps = [...(lesson.body ?? '').matchAll(/^##\s+(.+?)\s*$/gm)].map((h) =>
      (h[1] ?? '').trim()
    );
    if (!hasHome(steps) || !lesson.data.home_question) continue;
    const q: Record<string, string> = {};
    for (const { code } of siteLanguages) {
      const local = await localLesson(lesson, code, all);
      if (local.lang === code && local.data.home_question) q[code] = local.data.home_question;
    }
    lessons[lesson.id] = {
      title: lesson.data.title,
      grades: lesson.data.grades,
      next: lesson.data.next ?? null,
      q
    };
  }
  const national = homeQuestions.questions.filter(
    (x) => __RFA_SHOW_DRAFTS__ || x.reviewed_by !== null
  );
  return new Response(JSON.stringify({ lessons, national }), {
    headers: { 'content-type': 'application/json' }
  });
};
