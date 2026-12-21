// Reports → Devices, use and boards, as CSV (IR-8d1): the same table, small groups in words.
import type { APIRoute } from 'astro';
import { canRunReports } from '../../lib/roles';
import { type UseCell, useCsv, useQuery } from '../../lib/use-report';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canRunReports(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const q = useQuery(url.searchParams, new Date().toISOString().slice(0, 10));
  const [min, res] = await Promise.all([
    locals.supabase.rpc('report_min_group'),
    locals.supabase.rpc('use_cells', {
      p_measure: q.measure,
      p_month: `${q.month}-01`,
      p_splits: q.splits,
      p_filters: q.filters
    })
  ]);
  if (res.error) return new Response(res.error.message, { status: 400 });
  return new Response(useCsv(q, (res.data ?? []) as UseCell[], Number(min.data ?? 10)), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="robots-for-all-${q.measure}-${q.month}.csv"`,
      'cache-control': 'no-store'
    }
  });
};
