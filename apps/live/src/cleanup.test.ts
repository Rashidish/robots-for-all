// LS-REC2b (live sessions FR-29): the hourly clean-up deletes recordings past their time and
// removes their files from the recordings bucket; a refused delete goes back on the queue.
import { describe, expect, it } from 'vitest';
import { type Bucket, cleanUp, type Env, measureFiles } from './handler';

const REC = '99999999-2222-4333-8444-555555555555';
const KEYS = [`live-recordings/${REC}/TR_cam.webm`, `live-recordings/${REC}/audio-and-screen.mp4`];
const base: Env = {
  SUPABASE_URL: 'https://db.example',
  SUPABASE_ANON_KEY: 'anon',
  LIVEKIT_URL: 'wss://media.example',
  LIVEKIT_API_KEY: 'key',
  LIVEKIT_API_SECRET: 'a-secret-of-at-least-32-characters!!'
};
const env: Env = { ...base, SUPABASE_SERVICE_KEY: 'service' };

function fake(queue: unknown[]) {
  const calls: { name: string; auth: string; body: Record<string, unknown> }[] = [];
  const fetch: typeof globalThis.fetch = (async (url: string, init: RequestInit) => {
    const name = String(url).split('/rpc/')[1] ?? '';
    calls.push({
      name,
      auth: new Headers(init.headers).get('authorization') ?? '',
      body: JSON.parse(String(init.body)) as Record<string, unknown>
    });
    const body = name === 'live_recording_storage_take' ? queue.splice(0) : null;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

function bucket(fail = false) {
  const deleted: string[][] = [];
  const b: Bucket = {
    delete: async (keys) => {
      if (fail) throw new Error('bucket down');
      deleted.push(Array.isArray(keys) ? keys : [keys]);
    },
    head: async () => null,
    get: async () => null
  };
  return { b, deleted };
}

describe('the recording clean-up (FR-29)', () => {
  it('purges, then removes the queued files from the bucket, with the service key', async () => {
    const { fetch, calls } = fake([...KEYS, 'other/not-ours.webm']);
    const { b, deleted } = bucket();
    expect(await cleanUp({ ...env, RECORDINGS: b }, { fetch })).toBe(2);
    expect(calls.map((c) => c.name)).toEqual([
      'live_recordings_purge',
      'live_recording_storage_take'
    ]);
    expect(calls.every((c) => c.auth === 'Bearer service')).toBe(true);
    // Only recording keys are deleted, never anything else in the bucket.
    expect(deleted).toEqual([KEYS]);
  });

  it('puts the keys back when the bucket refuses', async () => {
    const { fetch, calls } = fake([...KEYS]);
    const { b } = bucket(true);
    expect(await cleanUp({ ...env, RECORDINGS: b }, { fetch })).toBe(0);
    expect(calls.at(-1)).toMatchObject({
      name: 'live_recording_storage_requeue',
      body: { p_keys: KEYS }
    });
  });

  it('does nothing without the service key, and only purges without the bucket', async () => {
    const none = fake([...KEYS]);
    expect(await cleanUp(base, { fetch: none.fetch })).toBe(0);
    expect(none.calls).toEqual([]);
    const noBucket = fake([...KEYS]);
    expect(await cleanUp(env, { fetch: noBucket.fetch })).toBe(0);
    expect(noBucket.calls.map((c) => c.name)).toEqual(['live_recordings_purge']);
  });
});

describe('measuring recording files (LS-REC4b2a, FR-32)', () => {
  function sizing(unsized: unknown[]) {
    const calls: { name: string; auth: string; body: Record<string, unknown> }[] = [];
    const fetch: typeof globalThis.fetch = (async (url: string, init: RequestInit) => {
      const name = String(url).split('/rpc/')[1] ?? '';
      calls.push({
        name,
        auth: new Headers(init.headers).get('authorization') ?? '',
        body: JSON.parse(String(init.body)) as Record<string, unknown>
      });
      return new Response(JSON.stringify(name === 'live_recording_files_unsized' ? unsized : true));
    }) as typeof globalThis.fetch;
    return { fetch, calls };
  }
  const sized = (sizes: Record<string, number>, fail = false): Bucket => ({
    delete: async () => undefined,
    head: async (key) => {
      if (fail) throw new Error('bucket down');
      return key in sizes ? { size: sizes[key] ?? 0 } : null;
    },
    get: async () => null
  });

  it('asks the bucket for the size of finished files without one, with the service key', async () => {
    const { fetch, calls } = sizing([
      { egress_id: 'EG_1', key: KEYS[0] },
      { egress_id: 'EG_2', key: KEYS[1] },
      { egress_id: 'EG_3', key: 'other/not-ours.webm' }
    ]);
    const b = sized({ [KEYS[0] ?? '']: 5_000_000 });
    expect(await measureFiles({ ...env, RECORDINGS: b }, { fetch })).toBe(2);
    expect(calls.every((c) => c.auth === 'Bearer service')).toBe(true);
    expect(calls.filter((c) => c.name === 'live_recording_file_size').map((c) => c.body)).toEqual([
      { p_egress: 'EG_1', p_bytes: 5_000_000 },
      // A file the bucket doesn't have keeps nothing.
      { p_egress: 'EG_2', p_bytes: 0 }
    ]);
  });

  it('stops when the bucket fails, and does nothing without the service key or the bucket', async () => {
    const down = sizing([{ egress_id: 'EG_1', key: KEYS[0] }]);
    expect(await measureFiles({ ...env, RECORDINGS: sized({}, true) }, { fetch: down.fetch })).toBe(
      0
    );
    expect(down.calls.map((c) => c.name)).toEqual(['live_recording_files_unsized']);
    const none = sizing([{ egress_id: 'EG_1', key: KEYS[0] }]);
    expect(await measureFiles({ ...base, RECORDINGS: sized({}) }, { fetch: none.fetch })).toBe(0);
    expect(await measureFiles(env, { fetch: none.fetch })).toBe(0);
    expect(none.calls).toEqual([]);
  });
});
