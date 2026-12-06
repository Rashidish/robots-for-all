// The record sheet and the SA-SAMS capture sheet (assessment ASM-6b2, ASM-6b3, FR-F1, FR-R3, §4.6),
// for a class's teacher or the school's DH or principal, with a recent sign-in:
//   POST /cert/record-sheet {class, language?}   a PDF: per learner the Learner ID and full name,
//                       each formal task's result and an empty column for support comments.
//   POST /cert/sa-sams {class, language?}        a PDF: the same with the admission number, where
//                       the school keeps them, for capture into SA-SAMS.
//   POST /cert/admission {class, learner, number} locks an admission number (null removes it).
// The database refuses while the `named_records` legal switch is off (migration 0091; off until
// the lawyer signs off) and logs every print (migrations 0092, 0093). Names and admission numbers
// are opened here in memory, drawn into the PDF and forgotten: never logged, stored or sent
// anywhere else.
import { PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { decryptName, encryptName, fromBytea, toBytea } from './crypto';
import { type Deps, type Env, rpc } from './handler';
import { words } from './mail';
import type { Fonts } from './pdf';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

interface Result {
  title: string | null;
  slot: string;
  due: string | null;
  status: 'marked' | 'excused' | 'missing' | null;
  percent: number | null;
}
export interface SheetRow {
  learner_id: string;
  learner_code: string;
  certificate_name: string | null;
  key_version: number | null;
  results: Result[];
  admission_id?: string | null;
  admission_number?: string | null;
  admission_key?: number | null;
  class_name: string;
  school: string;
  grade: number;
}

export type SheetKind = 'record' | 'sa_sams';
interface Line {
  code: string;
  name: string;
  admission: string;
  results: Result[];
}

/** What a result cell shows: the rounded %, or the kind of non-submission, or a dash. */
export function cell(r: Result | undefined, w: (k: string) => string): string {
  if (!r || r.status === null) return '–';
  if (r.status === 'marked') return `${Math.floor((r.percent ?? 0) + 0.5)}%`;
  return w(r.status === 'excused' ? 'records_excused' : 'records_missing');
}

const INK = rgb(0.1, 0.1, 0.1);
const LINE = rgb(0.6, 0.6, 0.6);

function fit(font: PDFFont, text: string, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, size) > width) t = t.slice(0, -1);
  return `${t}…`;
}

/** Draws a sheet: A4 landscape, a header on every page, 20 learners a page. */
export async function drawRecordSheet(
  rows: Line[],
  head: { school: string; className: string; grade: number; printed: string },
  w: (k: string, v?: Record<string, string>) => string,
  fonts: Fonts,
  kind: SheetKind = 'record'
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fonts.regular, { subset: true });
  const bold = await doc.embedFont(fonts.bold, { subset: true });
  const tasks = rows[0]?.results ?? [];
  const W = 842;
  const H = 595;
  const M = 28;
  const idW = 100;
  const nameW = 170;
  // The record sheet ends with support comments; the SA-SAMS sheet has the admission number.
  const extraW = 110;
  const title = kind === 'record' ? 'records_title' : 'records_sa_sams_title';
  const taskW = tasks.length ? Math.max(40, (W - 2 * M - idW - nameW - extraW) / tasks.length) : 0;
  const rowH = 20;
  const perPage = 20;
  const size = 9;

  const header = (page: PDFPage, n: number, of: number) => {
    page.drawText(w(title), { x: M, y: H - M - 14, size: 14, font: bold, color: INK });
    page.drawText(
      fit(
        regular,
        w('records_head', {
          school: head.school,
          class: head.className,
          grade: String(head.grade)
        }),
        10,
        W - 2 * M
      ),
      { x: M, y: H - M - 30, size: 10, font: regular, color: INK }
    );
    page.drawText(w('records_footer', { date: head.printed, page: String(n), of: String(of) }), {
      x: M,
      y: M - 10,
      size: 8,
      font: regular,
      color: INK
    });
    const y = H - M - 56;
    let x = M;
    const th = (text: string, width: number) => {
      page.drawText(fit(bold, text, size, width - 4), {
        x: x + 2,
        y,
        size,
        font: bold,
        color: INK
      });
      x += width;
    };
    th(w('records_learner_id'), idW);
    th(w('records_name'), nameW);
    if (kind === 'sa_sams') th(w('records_admission'), extraW);
    for (const t of tasks) th(t.title ?? t.slot, taskW);
    if (kind === 'record') th(w('records_comments'), extraW);
    page.drawLine({
      start: { x: M, y: y - 6 },
      end: { x: W - M, y: y - 6 },
      thickness: 0.8,
      color: INK
    });
    return y - 6;
  };

  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  for (let p = 0; p < pages; p++) {
    const page = doc.addPage([W, H]);
    let y = header(page, p + 1, pages);
    for (const r of rows.slice(p * perPage, (p + 1) * perPage)) {
      y -= rowH;
      let x = M;
      const td = (text: string, width: number) => {
        page.drawText(fit(regular, text, size, width - 4), {
          x: x + 2,
          y: y + 6,
          size,
          font: regular,
          color: INK
        });
        x += width;
      };
      td(r.code, idW);
      td(r.name, nameW);
      if (kind === 'sa_sams') td(r.admission, extraW);
      tasks.forEach((t, i) =>
        td(cell(r.results[i] ?? r.results.find((x) => x.slot === t.slot), w), taskW)
      );
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
    }
  }
  doc.setTitle(w(title));
  doc.setProducer('Robots For All');
  return doc.save();
}

