// Modules → Report → CSV (docs/specs/modules.md MOD-20): the organisations table as on screen,
// small counts as "fewer than N". Owners only.
import type { APIRoute } from 'astro';
import {
  isKind,
  isPackageId,
  moduleReportCsv,
  type ModuleReportRow,
  reportPeriod
} from '../../../lib/modules';
import { canManagePeople } from '../../../lib/roles';

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canManagePeople(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const params = url.searchParams;
  const { from, to, problem } = reportPeriod(params);
  if (problem) return new Response(problem, { status: 400 });
  const kind = params.get('kind') ?? '';
  const pack = params.get('package') ?? '';
  const page = Math.max(0, Math.floor(Number(params.get('page') ?? 0)) || 0);
  const { data, error } = await locals.supabase.rpc('module_report', {
    p_from: from,
    p_to: to,
    p_kind: isKind(kind) ? kind : null,
    p_package: pack === '-' || isPackageId(pack) ? pack : null,
    p_offset: page * 500
  });
  if (error) return new Response(error.message, { status: 400 });
  const { data: min } = await locals.supabase.rpc('report_min_group');
  return new Response(moduleReportCsv((data ?? []) as ModuleReportRow[], Number(min ?? 10)), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="robots-for-all-modules-${from}-${to}.csv"`,
      'cache-control': 'no-store'
    }
  });
};
