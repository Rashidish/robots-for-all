// Voice VO-d5 (docs/specs/voice.md use case 9): the big screen's spoken countdowns. Each table's
// clock is read every second; a call is said when its time is crossed (one minute left, ten
// seconds, three, two, one, time's up), once, however many tables cross it together. Words are
// translation keys: the screen says them with a reviewed recording or the device's own voice.

import type { PageVoice } from '../voice/clip-speaker';

/** What the screen page hands the big screen: the switches, reviewed phrases and language. */
export type ScreenVoice = PageVoice & { lang: string };

export const CALLOUTS = [
  { at: 60, key: 'comp_voice_minute' },
  { at: 10, key: 'comp_voice_ten' },
  { at: 3, key: 'comp_voice_three' },
  { at: 2, key: 'comp_voice_two' },
  { at: 1, key: 'comp_voice_one' },
  { at: 0, key: 'comp_voice_time' }
] as const;
export type CalloutKey = (typeof CALLOUTS)[number]['key'];

/**
 * The call to say now, given each table's seconds left a second ago and now: the most urgent one
 * crossed, or null. A table seen for the first time, or a clock that went up (a new run started),
 * says nothing, so opening the screen mid-run is quiet.
 */
export function callout(
  before: ReadonlyMap<number, number>,
  now: ReadonlyMap<number, number>
): CalloutKey | null {
  let best: { at: number; key: CalloutKey } | null = null;
  for (const [table, left] of now) {
    const was = before.get(table);
    if (was === undefined || left > was) continue;
    for (const c of CALLOUTS) {
      if (was > c.at && left <= c.at && (best === null || c.at < best.at)) best = c;
    }
  }
  return best?.key ?? null;
}
