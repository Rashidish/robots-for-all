// Copying a program to a Raspberry Pi Pico or an ESP32 (ADR-0030 point 4, electronics lab EL-33):
// MicroPython's raw REPL over a serial port, the way desktop tools do it. The board is stopped,
// put in raw mode, each file is written in small base64 pieces (cheap USB-serial chips drop bytes
// when they get too much at once), and the board restarts to run main.py.
//
// This file knows nothing about Web Serial: it talks to a `Link` (write bytes, read bytes), so the
// tests drive it with a pretend board and serial.ts gives it a real port.

/** A serial connection: bytes out, bytes in (null when the port has closed). */
export interface Link {
  write: (bytes: Uint8Array) => Promise<void>;
  read: () => Promise<Uint8Array | null>;
}

export class ReplError extends Error {
  /** What went wrong, for the status line: the board didn't answer, or MicroPython said no. */
  constructor(
    readonly kind: 'no_answer' | 'board_error' | 'closed',
    readonly detail = ''
  ) {
    super(`${kind}${detail ? `: ${detail}` : ''}`);
  }
}

const CTRL_A = 0x01;
const CTRL_B = 0x02;
const CTRL_C = 0x03;
const CTRL_D = 0x04;
const RAW_PROMPT = 'raw REPL; CTRL-B to exit\r\n>';
/** Bytes per write; the pause between writes lets a CH340 or CP2102 keep up. */
export const WRITE_CHUNK = 256;
/** Bytes of a file per exec. */
export const FILE_CHUNK = 384;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface ReplOptions {
  /** How long to wait for the board to answer, in milliseconds. */
  timeout?: number;
  /** Waits between written pieces (a short setTimeout by default; nothing in tests). */
  pause?: () => Promise<void>;
}

export class RawRepl {
  private buffer = '';
  private readonly timeout: number;
  private readonly pause: () => Promise<void>;
  private pending: Promise<Uint8Array | null> | null = null;

  constructor(
    private readonly link: Link,
    options: ReplOptions = {}
  ) {
    this.timeout = options.timeout ?? 5000;
    this.pause = options.pause ?? (() => new Promise((resolve) => setTimeout(resolve, 10)));
  }

  /** Writes bytes in small pieces. */
  private async send(data: string | Uint8Array): Promise<void> {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    for (let at = 0; at < bytes.length; at += WRITE_CHUNK) {
      await this.link.write(bytes.subarray(at, at + WRITE_CHUNK));
      if (at + WRITE_CHUNK < bytes.length) await this.pause();
    }
  }

  /** Reads until `marker` arrives and returns what came before it; drops the marker. */
  private async readUntil(marker: string, timeout = this.timeout): Promise<string> {
    const deadline = Date.now() + timeout;
    for (;;) {
      const at = this.buffer.indexOf(marker);
      if (at >= 0) {
        const before = this.buffer.slice(0, at);
        this.buffer = this.buffer.slice(at + marker.length);
        return before;
      }
      const left = deadline - Date.now();
      if (left <= 0) throw new ReplError('no_answer');
      // A read still waiting from an earlier timeout is reused, so no bytes are lost.
      this.pending ??= this.link.read();
      const timer = new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), left));
      const got = await Promise.race([this.pending, timer]);
      if (got === 'timeout') continue;
      this.pending = null;
      if (got === null) throw new ReplError('closed');
      this.buffer += decoder.decode(got, { stream: true });
    }
  }

  /** Stops whatever runs on the board and enters the raw REPL. */
  async enter(): Promise<void> {
    // Ctrl-C twice stops a running program; Ctrl-A asks for raw mode.
    await this.send(new Uint8Array([0x0d, CTRL_C, CTRL_C]));
    await this.pause();
    this.buffer = '';
    await this.send(new Uint8Array([0x0d, CTRL_A]));
    await this.readUntil(RAW_PROMPT);
  }

  /** Runs code in the raw REPL; returns what it printed, or throws what MicroPython said. */
  async exec(code: string): Promise<string> {
    await this.send(code);
    await this.send(new Uint8Array([CTRL_D]));
    const ok = await this.readUntil('OK');
    if (ok.trim() !== '') throw new ReplError('board_error', ok.trim());
    const out = await this.readUntil('\x04');
    const err = await this.readUntil('\x04>');
    if (err.trim() !== '') throw new ReplError('board_error', lastLine(err));
    return out;
  }

  /** Writes one file in small pieces; calls `progress` with 0 to 1. */
  async writeFile(
    name: string,
    content: Uint8Array,
    progress: (done: number) => void = () => undefined
  ): Promise<void> {
    if (!/^[A-Za-z0-9_.-]{1,64}$/.test(name)) throw new Error(`bad file name ${name}`);
    await this.exec(`import binascii\nf=open('${name}','wb')\nw=f.write\na=binascii.a2b_base64`);
    for (let at = 0; at < content.length; at += FILE_CHUNK) {
      await this.exec(`w(a('${base64(content.subarray(at, at + FILE_CHUNK))}'))`);
      progress(Math.min(1, (at + FILE_CHUNK) / content.length));
    }
    await this.exec('f.close()');
    progress(1);
  }

  /** The board's own ID (a Pico's unique ID, an ESP32's MAC address) as upper-case hex, or null. */
  async boardId(): Promise<string | null> {
    try {
      const out = await this.exec(
        'import machine,binascii\nprint(binascii.hexlify(machine.unique_id()).decode())'
      );
      const id = out.trim().toUpperCase();
      return /^[0-9A-F]{8,64}$/.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  /** Leaves the raw REPL and restarts MicroPython, which runs main.py. */
  async restart(): Promise<void> {
    await this.send(new Uint8Array([CTRL_B]));
    await this.pause();
    await this.send(new Uint8Array([CTRL_D]));
  }
}

/** The last line of a MicroPython traceback ("OSError: [Errno 28] ENOSPC"), for the status. */
function lastLine(text: string): string {
  const lines = text.trim().split(/\r?\n/);
  return lines[lines.length - 1] ?? '';
}

export function base64(bytes: Uint8Array): string {
  let text = '';
  for (const b of bytes) text += String.fromCharCode(b);
  return btoa(text);
}

/** Copies the files (main.py last, so a half-copied program never starts) and restarts the board. */
export async function copyProgram(
  link: Link,
  files: Record<string, string>,
  progress: (done: number) => void = () => undefined,
  options: ReplOptions = {}
): Promise<{ boardId: string | null }> {
  const repl = new RawRepl(link, options);
  await repl.enter();
  const boardId = await repl.boardId();
  const names = Object.keys(files).sort(
    (a, b) => Number(a === 'main.py') - Number(b === 'main.py')
  );
  const sizes = names.map((n) => encoder.encode(files[n] ?? '').length);
  const total = sizes.reduce((s, n) => s + n, 0) || 1;
  let before = 0;
  for (const [i, name] of names.entries()) {
    const size = sizes[i] ?? 0;
    await repl.writeFile(name, encoder.encode(files[name] ?? ''), (d) =>
      progress((before + d * size) / total)
    );
    before += size;
  }
  await repl.restart();
  return { boardId };
}
