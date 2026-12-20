// The Build's mission board pictures (TB-4): /build/worlds/<id>.svg for every published world that
// isn't withdrawn, drawn when the site is built (src/thebuild/world-picture.ts).
import type { APIRoute, GetStaticPaths } from 'astro';
import { worldIds, worldPublished } from '../../../lessons/worlds';
import { hidden } from '../../../withdrawn';
import { worldPicture } from '../../../thebuild/world-picture';

const files = import.meta.glob<unknown>('../../../../../../content/worlds/*.json', {
  eager: true,
  import: 'default'
});

export const getStaticPaths: GetStaticPaths = () =>
  [...worldIds()]
    .filter((id) => worldPublished(id) && !hidden('world', id))
    .map((id) => ({ params: { id } }));

export const GET: APIRoute = ({ params }) => {
  const spec = Object.values(files).find((s) => (s as { id?: unknown }).id === params['id']);
  return new Response(worldPicture(spec), { headers: { 'content-type': 'image/svg+xml' } });
};
