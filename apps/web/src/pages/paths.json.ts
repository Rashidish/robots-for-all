// The learning paths in this build (learn your way LW-14, LW-16): each path's id, name, level and
// its lessons in order with their titles. A group leader's path picker and the learner's page read
// it (LW-c3); kept offline by the service worker so the learner's next lesson shows without signal.
import type { APIRoute } from 'astro';
import { getLessons } from '../lessons/load';
import { getPaths, pathName } from '../paths/load';

export const GET: APIRoute = async () => {
  const titles = new Map((await getLessons()).map((l) => [l.id, l.data.title]));
  const paths = (await getPaths()).map((p) => ({
    id: p.id,
    name: pathName(p.id),
    level: p.level,
    lessons: p.lessons.map((id) => ({ id, title: titles.get(id) ?? id }))
  }));
  return new Response(JSON.stringify({ paths }), {
    headers: { 'content-type': 'application/json' }
  });
};
