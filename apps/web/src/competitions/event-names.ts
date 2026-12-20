// Children's names at events (EN-b, EN-b2; docs/specs/event-names.md EN-8): the names the
// certificate service opens for one event and one place, kept in memory only and never stored on
// the phone. Nicknames without a name (no Yes, or a nickname two children share) stay as they are.

export type NamePlace = 'results' | 'big_screen' | 'sheets';

/** Nickname to name for this event and place; empty when offline, signed out or refused. */
export async function fetchEventNames(
  competition: string,
  place: NamePlace,
  token: string
): Promise<Map<string, string>> {
  try {
    const res = await fetch('/cert/event-names', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ competition, place })
    });
    if (!res.ok) return new Map();
    const body = (await res.json()) as { names?: { nickname: string; name: string }[] };
    return new Map((body.names ?? []).map((n) => [n.nickname, n.name]));
  } catch {
    // Offline or the service is down: nicknames stay.
    return new Map();
  }
}

/** A list of nicknames as the exports write it ("Bolt, Rocket"), with names put in. */
export function namedList(list: unknown, names: Map<string, string>): unknown {
  if (typeof list !== 'string' || names.size === 0 || list === '') return list;
  return list
    .split(', ')
    .map((n) => names.get(n) ?? n)
    .join(', ');
}

/**
 * The names file for another body (EN-c2, EN-7): one row per child whose parent said Yes, with
 * the nickname the results show and the name at the approved level. Built in memory for the
 * organiser to send on; nothing is kept on the phone.
 */
export function bodyNamesCsv(
  names: { nickname: string; name: string }[],
  header: [string, string]
): string {
  const cell = (v: string) => {
    const safe = /^[=+\-@]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [...names].sort((a, b) => a.name.localeCompare(b.name));
  return [header, ...rows.map((n) => [n.name, n.nickname])]
    .map((r) => r.map(cell).join(','))
    .join('\r\n');
}
