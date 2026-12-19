// Projector mode for the big screen (event builder EV-51): a full-screen layout for TVs and
// projectors, opened by `?full=1` or the Full screen button; the browser's own full-screen view
// where it has one, and the screen kept awake while the page is shown.

/** Whether the page was opened straight into projector mode (`?full=1`). */
export function wantsProjector(search: string): boolean {
  const v = new URLSearchParams(search).get('full');
  return v === '1' || v === 'true';
}

/** The search string with `full=1` set or removed, so a refresh keeps the mode. */
export function withProjector(search: string, on: boolean): string {
  const q = new URLSearchParams(search);
  if (on) q.set('full', '1');
  else q.delete('full');
  const s = q.toString();
  return s ? `?${s}` : '';
}

interface WakeLockLike {
  release(): Promise<void>;
}
interface NavigatorLike {
  wakeLock?: { request(type: 'screen'): Promise<WakeLockLike> };
}
interface DocumentLike {
  visibilityState: string;
  addEventListener(type: 'visibilitychange', fn: () => void): void;
  removeEventListener(type: 'visibilitychange', fn: () => void): void;
}

/**
 * Keeps the screen awake while the page is shown (the browser drops the lock when the tab is
 * hidden, so it is asked for again when the page comes back). Returns a stop function. Does
 * nothing where the browser has no wake lock.
 */
export function keepAwake(nav: NavigatorLike, doc: DocumentLike): () => void {
  if (!nav.wakeLock) return () => {};
  let lock: WakeLockLike | null = null;
  let stopped = false;
  const ask = () => {
    if (stopped || doc.visibilityState !== 'visible' || !nav.wakeLock) return;
    nav.wakeLock.request('screen').then(
      (l) => {
        if (stopped) void l.release().catch(() => {});
        else lock = l;
      },
      () => {
        // Refused (battery saver, or not allowed): the screen may sleep.
      }
    );
  };
  const onShow = () => ask();
  doc.addEventListener('visibilitychange', onShow);
  ask();
  return () => {
    stopped = true;
    doc.removeEventListener('visibilitychange', onShow);
    void lock?.release().catch(() => {});
    lock = null;
  };
}
