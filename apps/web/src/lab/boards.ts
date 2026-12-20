// The board register (electronics lab EL-37 to EL-39): when a signed-in person connects a real
// micro:bit (sending a program or the serial window), the site asks whether the register is open
// (the `board_register` legal switch) and only then sends the board's ID. The database keeps a
// keyed hash with the class or organisation's context, never the person. Signed out, offline or
// switched off, nothing is sent and nothing changes for the learner.
import type { Entrant } from '../competitions/entrant';

export type BoardModel = 'microbit' | 'pico' | 'esp32';

/** A connected micro:bit (microbit-connection's USB connection). */
export interface DeviceIdSource {
  getDeviceId: () => number;
}

/** The board's ID as the register takes it: upper-case hex, or null when it can't be read. */
export function boardId(link: DeviceIdSource): string | null {
  try {
    const id = link.getDeviceId();
    if (!Number.isSafeInteger(id) || id <= 0) return null;
    return id.toString(16).toUpperCase().padStart(8, '0');
  } catch {
    return null;
  }
}

export async function recordBoard(
  link: DeviceIdSource | string,
  deps: {
    who: () => Promise<Entrant | null>;
    fetch: typeof fetch;
    model?: BoardModel;
  }
): Promise<boolean> {
  try {
    // A Pico's or ESP32's ID comes as hex from the board itself (EL-j2c); a micro:bit's from USB.
    const id =
      typeof link === 'string' ? (/^[0-9A-F]{8,64}$/.test(link) ? link : null) : boardId(link);
    if (!id) return false;
    const who = await deps.who();
    if (!who) return false;
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${who.token}` };
    const open = await deps.fetch('/db/rest/v1/rpc/board_register_open', {
      method: 'POST',
      headers,
      body: '{}'
    });
    if (!open.ok || (await open.json()) !== true) return false;
    const seen = await deps.fetch('/db/rest/v1/rpc/board_seen', {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_model: deps.model ?? 'microbit', p_id: id })
    });
    return seen.ok && (await seen.json()) === true;
  } catch {
    return false;
  }
}

/**
 * The board code (B- and six characters, EL-41), for an admin of an organisation that has the board or the person using it on their own;
 * null for anyone else, while the register is closed, signed out or offline.
 */
export async function boardLabel(
  link: DeviceIdSource | string,
  deps: { who: () => Promise<Entrant | null>; fetch: typeof fetch; model?: BoardModel }
): Promise<string | null> {
  try {
    const id = typeof link === 'string' ? link : boardId(link);
    if (!id) return null;
    const who = await deps.who();
    if (!who) return null;
    const res = await deps.fetch('/db/rest/v1/rpc/board_label', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
      body: JSON.stringify({ p_model: deps.model ?? 'microbit', p_id: id })
    });
    if (!res.ok) return null;
    const label: unknown = await res.json();
    return typeof label === 'string' && /^B-[2-9A-HJKMNP-TV-Z]{6}$/.test(label) ? label : null;
  } catch {
    return null;
  }
}

/**
 * For the components: records the board in the background with the person on this phone, then
 * returns its label when they are an admin of an organisation that has it (else null).
 */
export async function recordConnectedBoard(
  link: DeviceIdSource | string,
  model: BoardModel = 'microbit'
): Promise<string | null> {
  const { whoEnters } = await import('../competitions/entrant');
  const deps = { who: whoEnters, fetch: (...a: Parameters<typeof fetch>) => fetch(...a), model };
  if (!(await recordBoard(link, deps))) return null;
  return boardLabel(link, deps);
}
