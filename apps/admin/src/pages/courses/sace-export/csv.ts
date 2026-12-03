// Courses → SACE report → download (teacher PD PD-9, TPD-5b): asks the certificate service for the
// file as the signed-in PD manager (their own session token, so the database checks the role and
// audits the export) and passes it straight to the browser. Nothing is stored or logged here.
import type { APIRoute } from 'astro';
import { CERT_URL } from 'astro:env/server';
import { canManageCourses } from '../../../lib/roles';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const back = (message: string) =>
  new Response(null, {
    status: 303,
    headers: { location: `/courses/sace-export/?failed=${encodeURIComponent(message)}` }
  });

export const POST: APIRoute = async ({ locals, request }) => {
  if (!canManageCourses(locals.roles)) return new Response('Not allowed.', { status: 403 });
  const form = await request.formData();
  const from = String(form.get('from') ?? '');
  const to = String(form.get('to') ?? '');
  if (!DAY.test(from) || !DAY.test(to)) return back('Choose the days.');
  const { data } = await locals.supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return back('Please sign in again.');
  let res: Response;
  try {
    res = await fetch(`${CERT_URL}/cert/sace-export`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ from, to })
    });
  } catch {
    return back('The certificate service did not answer. Try again in a minute.');
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { message?: string } | null;
    return back(body?.message ?? `The certificate service said no (${res.status}).`);
  }
  return new Response(res.body, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition':
        res.headers.get('content-disposition') ?? `attachment; filename="sace-report.csv"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
};
