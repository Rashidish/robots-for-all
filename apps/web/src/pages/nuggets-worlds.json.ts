// The worlds the Nugget builder offers (nuggets NG-7, NG-h1): every published world (any world on
// the drafts preview) whose id fits a Nugget link, its challenge in words, and whether it has a
// goal the editor can tick. Empty while the builder is off.
import type { APIRoute } from 'astro';
import { m } from '../i18n';
import { nuggetsBuilderShown } from '../site';
import { buildWorld, worldReview } from '../../../../packages/sim/src/index';
import type { BuilderWorld } from '../nuggets/builder';

const files = import.meta.glob<unknown>('../../../../content/worlds/*.json', {
  eager: true,
  import: 'default'
});

const say = (key: string | undefined): string =>
  (key && (m as unknown as Record<string, (() => string) | undefined>)[key]?.()) || '';

export const GET: APIRoute = () => {
  const worlds: BuilderWorld[] = [];
  if (nuggetsBuilderShown()) {
    for (const spec of Object.values(files)) {
      if (!__RFA_SHOW_DRAFTS__ && worldReview(spec).status !== 'published') continue;
      let world;
      try {
        world = buildWorld(spec);
      } catch {
        continue;
      }
      if (!/^[a-z]+(-[a-z]+)*$/.test(world.id)) continue;
      const challenge = (spec as { challenge?: string }).challenge;
      worlds.push({ id: world.id, words: say(challenge), goal: world.goal !== null });
    }
    worlds.sort((a, b) => a.id.localeCompare(b.id));
  }
  return new Response(JSON.stringify({ worlds }), {
    headers: { 'content-type': 'application/json' }
  });
};
