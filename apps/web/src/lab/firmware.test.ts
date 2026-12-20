import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { ControllerProfile } from './controllers';
import {
  ESP32_FIRMWARE_ADDRESS,
  esptoolCommands,
  fetchFirmware,
  firmwareName,
  SetupError,
  setUpFromPhone,
  setupWays,
  type EspTool,
  type SetupStep
} from './firmware';
import type { PortLike } from './port';

const profile = (id: string): ControllerProfile =>
  JSON.parse(
    readFileSync(new URL(`../../../../content/controllers/${id}.json`, import.meta.url), 'utf8')
  );

const bytes = new TextEncoder().encode('pretend micropython');
async function sha(data: Uint8Array) {
  const d = await crypto.subtle.digest('SHA-256', data as BufferSource);
  return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, '0')).join('');
}
const fetchOk = (async () => new Response(bytes)) as unknown as typeof fetch;

describe('setupWays', () => {
  it('offers the Pico its UF2 drive and the ESP32 a computer or this phone', () => {
    expect(setupWays(profile('pico'), true)).toEqual(['uf2-drive']);
    expect(setupWays(profile('esp32'), true)).toEqual(['computer', 'phone']);
  });
  it('leaves "from this phone" out where no port can be reached, and the micro:bit needs none', () => {
    expect(setupWays(profile('esp32'), false)).toEqual(['computer']);
    expect(setupWays(profile('microbit-v2'), true)).toEqual([]);
  });
});

describe('the computer way', () => {
  it('names the file and the ESP32 address in the esptool commands', () => {
    const fw = { file: '/firmware/esp32-micropython-1.24.1.bin', version: '1.24.1', sha256: 'x' };
    expect(firmwareName(fw)).toBe('esp32-micropython-1.24.1.bin');
    expect(ESP32_FIRMWARE_ADDRESS).toBe(0x1000);
    expect(esptoolCommands(fw)).toEqual({
      erase: 'esptool.py --chip esp32 erase_flash',
      write: 'esptool.py --chip esp32 write_flash -z 0x1000 esp32-micropython-1.24.1.bin'
    });
  });
});

describe('fetchFirmware', () => {
  it('returns the file when its SHA-256 matches the profile', async () => {
    const fw = { file: '/firmware/f.bin', version: '1.0.0', sha256: await sha(bytes) };
    expect(await fetchFirmware(fw, fetchOk)).toEqual(bytes);
  });
  it('refuses a file that does not match, and a failed download', async () => {
    const fw = { file: '/firmware/f.bin', version: '1.0.0', sha256: '0'.repeat(64) };
    await expect(fetchFirmware(fw, fetchOk)).rejects.toMatchObject({ kind: 'mismatch' });
    const down = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;
    await expect(fetchFirmware(fw, down)).rejects.toMatchObject({ kind: 'download' });
  });
});

function pretend(fail = false) {
  const seen: {
    written?: { data: Uint8Array; address: number }[];
    erase?: boolean;
    reset?: string;
  } = {};
  let closed = false;
  const tool: EspTool = {
    Transport: function Transport() {} as never,
    ESPLoader: class {
      main = async () => 'ESP32';
      writeFlash = async (o: Parameters<InstanceType<EspTool['ESPLoader']>['writeFlash']>[0]) => {
        if (fail) throw new Error('no sync');
        seen.written = o.fileArray;
        seen.erase = o.eraseAll;
        o.reportProgress?.(0, 50, 100);
        o.reportProgress?.(0, 100, 100);
      };
      after = async (mode?: string) => {
        seen.reset = mode ?? '';
      };
    } as never
  };
  const port = { close: async () => void (closed = true) } as unknown as PortLike;
  return { tool, port, seen, closed: () => closed };
}

describe('setUpFromPhone', () => {
  it('checks the file, clears the board, writes MicroPython at 0x1000 and restarts it', async () => {
    const fw = { file: '/firmware/f.bin', version: '1.0.0', sha256: await sha(bytes) };
    const p = pretend();
    const steps: [SetupStep, number | undefined][] = [];
    await setUpFromPhone(fw, (s, n) => steps.push([s, n]), {
      load: async () => p.tool,
      choosePort: async () => p.port,
      fetchFn: fetchOk
    });
    expect(p.seen.written).toEqual([{ data: bytes, address: 0x1000 }]);
    expect(p.seen.erase).toBe(true);
    expect(p.seen.reset).toBe('hard_reset');
    expect(p.closed()).toBe(true);
    expect(steps.map((s) => s[0])).toEqual([
      'loading',
      'connecting',
      'writing',
      'writing',
      'writing',
      'done'
    ]);
    expect(steps.filter((s) => s[0] === 'writing').map((s) => s[1])).toEqual([0, 50, 100]);
  });
  it('never loads esptool-js or opens a port for a file that does not match', async () => {
    const fw = { file: '/firmware/f.bin', version: '1.0.0', sha256: '0'.repeat(64) };
    let loaded = false;
    await expect(
      setUpFromPhone(fw, () => undefined, {
        load: async () => {
          loaded = true;
          return pretend().tool;
        },
        choosePort: async () => pretend().port,
        fetchFn: fetchOk
      })
    ).rejects.toBeInstanceOf(SetupError);
    expect(loaded).toBe(false);
  });
  it('reports a board that does not answer and still closes the port', async () => {
    const fw = { file: '/firmware/f.bin', version: '1.0.0', sha256: await sha(bytes) };
    const p = pretend(true);
    await expect(
      setUpFromPhone(fw, () => undefined, {
        load: async () => p.tool,
        choosePort: async () => p.port,
        fetchFn: fetchOk
      })
    ).rejects.toMatchObject({ kind: 'board' });
    expect(p.closed()).toBe(true);
  });
});

describe('the firmware files on our domain (EL-j2d2)', () => {
  for (const id of ['microbit-v2', 'pico', 'esp32']) {
    it(`${id}: the profile's file is served and matches its SHA-256`, async () => {
      const fw = profile(id).flash.firmware;
      expect(fw).not.toBeNull();
      if (!fw) return;
      const file = readFileSync(new URL(`../../public${fw.file}`, import.meta.url));
      expect(await sha(new Uint8Array(file))).toBe(fw.sha256);
      expect(fw.file).toContain(fw.version);
    });
  }
  it('the Pico file is a UF2 and the ESP32 file starts with its image header', () => {
    const read = (id: string) => {
      const fw = profile(id).flash.firmware;
      return fw
        ? readFileSync(new URL(`../../public${fw.file}`, import.meta.url))
        : Buffer.alloc(0);
    };
    expect(read('pico').subarray(0, 4).toString('latin1')).toBe('UF2\n');
    expect(read('esp32')[0]).toBe(0xe9);
  });
});
