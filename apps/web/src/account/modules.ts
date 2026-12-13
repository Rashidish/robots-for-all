// Modules MOD-c1 (docs/specs/modules.md MOD-14 to MOD-17): which modules are off for the person
// using this phone, from my_modules() (migration 0180) through /db/. The list is kept on the phone
// with the person it belongs to (the sign-in's subject), so pages can tell them in plain words
// offline too (MOD-17); a fresh list replaces it at the next connection. Nothing in it is secret:
// it is the person's own organisations and the modules switched off for them.

export interface ModuleOff {
  organisation_id: string | null;
  organisation: string | null;
  module: string;
  /** module_stopped_by: 'legal', 'platform', 'needs:<module>', 'organisation', 'kind', 'licence'. */
  stopped_by: string;
}

/** How a notice is worded (MOD-16): the organisation chose, it isn't included, or it's off for all. */
export type NoticeKind = 'organisation' | 'not_included' | 'platform';

interface StoreLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'rfa-modules:';

/** The subject of a session token (a learner's id or an adult's user id), or null. */
export function tokenSubject(token: string): string | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json) as { learner_id?: unknown; sub?: unknown };
    const who = claims.learner_id ?? claims.sub;
    return typeof who === 'string' && who ? who : null;
  } catch {
    return null;
  }
}

function isList(v: unknown): v is ModuleOff[] {
  return (
    Array.isArray(v) &&
    v.every(
      (r) =>
        typeof r === 'object' &&
        r !== null &&
        typeof (r as ModuleOff).module === 'string' &&
        typeof (r as ModuleOff).stopped_by === 'string'
    )
  );
}

/**
 * The person's list: fresh from the database when online (and kept), else the kept one, else
 * null (never asked on this phone; pages then rely on the server's own refusals).
 */
export async function myModules(
  doFetch: typeof fetch,
  token: string,
  store: StoreLike
): Promise<ModuleOff[] | null> {
  const who = tokenSubject(token);
  const key = who ? KEY + who : null;
  try {
    const res = await doFetch('/db/rest/v1/rpc/my_modules', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: '{}'
    });
    if (res.ok) {
      const list: unknown = await res.json();
      if (isList(list)) {
        if (key) {
          try {
            store.setItem(key, JSON.stringify(list));
          } catch {
            // A full or private store: the fresh list is still used now.
          }
        }
        return list;
      }
    }
  } catch {
    // Offline: the kept list below.
  }
  if (!key) return null;
  try {
    const kept: unknown = JSON.parse(store.getItem(key) ?? 'null');
    return isList(kept) ? kept : null;
  } catch {
    return null;
  }
}

/**
 * Why a module is off for this person, to tell them in plain words (MOD-16), or null when the
 * list doesn't say it is off. Pages ask only when the module has nothing to show them (for Build
 * together: no circle to build in), so one reason is enough: off for everyone (law or platform)
 * reads 'platform'; an organisation's own choice reads 'organisation'; its kind, licence or a
 * module it needs reads 'not_included'.
 */
export function moduleNotice(
  list: ModuleOff[],
  module: string
): { kind: NoticeKind; organisation: string } | null {
  const rows = list.filter((r) => r.module === module);
  const first =
    rows.find((r) => r.stopped_by === 'legal' || r.stopped_by === 'platform') ??
    rows.find((r) => r.organisation_id !== null) ??
    rows[0];
  if (!first) return null;
  const level = first.stopped_by;
  const kind: NoticeKind =
    level === 'legal' || level === 'platform'
      ? 'platform'
      : level === 'organisation'
        ? 'organisation'
        : 'not_included';
  return { kind, organisation: first.organisation ?? '' };
}
