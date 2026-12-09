// The live lessons by id, for the back office's "Draft from this month" (newsletter NL-c1): it
// names the lessons a reviewer approved in the month. English titles only; no learner data.
import type { APIRoute } from 'astro';
import { getLessons } from '../lessons/load';
import { hidden } from '../withdrawn';

export const GET: APIRoute = async () => {
  const lessons = (await getLessons()).filter((l) => !hidden('lesson', l.id));
  return new Response(
    JSON.stringify(
      lessons.map((l) => ({
        id: l.id,
        title: l.data.title,
        phase: l.data.phase,
        grades: l.data.grades
      }))
    ),
    { headers: { 'content-type': 'application/json' } }
  );
};
