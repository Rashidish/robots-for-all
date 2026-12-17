// Build together voice (build together spec BT-B: BT-13 to BT-17). The database decides who may
// talk from who is in the room (room_voice_check, migration 0258); this file turns its answer into
// a microphone-only token for the live sessions media server (ADR-0022), adds the room's talking
// minutes as they pass, and ends voice for everyone (the media server room is deleted) on Report,
// a switch turned off, someone joining who changes the answer, or the time cap.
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
  | 'child_time';

export interface VoiceCheck {
  allowed: boolean;
  why: VoiceWhy | null;
  maxMinutes: number;
  usedMinutes: number;
  /** Children are talking (BT-C): every phone shows the 🔴 sign, and their minutes are counted. */
  children: boolean;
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
  'child_time'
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
    children: allowed && body?.['children'] === true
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
      /** Children are talking: the teacher can listen in, and every phone shows the 🔴 sign. */
      children: boolean;
    }
  | { t: 'voice_off'; why: VoiceWhy };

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

  /** Report (BT-16): voice ends for the rest of the room's life, and who reported is logged. */
  report(member: string, kind: 'learner' | 'adult'): Promise<void> {
    return this.serial(async () => {
      try {
        await serviceRpc(this.env, this.deps, 'room_voice_report', {
          p_room: this.room,
          p_learner: kind === 'learner' ? member : null,
          p_user: kind === 'adult' ? member : null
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
    return check;
  }

  private async stop(why: VoiceWhy): Promise<void> {
    const wasOn = this.on;
    this.on = false;
    this.children = false;
    this.talkers.clear();
    this.wire.broadcast({ t: 'voice_off', why });
    if (wasOn && this.configured) await this.deleteMediaRoom();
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
