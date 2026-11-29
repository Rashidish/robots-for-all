// Radio between two on-screen micro:bits (spec docs/specs/sim-radio.md SR-3): the simulator
// reports each packet it sends ("radio_output") and its radio's state ("state_change" with
// radio: { enabled, group }); the editor passes a packet to the other micro:bit ("radio_input")
// only when both radios are on and their groups match, as real micro:bits do. Nothing leaves
// the page.

export interface RadioState {
  enabled: boolean;
  group: number;
}

export const RADIO_OFF: RadioState = { enabled: false, group: 0 };

/** Whether a packet sent by one micro:bit reaches the other. */
export const delivers = (from: RadioState, to: RadioState): boolean =>
  from.enabled && to.enabled && from.group === to.group;

/** Reads the radio state from a simulator message ("ready" or "state_change"), if it has one. */
export function radioFrom(message: Record<string, unknown>): RadioState | null {
  const holder =
    message['kind'] === 'ready'
      ? (message['state'] as Record<string, unknown> | undefined)
      : message['kind'] === 'state_change'
        ? (message['change'] as Record<string, unknown> | undefined)
        : undefined;
  const radio = holder?.['radio'] as Record<string, unknown> | undefined;
  if (!radio || typeof radio['enabled'] !== 'boolean' || typeof radio['group'] !== 'number') {
    return null;
  }
  return { enabled: radio['enabled'], group: radio['group'] };
}

/** A sent packet's bytes from a "radio_output" message, or null. */
export function packetFrom(message: Record<string, unknown>): Uint8Array | null {
  if (message['kind'] !== 'radio_output') return null;
  const data = message['data'];
  return data instanceof Uint8Array && data.length <= 256 ? data : null;
}
