// A lesson as the AI helper reads it (M6 spec FR-12, §6): the words already on the lesson page
// (English source: title, grades, parts, safety, outcomes, concepts, body with teacher notes) and
// their hash. Fetched only by the helper service on our own domain; not precached, never linked.
// Withdrawn lessons are left out of production like their pages.
import type { APIRoute, GetStaticPaths } from 'astro';
import { say } from '../../guides/page';
import { toolGuides } from '../../guides/load';
import { helperLesson } from '../../lessons/helper';
import { featureOn } from '../../site';
import { getLessons, type LessonEntry } from '../../lessons/load';
import { hidden } from '../../withdrawn';

export const getStaticPaths: GetStaticPaths = async () => {
  const lessons = await getLessons();
  return lessons
    .filter((lesson) => !hidden('lesson', lesson.id))
    .map((lesson) => ({ params: { id: lesson.id }, props: { lesson } }));
};

/**
 * The live How do I…? tasks of the tool on the lesson's page (guides GD-10): words only, so the
 * helper can give their steps and point to one for Show me. Not in the hash: a guide changing
 * doesn't redraft the lesson's Common questions.
 */
const guidesFor = (lesson: LessonEntry) =>
  lesson.data.lab && featureOn('guides')
    ? toolGuides('lab', __RFA_SHOW_DRAFTS__, say)
        .filter((g) => g.kind === 'task')
        .map((g) => ({ tool: 'lab', id: g.id, title: g.title, steps: g.steps.map((s) => s.say) }))
    : [];

export const GET: APIRoute = ({ props }) => {
  const { lesson } = props as { lesson: LessonEntry };
  const guides = guidesFor(lesson);
  const body = { ...helperLesson(lesson), ...(guides.length ? { guides } : {}) };
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json' }
  });
};
