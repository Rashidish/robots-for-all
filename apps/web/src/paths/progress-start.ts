// The path page's progress bar (learn your way LW-15): for the learner using this phone now, how
// many of the path's lessons are done, a Done mark on each and a Next mark on the first not done.
// It reads the answer sheet records the badge wall keeps on the phone, then fresh ones when online
// (and keeps them for the wall). Signed out, or an adult: the bar stays hidden.
import { sheetBoxes, type SheetSummary } from '../lessons/answers';
import { readCopy, saveCopy } from '../learner/badge-wall';
import { browserStore, currentLearner, liveSessions } from '../learner/sessions';
import type { BadgeRecord } from '../../../../packages/badges/src/badge';
import { pathProgress } from './progress';

const RECORDS =
  '/db/rest/v1/sheet_records?select=lesson_id,sheet_code,steps_done,i_can,built_working,recorded_at&revoked_at=is.null';

async function getJson(url: string, token?: string): Promise<unknown> {
  try {
    const res = await fetch(url, {
      headers: token
        ? { authorization: `Bearer ${token}`, accept: 'application/json' }
        : { accept: 'application/json' }
    });
    return res.ok ? ((await res.json()) as unknown) : null;
  } catch {
    return null;
  }
}

const local = (): Storage | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

async function start(box: HTMLElement) {
  const now = Date.now();
  let learner: string | null = null;
  try {
    learner = currentLearner(window.sessionStorage, now);
  } catch {
    learner = null;
  }
  if (!learner) return;
  const lessons = JSON.parse(box.dataset['lessons'] ?? '[]') as string[];
  const storage = local();
  const copy = readCopy(storage, learner);
  const session = (await liveSessions(browserStore(), now / 1000).catch(() => [])).find(
    (s) => s.learnerId === learner
  );
  const [sheets, fresh] = await Promise.all([
    getJson('/sheets.json'),
    session ? getJson(RECORDS, session.token) : Promise.resolve(null)
  ]);
  const records = Array.isArray(fresh) ? (fresh as BadgeRecord[]) : copy.records;
  if (Array.isArray(fresh)) saveCopy(storage, learner, { ...copy, records });
  const byCode = (sheets as { sheets?: Record<string, SheetSummary> } | null)?.sheets ?? {};
  const boxes = Object.fromEntries(Object.entries(byCode).map(([c, s]) => [c, sheetBoxes(s)]));
  const { done, next } = pathProgress(lessons, records, boxes);

  const bar = box.querySelector('progress');
  if (bar) bar.value = done.length;
  const words = box.querySelector<HTMLElement>('[data-progress-words]');
  if (words)
    words.textContent = (box.dataset['words'] ?? '').replace('{done}', String(done.length));
  for (const li of document.querySelectorAll<HTMLElement>('[data-path-lesson]')) {
    const id = li.dataset['pathLesson'] ?? '';
    const doneMark = li.querySelector<HTMLElement>('[data-mark-done]');
    const nextMark = li.querySelector<HTMLElement>('[data-mark-next]');
    if (doneMark) doneMark.hidden = !done.includes(id);
    if (nextMark) nextMark.hidden = id !== next;
  }
  box.hidden = false;
}

const box = document.querySelector<HTMLElement>('[data-path-progress]');
if (box) void start(box);
