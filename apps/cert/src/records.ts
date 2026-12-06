// The record sheet (assessment ASM-6b2, FR-F1, §4.6), for a class's teacher or the school's DH or
// principal, with a recent sign-in:
//   POST /cert/record-sheet {class, language?}   a PDF: per learner the Learner ID and full name,
//                       each formal task's result and an empty column for support comments.
// The database refuses while the `named_records` legal switch is off (migration 0091; off until
// the lawyer signs off) and logs every print (record_sheet_rows, migration 0092). Names are opened
// here in memory, drawn into the PDF and forgotten: never logged, stored or sent anywhere else.
import { PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { decryptName, fromBytea } from './crypto';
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
  class_name: string;
  school: string;
  grade: number;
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

/** Draws the sheet: A4 landscape, a header on every page, 20 learners a page. */
export async function drawRecordSheet(
  rows: { code: string; name: string; results: Result[] }[],
  head: { school: string; className: string; grade: number; printed: string },
  w: (k: string, v?: Record<string, string>) => string,
  fonts: Fonts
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
  const commentW = 120;
  const taskW = tasks.length
    ? Math.max(40, (W - 2 * M - idW - nameW - commentW) / tasks.length)
    : 0;
  const rowH = 20;
  const perPage = 20;
  const size = 9;

  const header = (page: PDFPage, n: number, of: number) => {
    page.drawText(w('records_title'), { x: M, y: H - M - 14, size: 14, font: bold, color: INK });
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
    for (const t of tasks) th(t.title ?? t.slot, taskW);
    th(w('records_comments'), commentW);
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
      tasks.forEach((t, i) =>
        td(cell(r.results[i] ?? r.results.find((x) => x.slot === t.slot), w), taskW)
      );
      page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
    }
  }
  doc.setTitle(w('records_title'));
  doc.setProducer('Robots For All');
  return doc.save();
}

export async function recordSheet(
  body: Record<string, unknown>,
  who: { id: string },
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps,
  fonts: () => Promise<Fonts>
): Promise<Response> {
  const cls = body['class'];
  if (typeof cls !== 'string' || !UUID.test(cls)) return fail(400, 'which class?');
  const language =
    typeof body['language'] === 'string' && /^[a-z]{2,3}$/.test(body['language'])
      ? body['language']
      : 'en';
  // As the service, on behalf of the caller: the database checks the switch, the caller's place
  // and logs the print.
  const r = await rpc<SheetRow[]>(env, deps, 'record_sheet_rows', { p_class: cls, p_by: who.id });
  if (!r.ok) return fail(r.status, r.message);
  const rows: { code: string; name: string; results: Result[] }[] = [];
  for (const row of r.body) {
    let name = '';
    const key = row.key_version === null ? undefined : keys.get(row.key_version);
    if (key && row.certificate_name) {
      try {
        name = await decryptName(key, row.learner_id, fromBytea(row.certificate_name));
      } catch {
        // A name that does not open is left blank, never guessed.
      }
    }
    rows.push({ code: row.learner_code, name, results: row.results });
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
    await fonts()
  );
  return new Response(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename="record-sheet.pdf"',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });
