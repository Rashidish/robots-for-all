// The serial port to a Pico or ESP32 (ADR-0030 point 4; the lab's serial window is serial.ts). Web Serial where the browser has it;
// otherwise web-serial-polyfill (Google, Apache-2.0), which speaks USB CDC over WebUSB. Either one
// loads only when someone sends a program to one of these boards, never with the editor or the lab.
import type { Link } from './rawrepl';

/** USB makers of the boards and their USB-to-serial chips, so the browser lists only likely ports. */
export const USB_FILTERS = [
  { usbVendorId: 0x2e8a }, // Raspberry Pi (the Pico's own USB)
  { usbVendorId: 0x303a }, // Espressif (ESP32-S2, S3 and C3 boards' own USB)
  { usbVendorId: 0x1a86 }, // WCH CH340, on most cheap ESP32 boards
  { usbVendorId: 0x10c4 }, // Silicon Labs CP2102
  { usbVendorId: 0x0403 } // FTDI
];

/** MicroPython's REPL speed on both boards. */
export const BAUD = 115200;

/** The part of a Web Serial port we use (the browser's and the polyfill's both have it). */
export interface PortLike {
  open: (options: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

export interface SerialLike {
  requestPort: (options?: { filters?: { usbVendorId: number }[] }) => Promise<PortLike>;
}

/** Can this browser reach a board at all: Web Serial, or WebUSB for the polyfill. */
export function canReachBoard(nav: Navigator = navigator): boolean {
  return 'serial' in nav || 'usb' in nav;
}

async function serialApi(nav: Navigator): Promise<SerialLike> {
  const own = (nav as Navigator & { serial?: SerialLike }).serial;
  if (own) return own;
  const { serial } = await import('web-serial-polyfill');
  return serial as unknown as SerialLike;
}

export interface BoardPort {
  link: Link;
  close: () => Promise<void>;
}

/** Asks the person to choose the board's port and opens it. Throws if they cancel. */
export async function openBoard(nav: Navigator = navigator): Promise<BoardPort> {
  const api = await serialApi(nav);
  const port = await api.requestPort({ filters: USB_FILTERS });
  await port.open({ baudRate: BAUD });
  if (!port.readable || !port.writable) {
    await port.close();
    throw new Error('port not readable');
  }
  const reader = port.readable.getReader();
  const writer = port.writable.getWriter();
  return {
    link: {
      write: (bytes) => writer.write(bytes),
      read: async () => {
        const { value, done } = await reader.read();
        return done || !value ? null : value;
      }
    },
    close: async () => {
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
      writer.releaseLock();
      await port.close().catch(() => undefined);
    }
  };
}

/** True when the person closed the port chooser without picking one (not an error to show). */
export function cancelled(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'NotFoundError';
}
