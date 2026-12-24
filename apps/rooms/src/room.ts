// One Build together room (build together spec §4.1, §4.2): who is in it, who drives, asking for
// control, pointing, picture messages and Run together. Plain code with no Cloudflare types, so
// every rule is unit-tested; the Durable Object (index.ts) only carries messages in and out.
//
// What a room keeps: the people in it and the driver's latest program snapshot, in memory only.
// When the last person leaves, the room reports counts and times (never content) and forgets
// everything (BT-4, BT-21).
//
// Safeguarding (CLAUDE.md §7; spec §6): no private one-to-one between an adult and a child who
// isn't theirs. An adult who isn't a guardian of a child in the room may only be in a class or
// team room while at least two learners are there; if it drops to one, that adult is moved out.

export type Kind = 'learner' | 'adult';

export interface Person {
  id: string;
  kind: Kind;
  name: string;
  avatar: string;
  /** The learners in the room's circle this adult is a parent or guardian of. */
  guardianOf: string[];
}

export interface Member extends Person {
  colour: number;
  joinedAt: number;
  lastMessageAt: number;
  /** Resyncs have their own budget, so asking for the program never eats a picture message. */
  lastResyncAt: number;
}

/** Picture messages (BT-9): ids only; the words are in the phone's i18n. */
export const PICTURES = ['thumbs', 'your_turn', 'look', 'help', 'try', 'well_done'] as const;

/** Most learners in a room, and most people with a teacher or coach (BT-3). */
export const MAX_LEARNERS = 4;
export const MAX_PEOPLE = 5;
/** The fewest people a room may be limited to: one learner and a partner (MOD-f1 floor). */
export const MIN_PEOPLE = 2;

/** Limits a class (or its organisation) has set lower, read through the module check. */
export interface RoomLimits {
  people?: number | null;
  learners?: number | null;
  /** How long the room stays open, in minutes (MOD-g4a). */
  minutes?: number | null;
  /** Picture messages (BT-9), a sub-switch (MOD-g4u); on unless the database says off. */
  pictures?: boolean | null;
  /** Ask for control and Pass (BT-7), a sub-switch (MOD-g4v); on unless the database says off. */
  swap?: boolean | null;
}

/** A limit from the database, kept between the hard floor and ceiling; missing means the ceiling. */
export function roomLimit(
  value: number | null | undefined,
  floor: number,
  ceiling: number
): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return ceiling;
  return Math.min(ceiling, Math.max(floor, value));
}
/** How long the driver has to answer Ask for control (BT-7). */
export const ASK_MS = 30_000;
/** Longest a room stays open (BT-4). */
export const ROOM_MS = 2 * 60 * 60 * 1000;
/** The shortest time a class may set for a room (the register's floor, MOD-g4a). */
export const MIN_ROOM_MINUTES = 15;
/** Largest message from a phone: a snapshot of a big program. */
export const MAX_MESSAGE = 256 * 1024;
/** Picture messages and pointing: at most one a second each. */
const SLOW_MS = 1000;

export type Outgoing = Record<string, unknown> & { t: string };

export interface Wire {
  send(to: string, message: Outgoing): void;
  /** Ends one person's connection with a reason the phone shows. */
  close(to: string, reason: string): void;
  /** Voice (BT-B): a member asks to talk, or reports. The rooms service asks the database. */
  voice?(event: 'ask' | 'report', from: Member): void;
}

export interface Stats {
  peak: number;
  memberMinutes: number;
  reports: number;
}

export type JoinResult = { ok: true } | { ok: false; reason: 'full' | 'one_to_one' | 'closed' };

export class Room {
  readonly members = new Map<string, Member>();
  driver: string | null = null;
  private snapshot: unknown = null;
  private asking: { by: string; at: number } | null = null;
  private peak = 0;
  private memberMs = 0;
  private reports = 0;
  private closed = false;
  private readonly openedAt: number;
  private readonly wire: Wire;
  private readonly now: () => number;
  /** Staff rooms have no learners and no safeguarding rule. */
  private readonly circleKind: 'class' | 'team' | 'staff';

  /** The room's size limits (modules MOD-f3b): the class's values, never above the hard ones. */
  private readonly maxPeople: number;
  private readonly maxLearners: number;
  /** How long the room stays open: the class's value, never above ROOM_MS (MOD-g4a). */
  private readonly roomMs: number;
  /** Sub-switches (MOD-g4u, MOD-g4v): off only when the database said so. */
  private readonly pictures: boolean;
  private readonly swap: boolean;

  constructor(
    wire: Wire,
    now: () => number,
    circleKind: 'class' | 'team' | 'staff',
    limits: RoomLimits = {}
  ) {
    this.wire = wire;
    this.now = now;
    this.circleKind = circleKind;
    this.openedAt = now();
    this.maxPeople = roomLimit(limits.people, MIN_PEOPLE, MAX_PEOPLE);
    this.maxLearners = roomLimit(limits.learners, 1, MAX_LEARNERS);
    this.roomMs = roomLimit(limits.minutes, MIN_ROOM_MINUTES, ROOM_MS / 60_000) * 60_000;
    this.pictures = limits.pictures !== false;
    this.swap = limits.swap !== false;
  }

