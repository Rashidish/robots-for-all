// Putting MicroPython on a Pico or ESP32 once (EL-j2d, ADR-0030 point 4). The profile lists the
// ways a board offers (`flash.setup`): the Pico's UF2 drive, an ESP32 from a computer with esptool,
// or an ESP32 from this phone with esptool-js. esptool-js (Espressif, Apache-2.0) is the one large
// dependency, so it loads only when someone chooses "from this phone" and taps the button, never with
// the editor or the lab. The firmware file is always ours (served from our domain) and its SHA-256 is
// checked before anything is written to the board.
import type { ControllerProfile } from './controllers';
import { canReachBoard, USB_FILTERS, type PortLike } from './port';

export type SetupWay = ControllerProfile['flash']['setup'][number];
export type Firmware = NonNullable<ControllerProfile['flash']['firmware']>;

/** Where MicroPython's ESP32 (classic) image starts in flash: its bootloader is at 0x1000. */
export const ESP32_FIRMWARE_ADDRESS = 0x1000;

/** The ways to show for this board on this device: "from this phone" only where a port can be reached. */
export function setupWays(profile: ControllerProfile, reach = canReachBoard()): SetupWay[] {
  if (profile.flash.route !== 'raw-repl-serial') return [];
  return profile.flash.setup.filter((way) => way !== 'phone' || reach);
}

/** The file's name as the person saves it (the last part of its path on our domain). */
export function firmwareName(firmware: Firmware): string {
  return firmware.file.slice(firmware.file.lastIndexOf('/') + 1);
}

/** esptool's commands for the computer way, with the file name filled in (not words, not translated). */
export function esptoolCommands(firmware: Firmware): { erase: string; write: string } {
  const address = `0x${ESP32_FIRMWARE_ADDRESS.toString(16)}`;
  return {
    erase: 'esptool.py --chip esp32 erase_flash',
    write: `esptool.py --chip esp32 write_flash -z ${address} ${firmwareName(firmware)}`
  };
}

export class SetupError extends Error {
  constructor(readonly kind: 'download' | 'mismatch' | 'board') {
    super(kind);
  }
}

const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');

/** Downloads the firmware from our domain and checks it against the profile's SHA-256. */
export async function fetchFirmware(
  firmware: Firmware,
  fetchFn: typeof fetch = fetch
): Promise<Uint8Array> {
  let bytes: ArrayBuffer;
  try {
    const response = await fetchFn(firmware.file);
    if (!response.ok) throw new Error(String(response.status));
    bytes = await response.arrayBuffer();
  } catch {
    throw new SetupError('download');
  }
  if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== firmware.sha256)
    throw new SetupError('mismatch');
  return new Uint8Array(bytes);
}

export type SetupStep = 'loading' | 'connecting' | 'writing' | 'done';

/** The part of esptool-js we use, so tests can stand a pretend loader in for it. */
export interface EspTool {
  Transport: new (port: never) => unknown;
  ESPLoader: new (options: { transport: never; baudrate: number; romBaudrate?: number }) => {
    main: () => Promise<string>;
    writeFlash: (options: {
      fileArray: { data: Uint8Array; address: number }[];
      flashMode: 'keep';
      flashFreq: 'keep';
      flashSize: 'keep';
      eraseAll: boolean;
      compress: boolean;
      reportProgress?: (fileIndex: number, written: number, total: number) => void;
    }) => Promise<void>;
    after: (mode?: 'hard_reset') => Promise<void>;
  };
}

export interface PhoneDeps {
  /** Loads esptool-js (only when this runs). */
  load: () => Promise<EspTool>;
  /** Asks the person to choose the board's port (not opened: esptool-js opens it). */
  choosePort: () => Promise<PortLike>;
  fetchFn?: typeof fetch;
}

async function choosePort(nav: Navigator = navigator): Promise<PortLike> {
  const own = (nav as Navigator & { serial?: { requestPort: (o: unknown) => Promise<PortLike> } })
    .serial;
  const api = own ?? ((await import('web-serial-polyfill')).serial as unknown as typeof own);
  if (!api) throw new SetupError('board');
  return api.requestPort({ filters: USB_FILTERS });
}

const defaultDeps: PhoneDeps = {
  load: async () => (await import('esptool-js')) as unknown as EspTool,
  choosePort: () => choosePort()
};

/**
 * Puts MicroPython on an ESP32 from this phone (or this computer's browser): checks the file, then
 * lets esptool-js clear the board and write it, and restarts the board. Throws SetupError, or the
 * port chooser's own error when the person closes it (see port.ts `cancelled`).
 */
export async function setUpFromPhone(
  firmware: Firmware,
  onStep: (step: SetupStep, progress?: number) => void,
  deps: PhoneDeps = defaultDeps
): Promise<void> {
  onStep('loading');
  const data = await fetchFirmware(firmware, deps.fetchFn);
  const tool = await deps.load();
  const port = await deps.choosePort();
  onStep('connecting');
  try {
    const transport = new tool.Transport(port as never);
    const loader = new tool.ESPLoader({ transport: transport as never, baudrate: 460800 });
    await loader.main();
    onStep('writing', 0);
    await loader.writeFlash({
      fileArray: [{ data, address: ESP32_FIRMWARE_ADDRESS }],
      flashMode: 'keep',
      flashFreq: 'keep',
      flashSize: 'keep',
      eraseAll: true,
      compress: true,
      reportProgress: (_i, written, total) =>
        onStep('writing', total ? Math.round((written / total) * 100) : 0)
    });
    await loader.after('hard_reset');
  } catch {
    throw new SetupError('board');
  } finally {
    await port.close().catch(() => undefined);
  }
  onStep('done');
}
