// Build together voice on the phone (build together spec BT-B3, BT-13): push to talk through the
// live sessions media server, with a token the rooms service gives only while the database allows
// (BT-B1, BT-B2). Low bit rate (about 16 kbps), Wi-Fi by default with a data estimate. Nothing is
// recorded (BT-15): the microphone is on only while the talk button is held.
// The media client (livekit-client) loads only when someone joins voice (spec §5).
import type { Room } from 'livekit-client';

/** About 16 kbps for each voice, sending or hearing (BT-13). */
export const VOICE_KBPS = 16;

/** Roughly how much data a minute of voice uses, in MB: your voice up and the others' down. */
export function voiceMbPerMinute(people: number): number {
  const streams = Math.max(1, people);
  return Math.round(((VOICE_KBPS * 60 * streams) / 8 / 1024) * 100) / 100;
}

/** On mobile data (or data saver) voice waits for "use mobile data" (BT-13). Unknown: Wi-Fi. */
export function onMobileData(
  info: { type?: string; saveData?: boolean } | undefined = (
    globalThis.navigator as
      (Navigator & { connection?: { type?: string; saveData?: boolean } }) | undefined
  )?.connection
): boolean {
  if (!info) return false;
  return info.saveData === true || info.type === 'cellular';
}

/** The reasons voice is off, as the rooms service says (apps/rooms/src/voice.ts). */
export const VOICE_WHYS = [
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
] as const;
export type VoiceWhy = (typeof VOICE_WHYS)[number];
export const voiceWhy = (why: unknown): VoiceWhy =>
  (VOICE_WHYS as readonly unknown[]).includes(why) ? (why as VoiceWhy) : 'closed';

/** Where a child's Ask to talk stands (BT-D3); the phone asks again while it's waiting. */
export const ASK_STATES = [
  'waiting',
  'no',
  'consent',
  'school',
  'children',
  'closed',
  'child_time'
] as const;
export type AskState = (typeof ASK_STATES)[number];
export const askState = (state: unknown): AskState =>
  (ASK_STATES as readonly unknown[]).includes(state) ? (state as AskState) : 'closed';
/** How often a waiting phone asks again: the parent may have said yes since. */
export const ASK_AGAIN_MS = 15_000;

export interface VoiceEvents {
  /** The identities speaking now (the phone maps them to members with the room's identities). */
  speaking(identities: string[]): void;
  /** The line to the media server ended (deleted room, lost connection). */
  ended(): void;
  /** The browser blocked playing sound until a tap. */
  needsTap(blocked: boolean): void;
}

/** One phone's voice line. Connect once per token; hold() turns the microphone on and off. */
export class VoiceLine {
  private room: Room | null = null;
  private readonly sounds: HTMLMediaElement[] = [];
  private readonly events: VoiceEvents;
  talking = false;

  constructor(events: VoiceEvents) {
    this.events = events;
  }

  get connected(): boolean {
    return this.room !== null;
  }

  async connect(url: string, token: string): Promise<boolean> {
    const lk = await import('livekit-client');
    const r = new lk.Room({
      adaptiveStream: false,
      dynacast: false,
      publishDefaults: { audioPreset: { maxBitrate: VOICE_KBPS * 1000 }, dtx: true, red: false },
      audioCaptureDefaults: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
    r.on(lk.RoomEvent.TrackSubscribed, (track) => {
      if (track.kind !== lk.Track.Kind.Audio) return;
      const el = track.attach();
      el.hidden = true;
      document.body.append(el);
      this.sounds.push(el);
    })
      .on(lk.RoomEvent.TrackUnsubscribed, (track) => {
        for (const el of track.detach()) {
          el.remove();
          const i = this.sounds.indexOf(el);
          if (i >= 0) this.sounds.splice(i, 1);
        }
      })
      .on(lk.RoomEvent.ActiveSpeakersChanged, (speakers) => {
        this.events.speaking(speakers.map((p) => p.identity));
      })
      .on(lk.RoomEvent.AudioPlaybackStatusChanged, () => {
        this.events.needsTap(!r.canPlaybackAudio);
      })
      .on(lk.RoomEvent.Disconnected, () => {
        this.cleanUp();
        this.events.ended();
      });
    try {
      await r.connect(url, token, { autoSubscribe: true });
    } catch {
      return false;
    }
    this.room = r;
    this.events.needsTap(!r.canPlaybackAudio);
    return true;
  }

  /** Push to talk: the microphone is on only while held. */
  async hold(on: boolean): Promise<void> {
    if (!this.room || on === this.talking) return;
    this.talking = on;
    try {
      await this.room.localParticipant.setMicrophoneEnabled(on);
    } catch {
      // No microphone, or the phone said no: stay quiet.
      this.talking = false;
    }
  }

  /** A tap that lets the browser play the others' voices. */
  async startAudio(): Promise<void> {
    await this.room?.startAudio();
  }

  async leave(): Promise<void> {
    const r = this.room;
    this.cleanUp();
    await r?.disconnect();
  }

  private cleanUp(): void {
    this.room = null;
    this.talking = false;
    for (const el of this.sounds.splice(0)) el.remove();
  }
}