  get isEmpty(): boolean {
    return this.members.size === 0;
  }

  /** Counts for room_log, when the room is empty or closed. */
  stats(): Stats {
    return {
      peak: this.peak,
      memberMinutes: Math.round(this.memberMs / 60_000),
      reports: this.reports
    };
  }

  private learners(): Member[] {
    return [...this.members.values()].filter((m) => m.kind === 'learner');
  }

  /** An adult who isn't a guardian of any learner in the room. */
  private isOutsideAdult(m: Person, learners: string[]): boolean {
    return m.kind === 'adult' && !learners.some((l) => m.guardianOf.includes(l));
  }

  /** Would these people be a private one-to-one between an adult and someone else's child? */
  private unsafe(people: Person[]): boolean {
    if (this.circleKind === 'staff') return false;
    const learners = people.filter((p) => p.kind === 'learner').map((p) => p.id);
    if (learners.length >= 2) return false;
    return people.some((p) => this.isOutsideAdult(p, learners));
  }

  join(person: Person): JoinResult {
    if (this.closed) return { ok: false, reason: 'closed' };
    const again = this.members.get(person.id);
    if (again) {
      // A rejoin (reconnecting, BT-12): the old connection is replaced; the phone gets the program.
      this.sendState();
      this.sendSnapshotTo(person.id);
      return { ok: true };
    }
    const people = [...this.members.values(), person];
    const learners = people.filter((p) => p.kind === 'learner').length;
    if (people.length > this.maxPeople || learners > this.maxLearners) {
      return { ok: false, reason: 'full' };
    }
    if (this.unsafe(people)) return { ok: false, reason: 'one_to_one' };
    const used = new Set([...this.members.values()].map((m) => m.colour));
    let colour = 0;
    while (used.has(colour)) colour += 1;
    const at = this.now();
    this.members.set(person.id, {
      ...person,
      colour,
      joinedAt: at,
      lastMessageAt: 0,
      lastResyncAt: 0
    });
    this.peak = Math.max(this.peak, this.members.size);
    if (this.driver === null) this.driver = person.id;
    this.sendState();
    if (this.driver !== person.id) {
      this.sendSnapshotTo(person.id);
      // A fresh copy from the driver, so the newcomer has every change.
      this.wire.send(this.driver, { t: 'need_snapshot' });
    }
    return { ok: true };
  }

  leave(id: string): void {
    const m = this.members.get(id);
    if (!m) return;
    this.memberMs += this.now() - m.joinedAt;
    this.members.delete(id);
    if (this.asking?.by === id) this.asking = null;
    if (this.driver === id) {
      const next = this.asking?.by ?? this.members.keys().next().value ?? null;
      this.driver = next;
      this.asking = null;
    }
    // If the room is now one adult with someone else's child, the adult is moved out.
    const learners = this.learners().map((l) => l.id);
    if (this.circleKind !== 'staff' && learners.length < 2) {
      for (const other of [...this.members.values()]) {
        if (this.isOutsideAdult(other, learners) && this.unsafe([...this.members.values()])) {
          this.wire.close(other.id, 'one_to_one');
          this.leave(other.id);
          return;
        }
      }
    }
    if (this.members.size === 0) this.snapshot = null;
    else this.sendState();
  }

