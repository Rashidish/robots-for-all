import { describe, expect, it } from 'vitest';
import { landingPath } from './landing';

const answer = (status: number, body: unknown) =>
  (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('landingPath', () => {
  it('sends a Junior learner to the Junior home', async () => {
    expect(await landingPath({ token: 't', fetch: answer(200, 'junior') })).toBe('/junior/');
  });
  it('sends everyone else to their own home page', async () => {
    expect(await landingPath({ token: 't', fetch: answer(200, 'me') })).toBe('/me/');
    expect(await landingPath({ token: 't', fetch: answer(200, null) })).toBe('/me/');
    expect(await landingPath({ token: 't', fetch: answer(500, 'junior') })).toBe('/me/');
  });
  it('falls back to their own home page offline', async () => {
    const offline = (async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    expect(await landingPath({ token: 't', fetch: offline })).toBe('/me/');
  });
});
