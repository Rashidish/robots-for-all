// The published worlds by id, for the back office's issue editor (The Build TB-4): a mission board
// may only pick a world that is published here and not withdrawn. Ids only; no learner data.
import type { APIRoute } from 'astro';
import { worldIds, worldPublished } from '../lessons/worlds';
import { hidden } from '../withdrawn';

export const GET: APIRoute = () =>
  new Response(
    JSON.stringify(
      [...worldIds()].filter((id) => worldPublished(id) && !hidden('world', id)).sort()
    ),
    { headers: { 'content-type': 'application/json' } }
  );
