// The Try it challenges a teacher or parent can set for a class (machines spec TI-14, TI-c2c1),
// with their topic's title and the targets the class can be given. Only what the "Set Try it
// challenges" panel needs: the challenges themselves stay in each topic's page.
import type { APIRoute } from 'astro';
import { getMachines } from '../machines/load';
import { showDrafts } from '../lessons/load';
import { topicTryIt, tryItTopics } from '../tryit/load';

export const GET: APIRoute = async () => {
  const titles = new Map((await getMachines()).map((m) => [m.data.id, m.data.title]));
  const topics = tryItTopics(showDrafts).map((topic) => ({
    topic,
    title: titles.get(topic) ?? topic,
    challenges: (topicTryIt(topic, showDrafts)?.challenges ?? []).map((c) => ({
      id: c.id,
      targets: c.targets,
      percent: c.percent ?? false
    }))
  }));
  return new Response(JSON.stringify({ topics }), {
    headers: { 'content-type': 'application/json' }
  });
};
