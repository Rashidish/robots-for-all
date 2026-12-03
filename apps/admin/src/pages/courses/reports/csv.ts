// Courses → Reports → CSV (teacher PD spec §7): the same numbers as on screen, small groups as
// "fewer than N". Counts only, so no audit row (the SACE export, with numbers, is TPD-5b).
import type { APIRoute } from 'astro';
import { type CourseReportRow, courseReportCsv } from '../../../lib/courses';
import { canReadCourseReports } from '../../../lib/roles';

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const GET: APIRoute = async ({ locals, url }) => {
  if (!canReadCourseReports(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const from = url.searchParams.get('from') ?? '';
  const to = url.searchParams.get('to') ?? '';
  if (!DAY.test(from) || !DAY.test(to)) return new Response('Choose the days.', { status: 400 });
  const { data: min } = await locals.supabase.rpc('course_min_group');
  const r = await locals.supabase.rpc('course_report', { p_from: from, p_to: to });
  if (r.error) return new Response(r.error.message, { status: 400 });
  return new Response(courseReportCsv((r.data ?? []) as CourseReportRow[], Number(min ?? 10)), {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="robots-for-all-courses-${from}-${to}.csv"`,
      'cache-control': 'no-store'
    }
  });
};
