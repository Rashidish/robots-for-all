// Cloudflare Worker entry for the rooms service (route robotsforall.org.za/rooms/*), and the
// Durable Object that is one room (ADR-0024). The room's rules are in room.ts; this file carries
// WebSocket messages in and out, ticks every few seconds, and tells the database when the room
// closes (counts and times only). Nothing is written to Durable Object storage: a room lives in
// memory while people are in it and is gone when they leave. Voice (BT-B) is in voice.ts.
import { type Env, handle, roomCheck, roomClosed, type Ticket } from './handler';
import { Room } from './room';
import { type Listen, Voice } from './voice';

interface Socket {
  accept(): void;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(type: 'message', fn: (event: { data: unknown }) => void): void;
  addEventListener(type: 'close' | 'error', fn: () => void): void;
}
declare const WebSocketPair: { new (): { 0: Socket; 1: Socket } };

const TICK_MS = 5000;
/** The switches are checked every fourth tick (20 seconds), so off ends open rooms (BT-5). */
const CHECK_EVERY = 4;

export class RoomObject {
  private room: Room | null = null;
  private voice: Voice | null = null;
  private roomId = '';
  private readonly sockets = new Map<string, Socket>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticks = 0;
  private checking = false;

  private readonly state: { waitUntil?(p: Promise<unknown>): void };
  private readonly env: Env;

  constructor(state: { waitUntil?(p: Promise<unknown>): void }, env: Env) {
    this.state = state;
    this.env = env;
  }

  fetch(request: Request): Response | Promise<Response> {
    // A parent asking to listen (BT-25): only ever a POST from this service's own handler.
    const listen = request.method === 'POST' ? request.headers.get('x-rooms-listen') : null;
    if (listen !== null) return this.listen(listen);
    let ticket: Ticket;
    try {
      ticket = JSON.parse(request.headers.get('x-rooms-member') ?? '') as Ticket;
    } catch {
      return new Response(null, { status: 400 });
    }
    if (!this.room) {
      this.roomId = ticket.room;
      const send = (to: string, message: object) =>
        this.sockets.get(to)?.send(JSON.stringify(message));
      const voice = new Voice(this.env, { fetch }, ticket.room, {
        send,
        broadcast: (message) => {
          for (const id of this.sockets.keys()) send(id, message);
        }
      });
      this.voice = voice;
      this.room = new Room(
        {
          send: (to, message) => this.sockets.get(to)?.send(JSON.stringify(message)),
          close: (to, reason) => {
            const s = this.sockets.get(to);
            this.sockets.delete(to);
            s?.close(4000, reason);
          },
          voice: (event, from) => {
            const present = this.room?.present() ?? { learners: [], adults: [] };
            this.state.waitUntil?.(
              (event === 'ask'
                ? voice.ask(from.id, present)
                : voice.report(from.id, from.kind, present)
              ).catch(() => undefined)
            );
          }
        },
        Date.now,
        ticket.circleKind,
        {
          people: ticket.maxPeople ?? null,
          learners: ticket.maxLearners ?? null,
          minutes: ticket.maxMinutes ?? null,
          pictures: ticket.pictures ?? null,
          swap: ticket.swap ?? null
        }
      );
      this.timer = setInterval(() => {
        this.room?.tick();
        if (this.room)
          this.state.waitUntil?.(voice.tick(this.room.present()).catch(() => undefined));
        this.closeIfEmpty();
        this.ticks += 1;
        if (this.ticks % CHECK_EVERY === 0) this.state.waitUntil?.(this.checkSwitches());
      }, TICK_MS);
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    const joined = this.room.join({
      id: ticket.id,
      kind: ticket.kind,
      name: ticket.name,
      avatar: ticket.avatar,
      guardianOf: ticket.guardianOf
    });
    if (!joined.ok) {
      server.close(4000, joined.reason);
      this.closeIfEmpty();
    } else {
      // A rejoin replaces the old connection (BT-12).
      this.sockets.get(ticket.id)?.close(4000, 'replaced');
      this.sockets.set(ticket.id, server);
      if (this.voice?.listening) server.send(JSON.stringify({ t: 'listening', on: true }));
      this.voiceChanged();
      server.addEventListener('message', (event) => {
        if (typeof event.data === 'string') this.room?.message(ticket.id, event.data);
      });
      const gone = () => {
        if (this.sockets.get(ticket.id) !== server) return;
        this.sockets.delete(ticket.id);
        this.room?.leave(ticket.id);
        this.voiceChanged(ticket.id);
        this.closeIfEmpty();
      };
      server.addEventListener('close', gone);
      server.addEventListener('error', gone);
    }
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  /** A parent listens, muted, while one of their children is in the room (BT-25). */
  private async listen(raw: string): Promise<Response> {
    const json = (status: number, body: object) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
      });
    let who: Listen;
    try {
      who = JSON.parse(raw) as Listen;
    } catch {
      return json(400, { error: 'listen' });
    }
    if (!this.room || !this.voice) return json(404, { error: 'not_here' });
    const result = await this.voice.listen(who, this.room.present());
    return result.ok
      ? json(200, { url: result.url, token: result.token, identity: result.identity })
      : json(result.why === 'unavailable' ? 503 : 403, { error: result.why });
  }

  /** Ends the room, or takes a child out, when a switch has been turned off since they joined. */
  private async checkSwitches(): Promise<void> {
    if (!this.room || this.checking) return;
    this.checking = true;
    try {
      const result = await roomCheck(this.env, { fetch }, this.roomId, this.room.learnerIds());
      if (!result || !this.room) return;
      if (!result.open) {
        await this.voice?.close();
        this.room.closeAll('off');
      } else {
        for (const id of result.off) this.room.remove(id, 'off');
        if (result.off.length > 0) this.voiceChanged();
      }
      this.closeIfEmpty();
    } catch {
      // The database couldn't be reached: try again at the next check.
    } finally {
      this.checking = false;
    }
  }

  /** Someone joined or left: voice, if on, is checked again for the people now present (BT-14). */
  private voiceChanged(gone?: string): void {
    if (!this.voice || !this.room) return;
    this.state.waitUntil?.(this.voice.changed(this.room.present(), gone).catch(() => undefined));
  }

  private closeIfEmpty(): void {
    if (!this.room || !this.room.isEmpty) return;
    const stats = this.room.stats();
    this.room = null;
    if (this.voice) this.state.waitUntil?.(this.voice.close().catch(() => undefined));
    this.voice = null;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    const done = roomClosed(this.env, { fetch }, this.roomId, stats).catch(() => undefined);
    this.state.waitUntil?.(done);
  }
}

export default {
  fetch: (request: Request, env: Env) => handle(request, env, { fetch })
};
