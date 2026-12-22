// Build together voice (build together spec BT-B: BT-13 to BT-17). The database decides who may
// talk from who is in the room (room_voice_check, migration 0258); this file turns its answer into
// a microphone-only token for the live sessions media server (ADR-0022), adds the room's talking
// minutes as they pass, and ends voice for everyone (the media server room is deleted) on Report,
// a switch turned off, someone joining who changes the answer, or the time cap.
//
// Children in a class or team room (BT-D3, build together §2a): each child talks only once their
// own parent said yes for this room (Ask to talk, room_voice_ask); the others keep picture
// messages. Adults never talk there. A parent of a child in the room may listen, muted, and
// everyone sees "A parent is listening".
//
// Nothing is recorded, stored or transcribed (BT-15): audio goes phone to media server to phone.
// The media server never sees a learner id or a name: each person's identity there is a keyed
// hash of the room and their id, and the phones learn whose it is from the room's own state.
import { adminToken, joinToken } from '../../../packages/live/src/token';

export interface VoiceEnv {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_KEY: string;
  ROOM_KEY: string;
  /** The live sessions media server (the same one apps/live uses). Unset: voice is unavailable. */
  LIVEKIT_URL?: string;
  LIVEKIT_API_KEY?: string;
  LIVEKIT_API_SECRET?: string;
}

export interface VoiceDeps {
  fetch: typeof fetch;
  now?: () => number;
}

/** Why voice is off, as the database (or this service) says. The phone has words for each. */
export type VoiceWhy =
  | 'closed'
  | 'module'
  | 'switch'
  | 'children'
  | 'guardian'
  | 'reported'
  | 'time'
  | 'unavailable'
  // Children's voice (BT-C, migration 0259): the teacher hasn't switched voice on for this room,
  // a child present has no parent consent on file, or a child present has used today's minutes.
  | 'teacher'
  | 'consent'
  | 'child_time'
  // Children's rooms (BT-D3): the school switched children's voice off, or an adult asked to talk
  // (adults listen only, and only a child's own parent).
  | 'school'
  | 'adult';

/** Where a child's Ask to talk stands (room_voice_ask, migration 0376). */
export type AskState =
  'waiting' | 'no' | 'consent' | 'school' | 'children' | 'closed' | 'child_time';
const ASK_STATES = new Set<string>(['waiting', 'no', 'consent', 'school', 'children', 'closed']);

export interface VoiceCheck {
  allowed: boolean;
  why: VoiceWhy | null;
  maxMinutes: number;
  usedMinutes: number;
  /** Children are talking (BT-C): every phone shows the 🔴 sign, and their minutes are counted. */
  children: boolean;
  /** A children's room (BT-D3): the children present who may talk. Null: everyone present may. */
  approved: string[] | null;
}

export interface Present {
  learners: string[];
  adults: string[];
}

/** The media server room for a Build together room: never the same name as a live session. */
export const voiceRoomName = (room: string): string => `together-${room}`;
/** Join tokens live 10 minutes; a phone that keeps talking keeps its connection. */
export const VOICE_TOKEN_SECONDS = 600;
/** Talking minutes are added, and the answer checked again, once a minute while voice is on. */
export const VOICE_MINUTE_MS = 60_000;

const WHYS = new Set<string>([
  'closed',
  'module',
  'switch',
  'children',
  'guardian',
  'reported',
  'time',
  'unavailable',
  'teacher',
  'consent',
  'child_time',
  'school',
  'adult'
]);

async function serviceRpc(
  env: VoiceEnv,
  deps: VoiceDeps,
  name: string,
  args: object
): Promise<unknown> {
  const res = await deps.fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_KEY}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify(args)
  });
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const text = await res.text();
  return text ? (JSON.parse(text) as unknown) : null;
}

/** May the people present talk? Anything unreadable counts as no ('closed'). */
export async function voiceCheck(
  env: VoiceEnv,
  deps: VoiceDeps,
  room: string,
  present: Present
): Promise<VoiceCheck> {
  const body = (await serviceRpc(env, deps, 'room_voice_check', {
    p_room: room,
    p_learners: present.learners,
    p_adults: present.adults
  })) as Record<string, unknown> | null;
  const why = typeof body?.['why'] === 'string' && WHYS.has(body['why']) ? body['why'] : null;
  const allowed = body?.['allowed'] === true && why === null;
  return {
    allowed,
    why: allowed ? null : ((why as VoiceWhy | null) ?? 'closed'),
    maxMinutes: Number(body?.['max_minutes'] ?? 0) || 0,
    usedMinutes: Number(body?.['used_minutes'] ?? 0) || 0,
    children: allowed && body?.['children'] === true,
    approved:
      allowed && Array.isArray(body?.['approved'])
        ? (body['approved'] as unknown[]).filter((x): x is string => typeof x === 'string')
        : null
  };
}

