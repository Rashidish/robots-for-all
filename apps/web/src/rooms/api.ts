// Build together (BT-A2; spec docs/specs/build-together.md §3.1, §4.1): the calls the editor
// makes before it is in a room. Who you can build with comes from the database through /db/ on
// our own domain; a room ticket comes from the rooms service on /rooms/ (ADR-0024). Every call is
// made with the person's own session (a learner's on this phone, or the signed-in adult's).

export type CircleKind = 'class' | 'team' | 'staff';

export interface Circle {
  kind: CircleKind;
  id: string;
  name: string;
}

export interface CircleMember {
  id: string;
  kind: 'learner' | 'adult';
  name: string;
}

export interface OpenRoom {
  room: string;
  circle_kind: CircleKind;
  circle_id: string;
  opened_by: string;
  opened_at: string;
  invited: boolean;
}

export interface Ticket {
  room: string;
  kind: CircleKind;
  circle: string;
  ticket: string;
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

type Fetch = typeof fetch;

async function call<T>(
  doFetch: Fetch,
  token: string,
  url: string,
  body: unknown
): Promise<Result<T>> {
  try {
    const res = await doFetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (!res.ok) {
      const p = parsed as { message?: unknown; error?: unknown } | null;
      return { ok: false, error: String(p?.message ?? p?.error ?? res.status) };
    }
    return { ok: true, value: parsed as T };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

const rpc = <T>(doFetch: Fetch, token: string, name: string, body: unknown = {}) =>
  call<T>(doFetch, token, `/db/rest/v1/rpc/${name}`, body);

/** The classes, teams and staff groups this person can build in. */
export const circles = (doFetch: Fetch, token: string) =>
  rpc<Circle[]>(doFetch, token, 'room_circles');

/** The others in a circle, to invite: nicknames, or adults' first names. */
export const circleMembers = (doFetch: Fetch, token: string, circle: Circle) =>
  rpc<CircleMember[]>(doFetch, token, 'room_circle_members', {
    p_kind: circle.kind,
    p_circle: circle.id
  });

/** Open rooms this person is invited to (or, for a teacher, any in their classes). */
export const openRooms = (doFetch: Fetch, token: string) =>
  rpc<OpenRoom[]>(doFetch, token, 'my_rooms');

export const invite = (doFetch: Fetch, token: string, room: string, people: CircleMember[]) =>
  rpc<number>(doFetch, token, 'room_invite', {
    p_room: room,
    p_learners: people.filter((p) => p.kind === 'learner').map((p) => p.id),
    p_users: people.filter((p) => p.kind === 'adult').map((p) => p.id)
  });

/** The words for a refused ticket: offline, the organisation's rooms at once (MOD-g4bc), or why not. */
export function ticketError(error: string): string {
  if (error === 'offline') return 'rooms_offline';
  if (/the most it may have at once/.test(error)) return 'rooms_at_once_full';
  return 'rooms_ended_refused';
}

/** Opens a room (no room given) or joins one; the reply carries a 60-second ticket. */
export const ticket = (
  doFetch: Fetch,
  token: string,
  where: { kind: CircleKind; circle: string; room?: string } | { qr: string }
) => call<Ticket>(doFetch, token, '/rooms/ticket', where);

/** A room QR code that lasts 10 minutes; only the room's circle can use it. */
export const roomQr = (
  doFetch: Fetch,
  token: string,
  where: { kind: CircleKind; circle: string; room: string }
) => call<{ qr: string; expires: number }>(doFetch, token, '/rooms/qr', where);

/** The address a room QR code opens: the code editor (in the page's language), which joins. */
export const qrLink = (origin: string, codePath: string, qr: string) =>
  `${origin}${codePath}?room=${encodeURIComponent(qr)}`;
