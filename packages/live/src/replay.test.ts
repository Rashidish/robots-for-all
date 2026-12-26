// Replay links (LS-REC4b1; live sessions spec §4b, FR-28, FR-32).
import { describe, expect, it } from 'vitest';
import { REPLAY_SECONDS, byteRange, readReplay, replayType, signReplay } from './replay';

const SECRET = 'a-test-secret-that-is-long-enough';
const KEY = 'live-recordings/0b5e8c1a-1111-4222-8333-444455556666/audio-and-screen.mp4';
const NOW = 1_800_000_000_000;

describe('replay links', () => {
  it('names one file and reads back while it lasts', async () => {
    const link = await signReplay({ key: KEY, secret: SECRET, now: NOW });
    expect(await readReplay({ link, secret: SECRET, now: NOW })).toBe(KEY);
    const later = NOW + (REPLAY_SECONDS - 1) * 1000;
    expect(await readReplay({ link, secret: SECRET, now: later })).toBe(KEY);
    const expired = NOW + (REPLAY_SECONDS + 1) * 1000;
    expect(await readReplay({ link, secret: SECRET, now: expired })).toBeNull();
  });

  it('refuses a changed link, another secret and keys that are not recording files', async () => {
    const link = await signReplay({ key: KEY, secret: SECRET, now: NOW });
    expect(await readReplay({ link, secret: 'another-secret', now: NOW })).toBeNull();
    const [body, sig] = link.split('.') as [string, string];
    const other = btoa(JSON.stringify({ k: KEY.replace('audio', 'video'), e: 9e9 }))
      .replace(/=+$/, '')
      .replace(/\+/g, '-')
      .replace(/\//g, '_');
    expect(await readReplay({ link: `${other}.${sig}`, secret: SECRET, now: NOW })).toBeNull();
    expect(await readReplay({ link: `${body}`, secret: SECRET, now: NOW })).toBeNull();
    expect(await readReplay({ link: 'x.y', secret: SECRET, now: NOW })).toBeNull();
    await expect(signReplay({ key: 'other/secret.txt', secret: SECRET })).rejects.toThrow();
    await expect(signReplay({ key: 'live-recordings/../x.mp4', secret: SECRET })).rejects.toThrow();
  });

  it('serves each kind of file as what it is', () => {
    expect(replayType(KEY)).toBe('video/mp4');
    expect(replayType(KEY.replace('audio-and-screen.mp4', 'TR_a.ogg'))).toBe('audio/ogg');
    expect(replayType(KEY.replace('audio-and-screen.mp4', 'TR_a.webm'))).toBe('video/webm');
  });

  it('reads one byte range, refuses odd ones', () => {
    expect(byteRange(null, 100)).toBeNull();
    expect(byteRange('bytes=0-', 100)).toEqual({ offset: 0, length: 100 });
    expect(byteRange('bytes=10-19', 100)).toEqual({ offset: 10, length: 10 });
    expect(byteRange('bytes=90-200', 100)).toEqual({ offset: 90, length: 10 });
    expect(byteRange('bytes=-30', 100)).toEqual({ offset: 70, length: 30 });
    expect(byteRange('bytes=100-', 100)).toBe('bad');
    expect(byteRange('bytes=0-1,5-6', 100)).toBe('bad');
    expect(byteRange('bytes=-', 100)).toBe('bad');
    expect(byteRange('items=0-1', 100)).toBe('bad');
  });
});
