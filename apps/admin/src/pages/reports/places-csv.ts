// Reports → Where active users are, as CSV (IR-7b1): the same table, small groups in words.
import type { APIRoute } from 'astro';
import { type PlaceCell, placeQuery, placesCsv } from '../../lib/places';
import { canRunReports } from '../../lib/roles';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canRunReports(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const q = placeQuery(url.searchParams, new Date().toISOString().slice(0, 10));
  const [min, res] = await Promise.all([
    locals.supabase.rpc('report_min_group'),
    locals.supabase.rpc('place_cells', {
      p_month: `${q.month}-01`,
      p_splits: q.splits,
      p_filters: q.filters,
      p_measure: q.measure
    })
  ]);
  if (res.error) return new Response(res.error.message, { status: 400 });
  return new Response(placesCsv(q, (res.data ?? []) as PlaceCell[], Number(min.data ?? 10)), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="robots-for-all-places-${q.month}.csv"`,
      'cache-control': 'no-store'
    }
  });
};
