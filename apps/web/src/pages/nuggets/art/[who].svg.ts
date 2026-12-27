// Placeholder pictures of Mpho and Bona (nuggets NG-20): /nuggets/art/mpho.svg and bona.svg, drawn
// when the site is built from the Junior stories' rhino and bird (content/junior/stories), until
// RaF Marketing's own pictures arrive. No words in them; served from our own site.
import type { APIRoute, GetStaticPaths } from 'astro';
import { storyCharacters } from '../../../junior/stories';
import { adventureShown } from '../../../site';

/** Who each placeholder is drawn from. */
export const ART = { mpho: 'rhino', bona: 'bird' } as const;

export const getStaticPaths: GetStaticPaths = () =>
  adventureShown() ? Object.keys(ART).map((who) => ({ params: { who } })) : [];

const esc = (s: string) => s.replace(/[<>&"]/g, '');

export const GET: APIRoute = ({ params }) => {
  const from = ART[params['who'] as keyof typeof ART];
  const character = storyCharacters().find((c) => c.id === from);
  const shapes = (character?.shapes ?? [])
    .map((s) => `<path d="${esc(s.d)}" fill="${esc(s.fill)}"/>`)
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">${shapes}</svg>`;
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml' } });
};
