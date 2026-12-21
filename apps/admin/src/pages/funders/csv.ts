// Partners and funders → CSV (funders register FR-26): the register's view as on screen, for owners.
import type { APIRoute } from 'astro';
import {
  type FunderRow,
  fundersCsv,
  isView,
  sortForView,
  todaySA,
  viewRows
} from '../../lib/funders';
import { canManagePeople } from '../../lib/roles';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canManagePeople(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const params = url.searchParams;
  const v = params.get('view');
  const view = isView(v) ? v : 'all';
  const filters = {
    kind: params.get('kind') ?? '',
    tag: params.get('tag') ?? '',
    region: params.get('region') ?? ''
  };
  const [{ data, error }, { data: labels }] = await Promise.all([
    locals.supabase.rpc('fr_register'),
    locals.supabase.rpc('fr_labels')
  ]);
  if (error) return new Response(error.message, { status: 400 });
  const tags = Object.fromEntries(
    ((labels as { fit_tags?: { id: string; label: string }[] } | null)?.fit_tags ?? []).map((t) => [
      t.id,
      t.label
    ])
  );
  const today = todaySA();
  const rows = sortForView(viewRows((data ?? []) as FunderRow[], view, filters, today), view);
  return new Response(fundersCsv(rows, tags), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="robots-for-all-funders-${view}-${today}.csv"`,
      'cache-control': 'no-store'
    }
  });
};