/** A person's identity on the media server: a keyed hash, never their id or name. */
export async function voiceIdentity(roomKey: string, room: string, id: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(roomKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`voice.${room}.${id}`))
  );
  return `v${[...sig.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export type VoiceOut =
  | { t: 'voice_token'; url: string; token: string; identity: string; minutesLeft: number }
  | {
      t: 'voice_on';
      minutesLeft: number;
      identities: Record<string, string>;
      /** Children are talking: every phone shows the 🔴 sign; their parents may listen (BT-25). */
      children: boolean;
    }
  | { t: 'voice_off'; why: VoiceWhy }
  /** BT-D3: the child's Ask to talk went to their parent, or the parent said no, and so on. */
  | { t: 'voice_wait'; state: AskState }
  /** BT-25: whether a parent is listening now; every phone in the room shows it. */
  | { t: 'listening'; on: boolean };

/** A parent's request to listen (BT-25), from room_voice_listen: who, and their children. */
export interface Listen {
  user: string;
  children: string[];
}

export type ListenResult =
  | { ok: true; url: string; token: string; identity: string }
  | { ok: false; why: 'unavailable' | 'off' | 'not_here' };

/** How the controller talks to the room's phones (the Durable Object's sockets). */
export interface VoiceWire {
  send(to: string, message: VoiceOut): void;
  broadcast(message: VoiceOut): void;
}

/**
 * Voice for one Build together room. One at a time: every call waits for the one before, so a
 * Report can't race a token.
 */
export class Voice {
  on = false;
  private ended: VoiceWhy | null = null;
  private lastMinuteAt = 0;
  /** The last answer said children are talking: their minutes count towards each one's day. */
  private children = false;
  /** The people holding a token, by member id, with their media server identity. */
  private readonly talkers = new Map<string, string>();
  /** Parents listening (BT-25), by user id: their media server identity and their children. */
  private readonly listeners = new Map<string, { identity: string; children: string[] }>();
  private queue: Promise<unknown> = Promise.resolve();
  private readonly env: VoiceEnv;
  private readonly deps: VoiceDeps;
  private readonly room: string;
  private readonly wire: VoiceWire;

  constructor(env: VoiceEnv, deps: VoiceDeps, room: string, wire: VoiceWire) {
    this.env = env;
    this.deps = deps;
    this.room = room;
    this.wire = wire;
  }

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.queue.then(fn, fn);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private get configured(): boolean {
    return Boolean(this.env.LIVEKIT_URL && this.env.LIVEKIT_API_KEY && this.env.LIVEKIT_API_SECRET);
  }

  /** A member asks to talk (opens voice, or joins voice already on). */
  ask(member: string, present: Present): Promise<void> {
    return this.serial(async () => {
      if (!this.configured) return this.wire.send(member, { t: 'voice_off', why: 'unavailable' });
      if (this.ended) return this.wire.send(member, { t: 'voice_off', why: this.ended });
      let check: VoiceCheck;
      try {
        check = await voiceCheck(this.env, this.deps, this.room, present);
      } catch {
        return this.wire.send(member, { t: 'voice_off', why: 'unavailable' });
      }
      if (!check.allowed) {
        if (this.on) await this.stop(check.why ?? 'closed');
        else this.wire.send(member, { t: 'voice_off', why: check.why ?? 'closed' });
        if (check.why === 'reported' || check.why === 'time') this.ended = check.why;
        return;
      }
      if (check.approved !== null && !check.approved.includes(member)) {
        // A children's room (BT-D3): an adult never talks; a child asks their own parent.
        if (!present.learners.includes(member)) {
          return this.wire.send(member, { t: 'voice_off', why: 'adult' });
        }
        let state: AskState;
        try {
          const a = (await serviceRpc(this.env, this.deps, 'room_voice_ask', {
            p_room: this.room,
            p_learner: member
          })) as Record<string, unknown> | null;
          const s = a?.['state'];
          // Yes, but not approved now: today's minutes are used up.
          state =
            s === 'yes'
              ? 'child_time'
              : typeof s === 'string' && ASK_STATES.has(s)
                ? (s as AskState)
                : 'closed';
        } catch {
          return this.wire.send(member, { t: 'voice_off', why: 'unavailable' });
        }
        return this.wire.send(member, { t: 'voice_wait', state });
      }
      const identity = await voiceIdentity(this.env.ROOM_KEY, this.room, member);
      const token = await joinToken({
        apiKey: this.env.LIVEKIT_API_KEY ?? '',
        apiSecret: this.env.LIVEKIT_API_SECRET ?? '',
        identity,
        name: '',
        role: 'talker',
        room: voiceRoomName(this.room),
        now: this.now(),
        ttlSeconds: VOICE_TOKEN_SECONDS
      });
      const minutesLeft = Math.max(0, check.maxMinutes - check.usedMinutes);
      this.talkers.set(member, identity);
      this.children = check.children;
      if (!this.on) {
        this.on = true;
        this.lastMinuteAt = this.now();
      }
      this.wire.send(member, {
        t: 'voice_token',
        url: this.env.LIVEKIT_URL ?? '',
        token,
        identity,
        minutesLeft
      });
      this.wire.broadcast({
        t: 'voice_on',
        minutesLeft,
        identities: Object.fromEntries(this.talkers),
        children: check.children
      });
    });
  }

  /** Someone joined or left while voice is on: the answer may have changed (BT-14). */
  changed(present: Present, gone?: string): Promise<void> {
    return this.serial(async () => {
      if (gone) this.talkers.delete(gone);
      await this.dropListeners(present);
      if (!this.on) return;
      const check = await this.recheck(present);
      // Still on: everyone (a newcomer too) hears who holds a token and the time left.
      if (check && this.on) {
        this.wire.broadcast({
          t: 'voice_on',
          minutesLeft: Math.max(0, check.maxMinutes - check.usedMinutes),
          identities: Object.fromEntries(this.talkers),
          children: check.children
        });
      }
    });
  }

  /** Every few seconds: once a minute while voice is on, add the minute and check again. */
  tick(present: Present): Promise<void> {
    return this.serial(async () => {
      if (!this.on || this.now() - this.lastMinuteAt < VOICE_MINUTE_MS) return;
      this.lastMinuteAt += VOICE_MINUTE_MS;
      try {
        // Children's minutes also count towards each child's day (BT-C); family voice doesn't.
        await (this.children
          ? serviceRpc(this.env, this.deps, 'room_voice_minute', {
              p_room: this.room,
              p_learners: present.learners
            })
          : serviceRpc(this.env, this.deps, 'room_voice_used', {
              p_room: this.room,
              p_minutes: 1
            }));
      } catch {
        // Counted at the next minute's check; the database's cap still holds.
      }
      await this.recheck(present);
    });
  }

  /**
   * Report (BT-16, BT-27): voice ends for the rest of the room's life, and who reported is logged.
   * The children present are sent so the database tells their parents (it keeps only the room's
   * own learners); the safeguarding team is emailed from the database by the notify service.
   */
  report(
    member: string,
    kind: 'learner' | 'adult',
    present: Present = { learners: [], adults: [] }
  ): Promise<void> {
    return this.serial(async () => {
      try {
        await serviceRpc(this.env, this.deps, 'room_voice_report', {
          p_room: this.room,
          p_learner: kind === 'learner' ? member : null,
          p_user: kind === 'adult' ? member : null,
          p_present: present.learners
        });
      } finally {
        // Voice ends whether or not the log could be written.
        this.ended = 'reported';
        await this.stop('reported');
      }
    });
  }

  /** The room closed, or Build together was switched off: voice goes with it. */
  close(): Promise<void> {
    return this.serial(async () => {
      if (this.on) await this.stop('closed');
    });
  }

  /** Checks again; the answer when voice may carry on, else null (voice stopped, or unknown). */
  private async recheck(present: Present): Promise<VoiceCheck | null> {
    if (present.learners.length + present.adults.length === 0) {
      await this.stop('closed');
      return null;
    }
    let check: VoiceCheck;
    try {
      check = await voiceCheck(this.env, this.deps, this.room, present);
    } catch {
      // The database couldn't be reached: voice carries on until the next check, as rooms do.
      return null;
    }
    if (!check.allowed) {
      if (check.why === 'reported' || check.why === 'time') this.ended = check.why;
      await this.stop(check.why ?? 'closed');
      return null;
    }
    this.children = check.children;
    if (check.approved !== null) {
      // BT-D3: a child no longer approved (today's minutes used up) stops talking; the rest go on.
      const approved = check.approved;
      for (const [member, identity] of [...this.talkers]) {
        if (approved.includes(member)) continue;
        this.talkers.delete(member);
        await this.removeFromMedia(identity);
        this.wire.send(member, { t: 'voice_off', why: 'child_time' });
      }
      if (this.talkers.size === 0) {
        await this.stop('closed');
        return null;
      }
    }
    return check;
  }

  /**
   * A parent asks to listen (BT-25). Only in a children's room where voice may be on, only while
   * one of their own children is in it; muted (subscribe only) and hidden on the media server,
   * while every phone in the room shows "A parent is listening".
   */
  listen(who: Listen, present: Present): Promise<ListenResult> {
    return this.serial(async (): Promise<ListenResult> => {
      if (!this.configured) return { ok: false, why: 'unavailable' };
      if (this.ended || !who.children.some((c) => present.learners.includes(c))) {
        return { ok: false, why: this.ended ? 'off' : 'not_here' };
      }
      let check: VoiceCheck;
      try {
        check = await voiceCheck(this.env, this.deps, this.room, present);
      } catch {
        return { ok: false, why: 'unavailable' };
      }
      if (!check.allowed || check.approved === null) return { ok: false, why: 'off' };
      const identity = await voiceIdentity(this.env.ROOM_KEY, this.room, `listen.${who.user}`);
      const token = await joinToken({
        apiKey: this.env.LIVEKIT_API_KEY ?? '',
        apiSecret: this.env.LIVEKIT_API_SECRET ?? '',
        identity,
        name: '',
        role: 'observer',
        room: voiceRoomName(this.room),
        now: this.now(),
        ttlSeconds: VOICE_TOKEN_SECONDS
      });
      const was = this.listeners.size > 0;
      this.listeners.set(who.user, { identity, children: who.children });
      if (!was) this.wire.broadcast({ t: 'listening', on: true });
      return { ok: true, url: this.env.LIVEKIT_URL ?? '', token, identity };
    });
  }

  /** Whether a parent is listening now, for a phone that has just joined. */
  get listening(): boolean {
    return this.listeners.size > 0;
  }

  /** A parent whose children have all left stops listening (BT-25). */
  private async dropListeners(present: Present): Promise<void> {
    if (this.listeners.size === 0) return;
    for (const [user, l] of [...this.listeners]) {
      if (l.children.some((c) => present.learners.includes(c))) continue;
      this.listeners.delete(user);
      await this.removeFromMedia(l.identity);
    }
    if (this.listeners.size === 0) this.wire.broadcast({ t: 'listening', on: false });
  }

  /** Ends one person's media server connection (their token alone would last 10 minutes). */
  private async removeFromMedia(identity: string): Promise<void> {
    if (!this.configured) return;
    try {
      const name = voiceRoomName(this.room);
      const token = await adminToken({
        apiKey: this.env.LIVEKIT_API_KEY ?? '',
        apiSecret: this.env.LIVEKIT_API_SECRET ?? '',
        room: name,
        now: this.now()
      });
      const base = (this.env.LIVEKIT_URL ?? '').replace(/^ws/, 'http').replace(/\/+$/, '');
      await this.deps.fetch(`${base}/twirp/livekit.RoomService/RemoveParticipant`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ room: name, identity })
      });
    } catch {
      // Their token runs out within 10 minutes; voice for them is already off here.
    }
  }

  private async stop(why: VoiceWhy): Promise<void> {
    const wasOn = this.on;
    this.on = false;
    this.children = false;
    this.talkers.clear();
    this.wire.broadcast({ t: 'voice_off', why });
    // Listening goes with voice (BT-25): the media room is deleted for everyone.
    const listened = this.listeners.size > 0;
    this.listeners.clear();
    if (listened) this.wire.broadcast({ t: 'listening', on: false });
    if ((wasOn || listened) && this.configured) await this.deleteMediaRoom();
  }

  /** Ends every connection on the media server at once (tokens alone would last 10 minutes). */
  private async deleteMediaRoom(): Promise<void> {
    try {
      const name = voiceRoomName(this.room);
      const token = await adminToken({
        apiKey: this.env.LIVEKIT_API_KEY ?? '',
        apiSecret: this.env.LIVEKIT_API_SECRET ?? '',
        room: name,
        now: this.now()
      });
      const base = (this.env.LIVEKIT_URL ?? '').replace(/^ws/, 'http').replace(/\/+$/, '');
      await this.deps.fetch(`${base}/twirp/livekit.RoomService/DeleteRoom`, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ room: name })
      });
    } catch {
      // The phones were told voice is off and leave the media room themselves.
    }
  }
}
