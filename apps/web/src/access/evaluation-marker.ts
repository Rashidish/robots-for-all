// The Evaluation strip (EvaluationMarker.astro; access and profile AP-10, AP-b6a): who the pass is
// for, its organisation and end date, and End evaluation; once a day when online it asks the
// database about the pass again, so a revoked pass stops on this phone within a day. On every
// page, so it is kept small: no import of evaluation.ts (which /evaluate/ itself uses).
import { PASS_KEY, passOpen } from './evaluation-open';

const DAY_MS = 864e5;

/** Shows the strip for the kept pass and asks about the pass again when due. */
export function showMarker(box: HTMLElement | null): void {
  if (!box || !passOpen()) return;
  let pass: {
    token: string;
    holder: string;
    organisation: string;
    expiresAt: string;
    checkedAt: number;
  };
  try {
    pass = JSON.parse(localStorage.getItem(PASS_KEY) ?? '');
  } catch {
    return;
  }
  const date = new Date(pass.expiresAt).toLocaleDateString(document.documentElement.lang, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Johannesburg'
  });
  const text = box.querySelector('[data-evaluation-text]');
  if (text)
    text.textContent = (box.dataset['text'] ?? '')
      .replace('{holder}', pass.holder)
      .replace('{organisation}', pass.organisation)
      .replace('{date}', date);
  box.hidden = false;
  box.querySelector('[data-evaluation-end]')?.addEventListener('click', () => {
    localStorage.removeItem(PASS_KEY);
    // ADR-0032: a signed-in person's next call puts the registered cookie back.
    void fetch('/db/registered/clear', { method: 'POST' })
      .catch(() => undefined)
      .finally(() => location.reload());
  });
  if (navigator.onLine && Date.now() - pass.checkedAt >= DAY_MS)
    void fetch('/db/rest/v1/rpc/open_evaluation_pass', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ p_token: pass.token })
    })
      .then((res) => (res.ok ? (res.json() as Promise<unknown[]>) : null))
      .then((rows) => {
        if (!rows) return;
        if (rows.length === 0) {
          // Revoked or ended: the pass leaves this phone.
          localStorage.removeItem(PASS_KEY);
          box.hidden = true;
        } else localStorage.setItem(PASS_KEY, JSON.stringify({ ...pass, checkedAt: Date.now() }));
      })
      .catch(() => {
        // Offline or the database is down: the pass stays until it ends.
      });
}