  /** A message from a phone. Anything not understood is ignored. */
  message(from: string, raw: string): void {
    const m = this.members.get(from);
    if (!m || raw.length > MAX_MESSAGE) return;
    let msg: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return;
      msg = parsed as Record<string, unknown>;
    } catch {
      return;
    }
    const isDriver = this.driver === from;
    switch (msg['t']) {
      case 'ops': {
        // Blockly change events from the driver, relayed in order (BT-6).
        const ops = msg['ops'];
        if (!isDriver || !Array.isArray(ops) || ops.length === 0 || ops.length > 200) return;
        this.broadcast({ t: 'ops', by: from, ops }, from);
        return;
      }
      case 'snapshot': {
        if (!isDriver || typeof msg['program'] !== 'object' || msg['program'] === null) return;
        this.snapshot = msg['program'];
        for (const id of this.members.keys()) if (id !== from) this.sendSnapshotTo(id);
        return;
      }
      case 'resync': {
        // A member whose copy went wrong (a change that didn't apply) asks for the whole program.
        if (isDriver || this.driver === null || !this.slowEnough(m, 'lastResyncAt')) return;
        this.wire.send(this.driver, { t: 'need_snapshot' });
        return;
      }
      case 'point': {
        const block = msg['block'];
        if (typeof block !== 'string' || !/^[\w$!#%()*+,./:;=?@[\]^`{|}~-]{1,40}$/.test(block))
          return;
        if (!this.slowEnough(m)) return;
        this.broadcast({ t: 'point', by: from, block });
        return;
      }
      case 'msg': {
        const id = msg['id'];
        if (!this.pictures) return;
        if (typeof id !== 'string' || !(PICTURES as readonly string[]).includes(id)) return;
        if (!this.slowEnough(m)) return;
        this.broadcast({ t: 'msg', by: from, id });
        return;
      }
      case 'ask': {
        if (!this.swap) return;
        if (isDriver || this.driver === null || this.asking) return;
        this.asking = { by: from, at: this.now() };
        this.wire.send(this.driver, { t: 'ask', by: from });
        return;
      }
      case 'pass': {
        const to = msg['to'];
        if (!this.swap || !isDriver || typeof to !== 'string' || !this.members.has(to)) return;
        this.setDriver(to);
        return;
      }
      case 'not_now': {
        if (!isDriver || !this.asking) return;
        this.wire.send(this.asking.by, { t: 'not_now' });
        this.asking = null;
        return;
      }
      case 'take': {
        // A teacher or coach takes control at any time (BT-7); a parent in a family room too.
        if (m.kind !== 'adult' || isDriver) return;
        this.setDriver(from);
        return;
      }
      case 'run': {
        // Run together (BT-10): the same world and seed on every phone.
        const seed = msg['seed'];
        if (typeof seed !== 'number' || !Number.isInteger(seed) || seed < 0 || seed >= 2 ** 32)
          return;
        if (!this.slowEnough(m)) return;
        this.broadcast({ t: 'run', by: from, seed });
        return;
      }
      case 'voice': {
        // Push to talk (BT-13): asking for a voice token; the database decides (BT-14).
        if (!this.slowEnough(m, 'lastResyncAt')) return;
        this.wire.voice?.('ask', m);
        return;
      }
      case 'report': {
        this.reports += 1;
        // Report also ends voice for the room (BT-16).
        this.wire.voice?.('report', m);
        for (const a of this.members.values()) {
          if (a.kind === 'adult' && a.id !== from) this.wire.send(a.id, { t: 'report' });
        }
        return;
      }
      default:
        return;
    }
  }

  /** Called every few seconds: the 30-second answer to Ask for control, and the 2-hour limit. */
  tick(): void {
    const at = this.now();
    if (this.asking && at - this.asking.at >= ASK_MS && this.members.has(this.asking.by)) {
      this.setDriver(this.asking.by);
    }
    if (at - this.openedAt >= this.roomMs) this.closeAll('time');
  }

  /** Who is in the room now, for the voice check (BT-14). */
  present(): { learners: string[]; adults: string[] } {
    const all = [...this.members.values()];
    return {
      learners: all.filter((m) => m.kind === 'learner').map((m) => m.id),
      adults: all.filter((m) => m.kind === 'adult').map((m) => m.id)
    };
  }

  /** The learners in the room, for the rooms service's switch check (BT-5). */
  learnerIds(): string[] {
    return this.learners().map((m) => m.id);
  }

  /** Takes one person out of the room: their parent switched Build together off (BT-5). */
  remove(id: string, reason: string): void {
    if (!this.members.has(id)) return;
    this.wire.close(id, reason);
    this.leave(id);
  }

  /** Ends the room for everyone (time limit, or Build together switched off). */
  closeAll(reason: string): void {
    this.closed = true;
    for (const id of [...this.members.keys()]) {
      this.wire.close(id, reason);
      this.leave(id);
    }
  }

  private setDriver(id: string): void {
    this.driver = id;
    this.asking = null;
    this.broadcast({ t: 'driver', id });
  }

  private slowEnough(
    m: Member,
    budget: 'lastMessageAt' | 'lastResyncAt' = 'lastMessageAt'
  ): boolean {
    const at = this.now();
    if (at - m[budget] < SLOW_MS) return false;
    m[budget] = at;
    return true;
  }

  private broadcast(message: Outgoing, except?: string): void {
    for (const id of this.members.keys()) if (id !== except) this.wire.send(id, message);
  }

  private sendSnapshotTo(id: string): void {
    if (this.snapshot !== null) this.wire.send(id, { t: 'snapshot', program: this.snapshot });
  }

  private sendState(): void {
    const members = [...this.members.values()].map((m) => ({
      id: m.id,
      kind: m.kind,
      name: m.name,
      avatar: m.avatar,
      colour: m.colour
    }));
    for (const id of this.members.keys()) {
      this.wire.send(id, {
        t: 'state',
        you: id,
        driver: this.driver,
        members,
        // What the phone shows (MOD-g4u, MOD-g4v): the buttons for what is switched off go.
        pictures: this.pictures,
        swap: this.swap
      });
    }
  }
}
