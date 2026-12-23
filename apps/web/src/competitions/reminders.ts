// Event builder EV-81 (EV-ME-b): reminders to the learner, in the app only. While a learner is
// signed in on this phone and one of their events is on, the app asks every 30 seconds (only while
// a page is shown) for reminders not yet shown: *On deck* and *You're next*. The newest shows as a
// banner on any page, with a short sound and vibration where the phone allows; every reminder
// stays in the learner's inbox on Me. Never SMS, WhatsApp, email or web push to a child: nothing
// is sent from outside the open app (my_event_reminders, migration 0402).

export type ReminderKind = 'on_deck' | 'next';
export interface Reminder {
  id: number;
  /** The event's id: the banner opens its My event. */
  event: string;
  name: string;
  kind: ReminderKind;
  arena: number;
  run: number;
  at: string;
  /** In the inbox only. */
  read?: boolean;
}

/** How often the app asks while a page is shown (seconds), as My event does. */
export const REMINDER_POLL_SECONDS = 30;

/** The banner's words for a reminder: the event, then where the team stands. */
export function reminderKey(kind: ReminderKind): string {
  return kind === 'next' ? 'learner_reminder_next' : 'learner_reminder_on_deck';
}
/** The newest reminder of each event, newest first: one banner per event, never a pile. */
export function newestPerEvent(list: readonly Reminder[]): Reminder[] {
  const seen = new Set<string>();
  const out: Reminder[] = [];
  for (const r of [...list].sort((a, b) => b.at.localeCompare(a.at) || b.id - a.id)) {
    if (seen.has(r.event)) continue;
    seen.add(r.event);
    out.push(r);
  }
  return out;
}
export const myEventHref = (event: string) =>
  `/competitions/my-event/?c=${encodeURIComponent(event)}`;

async function rpc(fn: string, token: string, get: typeof fetch): Promise<unknown> {
  const res = await get(`/db/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: '{}'
  });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

/** Asks for new reminders; null when offline or not a learner (the next ask tries again). */
export async function askReminders(
  token: string,
  get: typeof fetch
): Promise<{ on: boolean; new: Reminder[] } | null> {
  try {
    const v = (await rpc('my_event_reminders', token, get)) as {
      on?: unknown;
      new?: unknown;
    } | null;
    if (!v) return null;
    return { on: v.on === true, new: Array.isArray(v.new) ? (v.new as Reminder[]) : [] };
  } catch {
    return null;
  }
}
/** The learner's inbox of event reminders; empty when offline. */
export async function loadNotices(token: string, get: typeof fetch): Promise<Reminder[]> {
  try {
    const v = await rpc('my_event_notices', token, get);
    return Array.isArray(v) ? (v as Reminder[]) : [];
  } catch {
    return [];
  }
}
export async function readNotices(token: string, get: typeof fetch): Promise<void> {
  try {
    await rpc('read_my_event_notices', token, get);
  } catch {
    // Offline: they show as new again next time.
  }
}

// Sound and vibration where the phone allows (EV-81); the learner can turn the sound off.
export const REMINDER_SOUND_STORE = 'rfa-reminder-sound';
export function soundOn(store: Pick<Storage, 'getItem'> | null | undefined): boolean {
  try {
    return store?.getItem(REMINDER_SOUND_STORE) !== 'off';
  } catch {
    return true;
  }
}
/** Two short tones made on the phone (no sound file to download), and a buzz. */
export function chime(withSound: boolean): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // No vibration.
  }
  if (!withSound) return;
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const tone = (freq: number, start: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + 0.3);
    };
    tone(660, 0);
    tone(880, 0.3);
    setTimeout(() => void ctx.close(), 1000);
  } catch {
    // The browser doesn't allow sound before a tap: the banner and buzz still show.
  }
}
