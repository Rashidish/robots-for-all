import { describe, expect, it, vi } from 'vitest';
import { boardId, boardLabel, recordBoard } from './boards';

const who = async () => ({ owner: 'adult', token: 'tok' });
const reply = (body: unknown, ok = true) => ({ ok, json: async () => body }) as unknown as Response;

describe('board register (EL-k1)', () => {
  it('reads the micro:bit ID as upper-case hex, or null', () => {
    expect(boardId({ getDeviceId: () => 0x9904abcd })).toBe('9904ABCD');
    expect(boardId({ getDeviceId: () => 255 })).toBe('000000FF');
    expect(boardId({ getDeviceId: () => 0 })).toBeNull();
    expect(
      boardId({
        getDeviceId: () => {
          throw new Error('not connected');
        }
      })
    ).toBeNull();
  });

  it('sends the ID only when the register is open', async () => {
    const fetch = vi.fn(async () => reply(false));
    expect(await recordBoard({ getDeviceId: () => 42 }, { who, fetch })).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((fetch.mock.calls as unknown as [string][])[0]?.[0]).toBe(
      '/db/rest/v1/rpc/board_register_open'
    );
  });

  it('records the board with the person’s session when open', async () => {
    const fetch = vi.fn(async () => reply(true));
    expect(await recordBoard({ getDeviceId: () => 42 }, { who, fetch })).toBe(true);
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls[1]?.[0]).toBe('/db/rest/v1/rpc/board_seen');
    expect(JSON.parse(String(calls[1]?.[1].body))).toEqual({
      p_model: 'microbit',
      p_id: '0000002A'
    });
    expect((calls[1]?.[1].headers as Record<string, string>).authorization).toBe('Bearer tok');
  });

  it('records a Pico or ESP32 by the hex ID the board printed (EL-j2c)', async () => {
    const fetch = vi.fn(async () => reply(true));
    expect(await recordBoard('E6614103E7452D2F', { who, fetch, model: 'pico' })).toBe(true);
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(JSON.parse(String(calls[1]?.[1].body))).toEqual({
      p_model: 'pico',
      p_id: 'E6614103E7452D2F'
    });
    const none = vi.fn(async () => reply(true));
    expect(await recordBoard('not hex', { who, fetch: none, model: 'esp32' })).toBe(false);
    expect(none).not.toHaveBeenCalled();
  });

  it('asks for the label of the connected board, and keeps only a board code (EL-41)', async () => {
    const fetch = vi.fn(async () => reply('B-3FA92C'));
    expect(await boardLabel({ getDeviceId: () => 42 }, { who, fetch })).toBe('B-3FA92C');
    const calls = fetch.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]?.[0]).toBe('/db/rest/v1/rpc/board_label');
    expect(JSON.parse(String(calls[0]?.[1].body))).toEqual({
      p_model: 'microbit',
      p_id: '0000002A'
    });
    expect(await boardLabel('E661', { who, fetch: vi.fn(async () => reply(null)) })).toBeNull();
    expect(await boardLabel('E661', { who, fetch: vi.fn(async () => reply('<b>')) })).toBeNull();
    expect(await boardLabel('E661', { who, fetch: vi.fn(async () => reply('3FA91C')) })).toBeNull();
    expect(await boardLabel('E661', { who: async () => null, fetch })).toBeNull();
  });

  it('sends nothing signed out or offline', async () => {
    const fetch = vi.fn(async () => reply(true));
    expect(await recordBoard({ getDeviceId: () => 42 }, { who: async () => null, fetch })).toBe(
      false
    );
    expect(fetch).not.toHaveBeenCalled();
    const offline = vi.fn(async () => {
      throw new TypeError('offline');
    });
    expect(await recordBoard({ getDeviceId: () => 42 }, { who, fetch: offline })).toBe(false);
  });
});
