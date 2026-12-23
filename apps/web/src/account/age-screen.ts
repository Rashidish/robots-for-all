// The neutral age screen (access and profile AP-6a, AP-b1): an adult gives their full birth date
// once after the one-time code. The page sends the date to the database, which checks 18 or older
// and keeps only the year and month (migration 0393). Nothing here hints that 18 is the answer:
// no default, no pre-filled year. A date under 18 makes this phone wait 24 hours before the
// question can be answered again here (a note in the phone's own storage, holding only the time).

export const AGE_WAIT_KEY = 'rfa-age-wait';
export const AGE_WAIT_MS = 24 * 3600_000;

export interface AgeState {
  open: boolean;
  answered: boolean;
  paused: boolean;
}

/** What the account page shows after sign-in: the screen, the paused note, or the account. */
export type AgeStep = 'ask' | 'paused' | 'ok';

export function ageStep(state: Partial<AgeState> | null | undefined): AgeStep {
  if (state?.paused) return 'paused';
  if (state?.open && !state.answered) return 'ask';
  return 'ok';
}

/**
 * The date typed, as YYYY-MM-DD, or null when it isn't a real date (31 February, a year of two
 * digits, empty fields). The server refuses future dates and dates before 1900 as well.
 */
export function birthDate(day: string, month: string, year: string): string | null {
  const d = Number(day.trim());
  const m = Number(month.trim());
  const y = Number(year.trim());
  if (!/^\d{4}$/.test(year.trim()) || !Number.isInteger(d) || !Number.isInteger(m)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) {
    return null;
  }
  return date.toISOString().slice(0, 10);
}

interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const storage = (): Store | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

/** Whether this phone is still waiting after an under-18 answer. */
export function waiting(now = Date.now(), store: Store | null = storage()): boolean {
  try {
    const at = Number(store?.getItem(AGE_WAIT_KEY));
    if (!Number.isFinite(at) || at <= 0) return false;
    if (now - at < AGE_WAIT_MS && at <= now) return true;
    store?.removeItem(AGE_WAIT_KEY);
    return false;
  } catch {
    return false;
  }
}

/** After an under-18 answer: this phone waits 24 hours. */
export function startWait(now = Date.now(), store: Store | null = storage()): void {
  try {
    store?.setItem(AGE_WAIT_KEY, String(now));
  } catch {
    // Storage may be full or blocked: the account is paused on the server anyway.
  }
}

/** The month names for the picker, in the page's language (no words to translate). */
export function monthNames(lang: string): string[] {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' });
  } catch {
    format = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });
  }
  return Array.from({ length: 12 }, (_, i) => format.format(new Date(Date.UTC(2000, i, 1))));
}
