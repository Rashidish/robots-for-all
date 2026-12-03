// Reports → CSV (impact reporting §6): the same report as on screen, small groups as "fewer than N".
import type { APIRoute } from 'astro';
import { type CellsClient, runReport, specFromForm, toCsv } from '../../lib/reports';
import { canRunReports } from '../../lib/roles';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canRunReports(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const { spec, problems } = specFromForm(url.searchParams);
  if (problems.length > 0) return new Response(problems.join(' '), { status: 400 });
  const { data } = await locals.supabase.rpc('report_min_group');
  const tables = await runReport(locals.supabase as unknown as CellsClient, spec);
  return new Response(toCsv(tables, Number(data ?? 10)), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="robots-for-all-report-${spec.value || 'custom'}.csv"`,
      'cache-control': 'no-store'
    }
  });
};
