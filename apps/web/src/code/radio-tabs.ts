// Radio between two editor tabs on the same device (sim-radio spec SR-9), when the learner
// switches on "Talk to my other tab". Packets go through BroadcastChannel, which only reaches
// pages of this site in the same browser on the same device: nothing goes over the network.
import { delivers, type RadioState } from './radio';

export const CHANNEL = 'rfa-radio';

export interface TabPacket {
  from: string;
  radio: RadioState;
  data: Uint8Array;
}

/** What a tab needs from the browser's BroadcastChannel (a fake in tests). */
export interface Channel {
  postMessage(message: TabPacket): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  close(): void;
}

/** Reads a message from another tab; anything else is ignored. */
export function tabPacket(value: unknown): TabPacket | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as Record<string, unknown>;
  const radio = v['radio'] as Record<string, unknown> | undefined;
  if (
    typeof v['from'] !== 'string' ||
    !(v['data'] instanceof Uint8Array) ||
    v['data'].length > 256 ||
    typeof radio?.['enabled'] !== 'boolean' ||
    typeof radio['group'] !== 'number'
  ) {
    return null;
  }
  return {
    from: v['from'],
    radio: { enabled: radio['enabled'], group: radio['group'] },
    data: v['data']
  };
}

/**
 * Joins the tabs' radio. `receivers` are this tab's micro:bits; a packet from another tab goes
 * to each whose radio is on in the sender's group. Returns `send` for this tab's packets.
 */
export function joinTabs(
  channel: Channel,
  id: string,
  receivers: () => { radio: RadioState; deliver: (data: Uint8Array) => void }[]
) {
  channel.onmessage = (event) => {
    const packet = tabPacket(event.data);
    if (!packet || packet.from === id) return;
    for (const r of receivers()) if (delivers(packet.radio, r.radio)) r.deliver(packet.data);
  };
  return {
    // Plain copies: the page's state objects can't be sent between tabs as they are.
    send: (radio: RadioState, data: Uint8Array) =>
      channel.postMessage({
        from: id,
        radio: { enabled: radio.enabled, group: radio.group },
        data: new Uint8Array(data)
      }),
    close: () => {
      channel.onmessage = null;
      channel.close();
    }
  };
}
