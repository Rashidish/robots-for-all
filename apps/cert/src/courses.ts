// Teacher courses TPD-2 (docs/specs/teacher-pd.md PD-7, PD-8), for a signed-in adult:
//   POST /cert/sace     {number, consent: true}   save (or replace) their SACE registration
//                       number, locked with the name key and bound to their account; or
//                       {remove: true} to remove it. The number is never echoed or logged.
//   POST /cert/sace-export {from, to}             the monthly SACE report (PD-9, TPD-5b), for the PD
//                       manager: the database checks the role and audits the export
//                       (sace_export_rows, migration 0046); this service opens each number and
//                       returns a CSV file. Only completions on days the course was endorsed.
//   POST /cert/course   {course, name, language?}  their certificate for a course, once the
//                       database agrees everything is done (migration 0044). The name is typed
//                       for each printing, drawn into the PDF and forgotten: it is never stored.
// The course's title, hours, modules and SACE endorsement come from the site's /courses.json.
import { decryptName, encryptName, fromBytea, toBytea } from './crypto';
import { type Deps, type Env, rpc } from './handler';
import { words } from './mail';
import { type CertificateData, drawPdf, type Fonts } from './pdf';

/** SACE registration numbers: digits only (spaces are dropped). People check: confirm with SACE. */
export const SACE_NUMBER = /^[0-9]{4,12}$/;
export const cleanSace = (input: unknown): string | null => {
  if (typeof input !== 'string') return null;
  const n = input.replace(/\s+/g, '');
  return SACE_NUMBER.test(n) ? n : null;
};

/** One course as the site publishes it (apps/web/src/pages/courses.json.ts). */
export interface SiteCourse {
  id: string;
  title: string;
  hours: number;
  modules: string[];
  endorsement: { points: number; from: string; to: string; reference?: string } | null;
}

/** The picture on every course certificate (drawn with the badge shapes, svg.ts). */
export const COURSE_PICTURE =
  '<svg viewBox="0 0 120 120"><g fill="#087e8b"><circle cx="60" cy="60" r="56"/></g>' +
  '<g fill="#ffffff"><circle cx="60" cy="60" r="49"/></g>' +
  '<g fill="none" stroke="#087e8b" stroke-width="5"><rect x="32" y="42" width="56" height="42"/>' +
  '<path d="M60 26 L60 42"/><path d="M44 84 L44 96"/><path d="M76 84 L76 96"/></g>' +
  '<g fill="#087e8b"><circle cx="60" cy="24" r="5"/><circle cx="48" cy="60" r="6"/>' +
  '<circle cx="72" cy="60" r="6"/><rect x="48" y="71" width="24" height="5"/></g></svg>';

const COURSE = /^[a-z]+(-[a-z]+)*$/;
const LANGUAGE = /^[a-z]{2,3}$/;

const json = (status: number, body: unknown = null) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
const fail = (status: number, message: string) => json(status, { message });

/** "SACE-endorsed, PD points N" only while the endorsement covers the day. */
export const endorsedOn = (c: SiteCourse, day: string): number | null =>
  c.endorsement && c.endorsement.from <= day && day <= c.endorsement.to
    ? c.endorsement.points
    : null;

export function dateIn(language: string, iso: string): string {
  for (const tag of [`${language}-ZA`, 'en-ZA']) {
    try {
      return new Date(`${iso}T12:00:00Z`).toLocaleDateString(tag, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Africa/Johannesburg'
      });
    } catch {
      // Try the next.
    }
  }
  return iso;
}

export async function sace(
  body: Record<string, unknown>,
  who: { id: string; token: string },
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps
): Promise<Response> {
  if (body['remove'] === true) {
    const r = await rpc(env, deps, 'remove_sace_number', {}, who.token);
    return r.ok ? json(204) : fail(r.status, r.message);
  }
  // Teachers, coaches and parents only: the database's own adult check, as the caller.
  const adult = await rpc<boolean>(env, deps, 'my_sace_saved', {}, who.token);
  if (!adult.ok) return fail(adult.status, adult.message);
  if (body['consent'] !== true) return fail(422, 'consent');
  const number = cleanSace(body['number']);
  if (!number) return fail(422, 'number');
  const version = Number(env.NAME_KEY_CURRENT);
  const key = keys.get(version);
  if (!key) return fail(500, 'the name key is not set up');
  const sealed = await encryptName(key, `sace:${who.id}`, number);
  const r = await rpc(env, deps, 'save_sace_number', {
    p_user: who.id,
    p_number: toBytea(sealed),
    p_key: version
  });
  return r.ok ? json(204) : fail(r.status, r.message);
}