const open = async (
  keys: Map<number, CryptoKey>,
  version: number | null | undefined,
  sealed: string | null | undefined,
  bound: string
): Promise<string> => {
  const key = version === null || version === undefined ? undefined : keys.get(version);
  if (!key || !sealed) return '';
  try {
    return await decryptName(key, bound, fromBytea(sealed));
  } catch {
    // A value that does not open is left blank, never guessed.
    return '';
  }
};

export async function recordSheet(
  body: Record<string, unknown>,
  who: { id: string },
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps,
  fonts: () => Promise<Fonts>,
  kind: SheetKind = 'record'
): Promise<Response> {
  const cls = body['class'];
  if (typeof cls !== 'string' || !UUID.test(cls)) return fail(400, 'which class?');
  const language =
    typeof body['language'] === 'string' && /^[a-z]{2,3}$/.test(body['language'])
      ? body['language']
      : 'en';
  // As the service, on behalf of the caller: the database checks the switch, the caller's place
  // and logs the print.
  const fn = kind === 'record' ? 'record_sheet_rows' : 'sa_sams_rows';
  const r = await rpc<SheetRow[]>(env, deps, fn, { p_class: cls, p_by: who.id });
  if (!r.ok) return fail(r.status, r.message);
  const rows: Line[] = [];
  for (const row of r.body) {
    rows.push({
      code: row.learner_code,
      name: await open(keys, row.key_version, row.certificate_name, row.learner_id),
      admission: await open(
        keys,
        row.admission_key,
        row.admission_number,
        `admission:${row.admission_id ?? ''}`
      ),
      results: row.results
    });
  }
  const first = r.body[0];
  const w = (k: string, v: Record<string, string> = {}) => words(language, k, v);
  const pdf = await drawRecordSheet(
    rows,
    {
      school: first?.school ?? '',
      className: first?.class_name ?? '',
      grade: first?.grade ?? 0,
      printed: new Date(deps.now()).toISOString().slice(0, 10)
    },
    w,
    await fonts(),
    kind
  );
  return new Response(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${kind === 'record' ? 'record-sheet' : 'sa-sams-sheet'}.pdf"`,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

/** What an admission number may look like: letters, digits, slashes and dashes, at most 20. */
export const ADMISSION = /^[A-Za-z0-9/-]{1,20}$/;

/** Locks an admission number with the current name key, bound to a new row id, and saves it. */
export async function admissionNumber(
  body: Record<string, unknown>,
  who: { id: string },
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const cls = body['class'];
  const learner = body['learner'];
  if (typeof cls !== 'string' || !UUID.test(cls)) return fail(400, 'which class?');
  if (typeof learner !== 'string' || !UUID.test(learner)) return fail(400, 'which learner?');
  const raw = body['number'];
  const number = typeof raw === 'string' ? raw.trim() : null;
  if (raw !== null && (number === null || !ADMISSION.test(number))) {
    return fail(400, 'an admission number: letters, digits, / and -, at most 20');
  }
  let args: Record<string, unknown> = { p_id: null, p_number: null, p_key: null };
  if (number) {
    const version = Number(env.NAME_KEY_CURRENT);
    const key = keys.get(version);
    if (!key) return fail(500, 'name key');
    const id = crypto.randomUUID();
    args = {
      p_id: id,
      p_number: toBytea(await encryptName(key, `admission:${id}`, number)),
      p_key: version
    };
  }
  const r = await rpc(env, deps, 'set_admission_number', {
    p_class: cls,
    p_learner: learner,
    p_by: who.id,
    ...args
  });
  return r.ok
    ? new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
    : fail(r.status, r.message);
}

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
