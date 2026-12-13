// The foundation's report lines and the monthly report's PDF (foundations FO-33).
import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { type PerformanceReport, reportLines, reportPdf } from './foundation-report';

const r: PerformanceReport = {
  totals: { classes: 2, learners: 24, active: null },
  centres: [{ centre: 'Soweto Centre', classes: 2, learners: 24, active: null }],
  programmes: [
    { programme: 'Term robots', class: 'Saturday robots', planned: 4, learners: 24, done_pct: 50 }
  ],
  learning: { improved: null, badges: 3, certificates: 1 },
  facilitators: { facilitators: 2, classes_run: 2, lessons_taught: 7 },
  own_lessons: {
    published: 1,
    lessons_used: 1,
    times_done: null,
    problems_reported: 0,
    taken_down: 0
  },
  ai_drafting: { drafts: 2, cost_cents: 150 },
  paper: { on_paper: 12, on_screen: null },
  kits: { requested: 5, received: 5 },
  whole_foundation: true
};
const t = (k: string) => k;

describe('the performance report lines', () => {
  it('shows small counts as fewer than 10 and the cost in rand', () => {
    const lines = new Map(reportLines(r, t));
    expect(lines.get('foundation_performance_active')).toBe('foundation_impact_fewer');
    expect(lines.get('foundation_performance_drafts_cost')).toBe('R1.50');
    expect(lines.get('foundation_performance_on_paper')).toBe('12');
  });

  it('adds the times done by learners who left, for the whole foundation only (FO-j3)', () => {
    expect(new Map(reportLines(r, t)).has('foundation_performance_own_done_left')).toBe(false);
    const own = { ...r.own_lessons, done_by_leavers: 12 };
    expect(
      new Map(reportLines({ ...r, own_lessons: own }, t)).get(
        'foundation_performance_own_done_left'
      )
    ).toBe('12');
    expect(
      new Map(reportLines({ ...r, own_lessons: own, whole_foundation: false }, t)).get(
        'foundation_performance_own_done_left'
      )
    ).toBe('—');
  });

  it('adds competitions and events when the report has them (FO-41)', () => {
    expect(new Map(reportLines(r, t)).has('foundation_performance_events')).toBe(false);
    const lines = new Map(
      reportLines(
        { ...r, competitions: { competitions: 2, events: 1, entrants: null, certificates: 14 } },
        t
      )
    );
    expect(lines.get('foundation_performance_events')).toBe('1');
    expect(lines.get('foundation_performance_entrants')).toBe('foundation_impact_fewer');
    expect(lines.get('foundation_performance_competition_certificates')).toBe('14');
  });

  it('shows checks and paper as — for part of the foundation', () => {
    const lines = new Map(reportLines({ ...r, whole_foundation: false }, t));
    expect(lines.get('foundation_performance_improved')).toBe('—');
    expect(lines.get('foundation_performance_on_paper')).toBe('—');
  });
});

describe('the monthly report PDF', () => {
  it('is an A4 PDF titled for the foundation and month, even with other scripts in names', async () => {
    const bytes = await reportPdf(
      {
        ...r,
        centres: [{ ...r.centres[0], centre: 'Centre ★ ऋ' } as PerformanceReport['centres'][0]]
      },
      t,
      'Ubuntu Robotics Trust: 2026-11',
      'Robots For All'
    );
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toBe('Ubuntu Robotics Trust: 2026-11');
    const page = doc.getPage(0);
    const [w, h] = [page.getWidth(), page.getHeight()];
    expect(Math.round(w)).toBe(595);
    expect(Math.round(h)).toBe(842);
  });
});
