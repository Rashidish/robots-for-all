import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { adminToken, grantFor, joinToken } from './token';

const decode = (part: string) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

describe('media server join tokens (ADR-0022, FR-4)', () => {
  it('signs an HS256 token with the role grant', async () => {
    const token = await joinToken({
      apiKey: 'key',
      apiSecret: 'a-secret-of-at-least-32-characters!!',
      identity: 'r_7f3a',
      name: 'Bongi',
      role: 'learner',
      room: 'session-1',
      now: 1_700_000_000_000
    });
    const [h, p, s] = token.split('.');
    expect(decode(h ?? '')).toEqual({ alg: 'HS256', typ: 'JWT' });
    const payload = decode(p ?? '');
    expect(payload).toMatchObject({ iss: 'key', sub: 'r_7f3a', nbf: 1_700_000_000 });
    expect(payload.exp - payload.nbf).toBe(600);
    expect(payload.video).toEqual(grantFor('learner', 'session-1'));
    const expected = createHmac('sha256', 'a-secret-of-at-least-32-characters!!')
      .update(`${h}.${p}`)
      .digest('base64url');
    expect(s).toBe(expected);
  });

  it('never lets learners or observers publish, and phones send video only', () => {
    expect(grantFor('learner', 'r').canPublish).toBe(false);
    expect(grantFor('learner', 'r').canPublishData).toBe(false);
    expect(grantFor('observer', 'r')).toMatchObject({ canPublish: false, hidden: true });
    expect(grantFor('phone', 'r')).toMatchObject({
      canPublishSources: ['camera'],
      canSubscribe: false
    });
    expect(grantFor('coach', 'r').canPublishData).toBe(true);
    expect(grantFor('coach', 'r').canUpdateOwnMetadata).toBe(true);
    expect(grantFor('learner', 'r').canUpdateOwnMetadata).toBeUndefined();
  });

  it('gives a learner the mic only when allowed, never a camera, and no other role the switch', async () => {
    expect(grantFor('learner', 'r', true)).toMatchObject({
      canPublish: true,
      canPublishData: false,
      canPublishSources: ['microphone']
    });
    expect(grantFor('observer', 'r', true).canPublish).toBe(false);
    const observer = await joinToken({
      apiKey: 'k',
      apiSecret: 's',
      identity: 'x',
      name: '',
      role: 'observer',
      room: 'r',
      mic: true
    });
    expect(decode(observer.split('.')[1] ?? '').video.canPublish).toBe(false);
  });

  it('signs a one-minute room-admin token that never joins', async () => {
    const token = await adminToken({ apiKey: 'key', apiSecret: 's', room: 'r', now: 1_000 });
    const payload = decode(token.split('.')[1] ?? '');
    expect(payload).toEqual({
      iss: 'key',
      sub: 'session-service',
      nbf: 1,
      exp: 61,
      video: { room: 'r', roomAdmin: true }
    });
  });
});
