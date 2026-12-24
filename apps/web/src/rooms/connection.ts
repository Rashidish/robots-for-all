// Build together (BT-A2, spec §4.2 BT-12): the phone's line into a room. A WebSocket to the
// rooms service with a fresh 60-second ticket each time it (re)connects, so a dropped line comes
// back on its own ("Reconnecting…") and the room sends the current program again.
// Plain code with the socket and ticket passed in, so it is unit-tested without a network.

export type Status = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface RoomMember {
  id: string;
  kind: 'learner' | 'adult';
  name: string;
  avatar: string;
  colour: number;
}

/** Messages from the room (apps/rooms/src/room.ts). */
export type FromRoom =
  | {
      t: 'state';
      you: string;
      driver: string | null;
      members: RoomMember[];
      /** Sub-switches for the room (MOD-g4u, MOD-g4v); missing from an older room means on. */
      pictures?: boolean;
      swap?: boolean;
    }
  | { t: 'ops'; by: string; ops: unknown[] }
  | { t: 'snapshot'; program: unknown }
  | { t: 'need_snapshot' }
  | { t: 'point'; by: string; block: string }
  | { t: 'msg'; by: string; id: string }
  | { t: 'ask'; by: string }
  | { t: 'not_now' }
  | { t: 'driver'; id: string }
  | { t: 'run'; by: string; seed: number }
  | { t: 'report' }
  // Voice (BT-B2, apps/rooms/src/voice.ts): identities are keyed hashes, mapped to member ids.
  | { t: 'voice_token'; url: string; token: string; identity: string; minutesLeft: number }
  | {
      t: 'voice_on';
      minutesLeft: number;
      identities: Record<string, string>;
      /** Children are talking (BT-C): the 🔴 sign; parents may listen muted (BT-25). */
      children?: boolean;
    }
  | { t: 'voice_off'; why: string }
  /** BT-D3: where a child's Ask to talk stands (their own parent answers). */
  | { t: 'voice_wait'; state: string }
  /** BT-25: a parent is listening, muted; every phone shows it. */
  | { t: 'listening'; on: boolean };

/** Messages to the room. */
export type ToRoom =
  | { t: 'ops'; ops: unknown[] }
  | { t: 'snapshot'; program: unknown }
  | { t: 'resync' }
  | { t: 'point'; block: string }
  | { t: 'msg'; id: string }
  | { t: 'ask' }
  | { t: 'pass'; to: string }
  | { t: 'not_now' }
  | { t: 'take' }
  | { t: 'run'; seed: number }
  | { t: 'report' }
  | { t: 'voice' };

/** Why the room ended for this phone: the server's reason, or a refused ticket. */
export type EndReason = 'left' | 'time' | 'one_to_one' | 'full' | 'closed' | 'refused' | string;

export interface SocketLike {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface ConnectionDeps {
  /** A new ticket for this room; null when the room has closed or the person may not join. */
  ticket: () => Promise<{ ok: true; ticket: string } | { ok: false; error: string }>;
  open: (url: string) => SocketLike;
  /** The WebSocket address for a room and ticket. */
  url: (room: string, ticket: string) => string;
  setTimer: (fn: () => void, ms: number) => unknown;
  clearTimer: (timer: unknown) => void;
}

/** Waits before trying again: 1, 2, 4, 8 then 15 seconds. */
export const backoff = (attempt: number) => Math.min(15_000, 1000 * 2 ** attempt);

/** The reasons the room closes a line for good (apps/rooms); "replaced": the same person joined on another screen. */
const FINAL = new Set(['time', 'one_to_one', 'full', 'closed', 'off', 'replaced']);

export function wsUrl(origin: string, room: string, ticket: string): string {
  const u = new URL(`/rooms/ws/${room}`, origin);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.searchParams.set('ticket', ticket);
  return u.toString();
}

export class RoomConnection {
  status: Status = 'connecting';
  private socket: SocketLike | null = null;
  private attempt = 0;
  private timer: unknown = null;
  private ended = false;
  private readonly room: string;
  private readonly deps: ConnectionDeps;
  private readonly onMessage: (message: FromRoom) => void;
  private readonly onStatus: (status: Status, reason?: EndReason) => void;

  constructor(
    room: string,
    deps: ConnectionDeps,
    onMessage: (message: FromRoom) => void,
    onStatus: (status: Status, reason?: EndReason) => void
  ) {
    this.room = room;
    this.deps = deps;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
  }

  /** Connects with a ticket already made (opening or joining), or asks for one. */
  async connect(first?: string): Promise<void> {
    if (this.ended) return;
    let ticket = first;
    if (!ticket) {
      const made = await this.deps.ticket();
      if (this.ended) return;
      if (!made.ok) {
        // Offline: try again later. Refused (closed, switched off, not in the group): stop.
        if (made.error === 'offline') this.retry();
        else this.end(made.error === 'this room has closed' ? 'closed' : 'refused');
        return;
      }
      ticket = made.ticket;
    }
    const socket = this.deps.open(this.deps.url(this.room, ticket));
    this.socket = socket;
    socket.onopen = () => {
      this.attempt = 0;
      this.setStatus('open');
    };
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        const message = JSON.parse(event.data) as FromRoom;
        if (message && typeof message.t === 'string') this.onMessage(message);
      } catch {
        // Not ours.
      }
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.ended) return;
      if (FINAL.has(event.reason)) this.end(event.reason);
      else this.retry();
    };
  }

  send(message: ToRoom): boolean {
    if (!this.socket || this.status !== 'open') return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  /** Leaves the room on purpose. */
  leave(): void {
    this.end('left');
  }

  private retry(): void {
    this.setStatus('reconnecting');
    const wait = backoff(this.attempt);
    this.attempt += 1;
    this.timer = this.deps.setTimer(() => {
      this.timer = null;
      void this.connect();
    }, wait);
  }

  private end(reason: EndReason): void {
    if (this.ended) return;
    this.ended = true;
    if (this.timer !== null) this.deps.clearTimer(this.timer);
    const socket = this.socket;
    this.socket = null;
    socket?.close(1000, 'left');
    this.status = 'closed';
    this.onStatus('closed', reason);
  }

  private setStatus(status: Status): void {
    if (this.status === status) return;
    this.status = status;
    this.onStatus(status);
  }
}
