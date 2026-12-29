// Each Nugget's goal in words (nugget_<id>_goal), for the code editor's mission strip (code
// editor redesign CE-3). A small file of its own, fetched only when a Nugget opens the editor, so
// the editor's first visit doesn't carry every Nugget's words; kept offline by the service worker.
import type { APIRoute } from 'astro';
import { m } from '../../i18n';

export const GET: APIRoute = () => {
  const words = m as unknown as Record<string, unknown>;
  const goals: Record<string, string> = {};
  for (const [key, message] of Object.entries(words)) {
    if (/^nugget_[a-z0-9_]+_goal$/.test(key) && typeof message === 'function')
      goals[key] = String((message as () => string)());
  }
  return new Response(JSON.stringify(goals), {
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
};
