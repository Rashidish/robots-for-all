// A foundation's performance report (foundations FO-32, FO-33): its shape as the database returns
// it (foundation_performance and the kept monthly reports, migrations 0173 and 0174), the lines the
// console shows, and the PDF of a monthly report, made in the browser so it never leaves our
// domain. Counts only; learner counts under 10 arrive as null.

export type Count = number | null;
export interface PerformanceReport {
  totals: { classes: number; learners: Count; active: Count };
  centres: { centre: string; classes: number; learners: Count; active: Count }[];
  programmes: {
    programme: string;
    class: string;
    planned: number;
    learners: Count;
    done_pct: number | null;
  }[];
  learning: { improved: Count; badges: number; certificates: number };
  facilitators: { facilitators: number; classes_run: number; lessons_taught: number };
  own_lessons: {
    published: number;
    lessons_used: number;
    times_done: Count;
    /** Times finished by learners who have since left, kept only as a count (FO-45, FO-j3);
     * whole foundation only, and missing from reports kept before it. */
    done_by_leavers?: Count;
    problems_reported: number;
    taken_down: number;
  };
  ai_drafting: { drafts: number; cost_cents: number };
  paper: { on_paper: Count; on_screen: Count };
  kits: { requested: number; received: number };
  /** Competitions and events (FO-41); missing from reports kept before it. */
  competitions?: { competitions: number; events: number; entrants: Count; certificates: Count };
  whole_foundation: boolean;
}

type Words = (key: string) => string;

export const countText = (t: Words, v: Count) =>
  v === null ? t('foundation_impact_fewer') : String(v);
export const pctText = (t: Words, v: number | null) =>
  v === null ? t('foundation_performance_no_pct') : `${String(v)}%`;
const rand = (cents: number) => `R${(cents / 100).toFixed(2)}`;

/** The report's summary lines, for the page, the CSV and the PDF. */
export function reportLines(r: PerformanceReport, t: Words): [string, string][] {
  const n = (v: Count) => countText(t, v);
  // Checks and paper use are counted for the whole foundation only (nightly counts).
  const whole = (v: Count) => (r.whole_foundation ? n(v) : '—');
  return [
    [t('foundation_performance_classes'), String(r.totals.classes)],
    [t('foundation_performance_learners'), n(r.totals.learners)],
    [t('foundation_performance_active'), n(r.totals.active)],
    [t('foundation_performance_improved'), whole(r.learning.improved)],
    [t('foundation_performance_badges'), String(r.learning.badges)],
    [t('foundation_performance_certificates'), String(r.learning.certificates)],
    [t('foundation_performance_facilitators'), String(r.facilitators.facilitators)],
    [t('foundation_performance_classes_run'), String(r.facilitators.classes_run)],
    [t('foundation_performance_lessons_taught'), String(r.facilitators.lessons_taught)],
    [t('foundation_performance_own_published'), String(r.own_lessons.published)],
    [t('foundation_performance_own_used'), String(r.own_lessons.lessons_used)],
    [t('foundation_performance_own_done'), n(r.own_lessons.times_done)],
    ...(r.own_lessons.done_by_leavers !== undefined
      ? ([[t('foundation_performance_own_done_left'), whole(r.own_lessons.done_by_leavers)]] as [
          string,
          string
        ][])
      : []),
    [t('foundation_performance_problems'), String(r.own_lessons.problems_reported)],
    [t('foundation_performance_taken_down'), String(r.own_lessons.taken_down)],
    [t('foundation_performance_drafts'), String(r.ai_drafting.drafts)],
    [t('foundation_performance_drafts_cost'), rand(r.ai_drafting.cost_cents)],
    [t('foundation_performance_on_paper'), whole(r.paper.on_paper)],
    [t('foundation_performance_on_screen'), whole(r.paper.on_screen)],
    [t('foundation_performance_kits_requested'), String(r.kits.requested)],
    [t('foundation_performance_kits_received'), String(r.kits.received)],
    ...(r.competitions
      ? ([
          [t('foundation_performance_competitions'), String(r.competitions.competitions)],
          [t('foundation_performance_events'), String(r.competitions.events)],
          [t('foundation_performance_entrants'), n(r.competitions.entrants)],
          [t('foundation_performance_competition_certificates'), n(r.competitions.certificates)]
        ] as [string, string][])
      : [])
  ];
}

/** The standard PDF fonts only draw Latin-1 (and a few marks); anything else becomes "?". */
const latin = (s: string) => s.replace(/[^\x20-\x7e\xa0-\xff–—’‘“”•]/g, '?');

/** A monthly report as an A4 PDF (no fonts fetched: the standard Helvetica). */
export async function reportPdf(
  r: PerformanceReport,
  t: Words,
  title: string,
  brand: string
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  doc.setTitle(latin(title));
  doc.setProducer(brand);
  doc.setCreator(brand);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.1, 0.1, 0.1);
  const [W, H, M] = [595.28, 841.89, 48];
  let page = doc.addPage([W, H]);
  let y = H - M;
  const next = (h: number) => {
    if (y - h < M) {
      page = doc.addPage([W, H]);
      y = H - M;
    }
    y -= h;
  };
  const text = (s: string, x: number, size: number, f = font) =>
    page.drawText(latin(s), { x, y, size, font: f, color: ink, maxWidth: W - x - M });
  const row = (cells: string[], widths: number[], f = font) => {
    next(16);
    let x = M;
    for (const [i, c] of cells.entries()) {
      text(c, x, 10, f);
      x += widths[i] ?? 0;
    }
  };

  next(18);
  text(title, M, 16, bold);
  for (const [label, value] of reportLines(r, t)) row([label, value], [360, 120]);
  if (r.centres.length) {
    next(10);
    row([t('foundation_performance_by_centre')], [W], bold);
    const w = [220, 90, 90, 90];
    row(
      [
        t('foundation_performance_centre'),
        t('foundation_performance_classes'),
        t('foundation_performance_learners'),
        t('foundation_performance_active')
      ],
      w,
      bold
    );
    for (const c of r.centres)
      row([c.centre, String(c.classes), countText(t, c.learners), countText(t, c.active)], w);
  }
  if (r.programmes.length) {
    next(10);
    row([t('foundation_performance_by_programme')], [W], bold);
    const w = [160, 160, 80, 90];
    row(
      [
        t('foundation_performance_programme'),
        t('foundation_performance_class'),
        t('foundation_performance_planned'),
        t('foundation_performance_done')
      ],
      w,
      bold
    );
    for (const p of r.programmes)
      row([p.programme, p.class, String(p.planned), pctText(t, p.done_pct)], w);
  }
  next(14);
  row([t('foundation_performance_privacy')], [W]);
  return doc.save();
}