export async function courseCertificate(
  body: Record<string, unknown>,
  who: { id: string; token: string },
  name: string | null,
  env: Env,
  deps: Deps,
  fonts: () => Promise<Fonts>
): Promise<Response> {
  const id = body['course'];
  if (typeof id !== 'string' || !COURSE.test(id)) return fail(400, 'which course?');
  if (!name) return fail(422, 'name');
  const language =
    typeof body['language'] === 'string' && LANGUAGE.test(body['language'])
      ? body['language']
      : 'en';
  const adult = await rpc<boolean>(env, deps, 'my_sace_saved', {}, who.token);
  if (!adult.ok) return fail(adult.status, adult.message);

  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const res = await deps.fetch(`${site}/courses.json`);
  if (!res.ok) return fail(502, 'courses');
  const course = ((await res.json()) as SiteCourse[]).find((c) => c.id === id);
  if (!course) return fail(404, 'which course?');

  const made = await rpc<{ code: string; issued_on: string }[]>(
    env,
    deps,
    'course_certificate_code',
    { p_user: who.id, p_course: course.id, p_modules: course.modules }
  );
  if (!made.ok) return fail(made.status === 403 ? 409 : made.status, made.message);
  const row = made.body[0];
  if (!row) return fail(502, 'try again');

  const w = (k: string, v: Record<string, string> = {}) => words(language, k, v);
  const points = endorsedOn(course, row.issued_on);
  const about = [
    w('course_cert_hours', { hours: String(course.hours) }),
    ...(points === null ? [] : [w('course_cert_sace', { points: String(points) })])
  ].join(' · ');
  const item: CertificateData = {
    name,
    badgeName: course.title,
    badgeAbout: about,
    badgeSvg: COURSE_PICTURE,
    label: 'Robots For All',
    date: dateIn(language, row.issued_on),
    code: row.code,
    words: {
      title: w('course_cert_title'),
      awardedTo: w('cert_awarded_to'),
      forBadge: w('course_cert_for'),
      awardedByRfa: w('verify_awarded_by_rfa'),
      check: w('cert_check')
    },
    site
  };
  const pdf = await drawPdf('certificate', [item], await fonts());
  return new Response(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="certificate-${course.id}.pdf"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

/**
 * The SACE export's columns. Provisional: SACE's own format is still to be confirmed (people
 * check B98); change only this list and saceCsv when it is.
 */
export const SACE_EXPORT_COLUMNS = [
  'SACE registration number',
  'Activity',
  'SACE activity reference',
  'PD points',
  'Date completed'
] as const;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);

export function saceCsv(rows: string[][]): string {
  return (
    [SACE_EXPORT_COLUMNS.join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n') + '\n'
  );
}

export async function saceExport(
  body: Record<string, unknown>,
  who: { id: string; token: string },
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const from = body['from'];
  const to = body['to'];
  if (typeof from !== 'string' || !DAY.test(from) || typeof to !== 'string' || !DAY.test(to)) {
    return fail(400, 'which days?');
  }
  // As the caller: the database checks the PD manager role, the period, and audits the export.
  const found = await rpc<
    {
      holder_id: string;
      number: string;
      key_version: number;
      course_id: string;
      completed_on: string;
    }[]
  >(env, deps, 'sace_export_rows', { p_from: from, p_to: to }, who.token);
  if (!found.ok) return fail(found.status, found.message);

  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const res = await deps.fetch(`${site}/courses.json`);
  if (!res.ok) return fail(502, 'courses');
  const courses = new Map(((await res.json()) as SiteCourse[]).map((c) => [c.id, c]));

  const rows: string[][] = [];
  let unreadable = 0;
  for (const r of found.body) {
    const course = courses.get(r.course_id);
    const points = course ? endorsedOn(course, r.completed_on) : null;
    if (!course || points === null) continue;
    const key = keys.get(r.key_version);
    let number = '';
    try {
      if (key) number = await decryptName(key, `sace:${r.holder_id}`, fromBytea(r.number));
    } catch {
      number = '';
    }
    if (!number) {
      unreadable++;
      continue;
    }
    rows.push([
      number,
      course.title,
      course.endorsement?.reference ?? '',
      String(points),
      r.completed_on
    ]);
  }
  return new Response(saceCsv(rows), {
    status: 200,
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="sace-report-${from}-${to}.csv"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      // How many numbers could not be opened (a key problem): never which ones.
      'x-unreadable': String(unreadable)
    }
  });
}
