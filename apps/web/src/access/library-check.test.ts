import { beforeEach, describe, expect, it } from 'vitest';
import { forgetLocked, libraryCheck, type CheckEnv } from './library-check';
import { regValue } from './registered-cookie';

const KEY = 'k'.repeat(40);
const NOW = 1_800_000_000;
const ORIGIN = 'https://robotsforall.org.za';

function env(pages: string[], key: string | undefined = KEY): CheckEnv & { asked: string[] } {
  const asked: string[] = [];
  return {
    REGISTERED_COOKIE_KEY: key,
    asked,
    ASSETS: {
      fetch: async (req) => {
        const path = new URL(typeof req === 'string' ? req : req.url).pathname;
        asked.push(path);
        if (path === '/access/locked.json')
          return new Response(JSON.stringify({ pages, languages: ['zu'] }));
        return new Response(`<h1>keep going ${path}</h1>`, {
          headers: { 'content-type': 'text/html; charset=utf-8' }
        });
      }
    }
  };
}

const get = (path: string, cookie?: string) =>
  new Request(ORIGIN + path, { headers: cookie ? { cookie } : {} });

describe('the server’s check on library pages (ADR-0032, AP-a3b2)', () => {
  beforeEach(forgetLocked);

  it('lets the first tries and every other page through', async () => {
    const e = env(['/lessons/f/']);
    expect(await libraryCheck(get('/lessons/a/'), e, NOW)).toBe('next');
    expect(await libraryCheck(get('/lessons/'), e, NOW)).toBe('next');
  });

  it('answers Register free to keep going past the tries, in the page’s language', async () => {
    const e = env(['/lessons/f/', '/zu/lessons/f/']);
    const out = await libraryCheck(get('/lessons/f/'), e, NOW);
    expect(out).toBeInstanceOf(Response);
    const res = out as Response;
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.text()).toBe('<h1>keep going /keep-going/</h1>');
    const zu = (await libraryCheck(get('/zu/lessons/f'), e, NOW)) as Response;
    expect(await zu.text()).toBe('<h1>keep going /zu/keep-going/</h1>');
  });

  it('refuses the lesson’s data file too', async () => {
    const res = (await libraryCheck(get('/lessons/f.json'), env(['/lessons/f/']), NOW)) as Response;
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'register' });
  });

  it('lets a registered phone through, and not with a forged or ended cookie', async () => {
    const e = env(['/lessons/f/']);
    const { value } = await regValue(KEY, NOW - 60);
    expect(await libraryCheck(get('/lessons/f/', `rfa_reg=${value}`), e, NOW)).toBe('next');
    const forged = await regValue('x'.repeat(40), NOW);
    expect(await libraryCheck(get('/lessons/f/', `rfa_reg=${forged.value}`), e, NOW)).not.toBe(
      'next'
    );
    expect(
      await libraryCheck(get('/lessons/f/', `rfa_reg=${value}`), e, NOW + 15 * 86400)
    ).not.toBe('next');
  });

  it('refuses nothing until the key is set, and reads the list once', async () => {
    expect(await libraryCheck(get('/lessons/f/'), env(['/lessons/f/'], ''), NOW)).toBe('next');
    const e = env(['/lessons/f/']);
    await libraryCheck(get('/lessons/a/'), e, NOW);
    await libraryCheck(get('/lessons/b/'), e, NOW);
    expect(e.asked.filter((p) => p === '/access/locked.json')).toHaveLength(1);
  });
});
