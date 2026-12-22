// How many learners have a session on this phone that hasn't run out (ADR-0013), read without the
// rest of the sessions module, for the access gate (access/gate-start.ts) on pages with a tight
// size budget (the Junior tab). Read only: running-out sessions are cleared by sessions.ts.
// Opens the same IndexedDB store, creating it the same way when it isn't there yet.

/** Learners' sessions on this phone still valid at `nowSeconds` (a minute's margin, as sessions.ts). */
export function liveSessionCount(nowSeconds: number): Promise<number> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open('rfa-learners', 1);
      req.onupgradeneeded = () =>
        req.result.createObjectStore('sessions', { keyPath: 'learnerId' });
      req.onerror = () => resolve(0);
      req.onsuccess = () => {
        try {
          const all = req.result.transaction('sessions').objectStore('sessions').getAll();
          all.onsuccess = () =>
            resolve(
              (all.result as { expiresAt?: number }[]).filter(
                (s) => (s.expiresAt ?? 0) > nowSeconds + 60
              ).length
            );
          all.onerror = () => resolve(0);
        } catch {
          resolve(0);
        }
      };
    } catch {
      resolve(0);
    }
  });
}
