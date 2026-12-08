// The bottom menu's icons as one sprite at /icons/nav.svg (brand §5b). The menu is on every page,
// so its icons are fetched once and cached (the service worker keeps icons/ for offline) instead
// of being repeated in every page's HTML; this keeps the Junior page within its size budget.
import type { APIRoute } from 'astro';
import { navSprite } from '../../brand-icons';

export const GET: APIRoute = () =>
  new Response(navSprite(), { headers: { 'content-type': 'image/svg+xml' } });
