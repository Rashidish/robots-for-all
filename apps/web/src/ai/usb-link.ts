// One USB link to a micro:bit for the whole AI Lab page (AI-7, AI-10, AI-14): the trainers'
// collect and test steps each show their own panel, and the micro:bit stays connected between
// them. Readings from the sensor sender come in; the phone's guesses go out. Chrome or Edge only
// (WebUSB). Nothing is stored.
import type { Reading } from '../../../../packages/blocks/src/ai';
import { countAction } from '../impact/actions';
import { countMicrobit } from '../impact/boards';

type Listener = (r: Reading) => void;
let listeners: Listener[] = [];
let link: { serialWrite(data: string): Promise<void> } | null = null;

/** Whether this browser can talk to a micro:bit by USB. */
export const canUseUsb = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.usb === 'object' && navigator.usb !== null;

export const isConnected = (): boolean => link !== null;

/** Connects once (the browser asks the learner to pick the micro:bit); throws if it can't. */
export async function connect(): Promise<void> {
  if (link) return;
  const [{ createUSBConnection }, { readSensorLines }] = await Promise.all([
    import('@microbit/microbit-connection/usb'),
    import('../../../../packages/blocks/src/ai')
  ]);
  const usb = createUSBConnection();
  let kept = '';
  let first = true;
  let chipsChecked = false;
  usb.addEventListener('serialdata', (e: { data: string }) => {
    const r = readSensorLines(kept, e.data);
    kept = r.rest;
    // Impact reporting IR-8c2: the expansion board's chip, once a connection.
    if (r.chips && !chipsChecked) {
      chipsChecked = true;
      void import('../impact/chips').then(({ confirmChips }) => confirmChips(r.chips ?? [], usb));
    }
    // Impact reporting IR-8b: sensor readings shown, once a connection.
    if (first && r.readings.length > 0) {
      first = false;
      countAction('sensor_reading');
    }
    for (const reading of r.readings) listeners.forEach((l) => l(reading));
  });
  await usb.connect();
  link = usb;
  countAction('board_connect');
  countMicrobit('connect', usb);
}

/** Hears each reading the sensor sender prints; returns the way to stop listening. */
export function onReading(l: Listener): () => void {
  listeners = [...listeners, l];
  return () => {
    listeners = listeners.filter((o) => o !== l);
  };
}

/** The line the micro:bit's rfa_ai.py reads: the group the phone sees (or -1) and how sure. */
export const guessLine = (index: number, sure: number): string =>
  `ai:${Math.trunc(index)},${Math.max(0, Math.min(100, Math.round(sure)))}\n`;

/** Sends the phone's guess to the micro:bit; false when not connected or it failed. */
export async function sendGuess(index: number, sure: number): Promise<boolean> {
  if (!link) return false;
  try {
    await link.serialWrite(guessLine(index, sure));
    return true;
  } catch {
    return false;
  }
}
