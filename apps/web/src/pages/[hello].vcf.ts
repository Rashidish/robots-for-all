// "Save my contact" (staff kit SK-1, spec §2): /<slug>.vcf, a vCard 3.0 for each active staff
// page. Cloudflare Pages sends it as text/vcard, as a download (src/hello/integration.ts). A
// leaver's page has none (spec §1).
import type { APIRoute, GetStaticPaths } from 'astro';
import { staffPages } from '../hello/pages';
import { vcard } from '../hello/vcard';

export const getStaticPaths = (() =>
  staffPages()
    .filter((p) => p.status === 'active')
    .map((p) => ({ params: { hello: p.slug }, props: { page: p } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ props }) =>
  new Response(vcard((props as { page: Parameters<typeof vcard>[0] }).page), {
    headers: { 'Content-Type': 'text/vcard; charset=utf-8' }
  });
