import { describe, expect, it } from 'vitest';
import { FILE_CHUNK, RawRepl, ReplError, WRITE_CHUNK, copyProgram, type Link } from './rawrepl';

const noPause = { pause: async () => undefined, timeout: 200 };

/**
 * A pretend MicroPython board: enough of the raw REPL to answer what rawrepl.ts sends. It keeps
 * the files written and records the largest single write, to check the small pieces.
 */
function board(options: { id?: string; full?: boolean; silent?: boolean } = {}) {
  const files: Record<string, string> = {};
  const out: Uint8Array[] = [];
  let waiting: ((b: Uint8Array | null) => void) | null = null;
  let raw = false;
  let code = '';
  let open: string | null = null;
  let largest = 0;
  let restarted = false;
  const say = (text: string) => {
    const bytes = new TextEncoder().encode(text);
    if (waiting) {
      const w = waiting;
      waiting = null;
      w(bytes);
    } else out.push(bytes);
  };
  const run = (src: string): [string, string] => {
    if (src.includes('unique_id')) return [`${options.id ?? 'e6614103e7452d2f'}\r\n`, ''];
    const opened = /open\('([^']+)','wb'\)/.exec(src);
    if (opened) {
      open = opened[1] ?? null;
      if (open) files[open] = '';
      return ['', ''];
    }
    const piece = /^w\(a\('([^']*)'\)\)$/.exec(src);
    if (piece && open) {
      if (options.full) return ['', 'Traceback (most recent call last):\r\nOSError: 28\r\n'];
      files[open] += atob(piece[1] ?? '');
      return ['', ''];
    }
    if (src === 'f.close()') {
      open = null;
      return ['', ''];
    }
    return ['', `NameError: ${src}\r\n`];
  };
  const link: Link = {
    async write(bytes) {
      largest = Math.max(largest, bytes.length);
      if (options.silent) return;
      for (const b of bytes) {
        if (!raw) {
          if (b === 0x01) {
            raw = true;
            code = '';
            say('raw REPL; CTRL-B to exit\r\n>');
          } else if (b === 0x04) restarted = true;
          continue;
        }
        if (b === 0x02) {
          raw = false;
          say('\r\nMicroPython\r\n>>> ');
        } else if (b === 0x04) {
          const [o, e] = run(code);
          code = '';
          say(`OK${o}\x04${e}\x04>`);
        } else code += String.fromCharCode(b);
      }
    },
    read() {
      const next = out.shift();
      if (next) return Promise.resolve(next);
      return new Promise((resolve) => (waiting = resolve));
    }
  };
  return { link, files, largest: () => largest, restarted: () => restarted };
}

describe('the raw REPL (EL-j2c)', () => {
  it('copies the program, main.py last, and restarts the board', async () => {
    const b = board();
    const main = 'from machine import Pin\nled = Pin(25, Pin.OUT)\n' + 'led.toggle()\n'.repeat(200);
    const seen: number[] = [];
    const { boardId } = await copyProgram(
      b.link,
      { 'main.py': main, 'robot.py': 'X = 1\n' },
      (d) => seen.push(d),
      noPause
    );
    expect(b.files['main.py']).toBe(main);
    expect(b.files['robot.py']).toBe('X = 1\n');
    expect(Object.keys(b.files)).toEqual(['robot.py', 'main.py']);
    expect(b.restarted()).toBe(true);
    expect(boardId).toBe('E6614103E7452D2F');
    expect(seen.at(-1)).toBe(1);
    expect(seen).toEqual([...seen].sort((x, y) => x - y));
    expect(main.length).toBeGreaterThan(FILE_CHUNK * 3);
    expect(b.largest()).toBeLessThanOrEqual(WRITE_CHUNK);
  });

  it('writes words outside ASCII unchanged', async () => {
    const b = board();
    await copyProgram(b.link, { 'main.py': 'print("Sawubona 👋")\n' }, undefined, noPause);
    expect(
      new TextDecoder().decode(Uint8Array.from(b.files['main.py'] ?? '', (c) => c.charCodeAt(0)))
    ).toBe('print("Sawubona 👋")\n');
  });

  it('passes on what MicroPython said when a write fails', async () => {
    const b = board({ full: true });
    const error = await copyProgram(b.link, { 'main.py': 'x = 1\n' }, undefined, noPause).catch(
      (e: unknown) => e
    );
    expect(error).toBeInstanceOf(ReplError);
    expect((error as ReplError).kind).toBe('board_error');
    expect((error as ReplError).detail).toBe('OSError: 28');
    expect(b.restarted()).toBe(false);
  });

  it('says so when the board never answers', async () => {
    const b = board({ silent: true });
    const error = await new RawRepl(b.link, noPause).enter().catch((e: unknown) => e);
    expect((error as ReplError).kind).toBe('no_answer');
  });

  it('gives no ID when the board prints something else', async () => {
    const b = board({ id: 'not an id' });
    const repl = new RawRepl(b.link, noPause);
    await repl.enter();
    expect(await repl.boardId()).toBeNull();
  });

  it('refuses a file name that could break out of the quotes', async () => {
    const repl = new RawRepl(board().link, noPause);
    await expect(repl.writeFile("x'.py", new Uint8Array())).rejects.toThrow();
  });
});
