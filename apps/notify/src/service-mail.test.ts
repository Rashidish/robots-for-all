// EMAIL-CERT: the certificate service's sealed emails, opened and sent by this service through the
// same mailbox, or left queued while email isn't set up.
import { describe, expect, it } from 'vitest';
import { mailerFrom } from '../../cert/src/mail';
import type { Email } from './email';
import { type Env, sendServiceMail } from './handler';

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i + 1)));
const OTHER = btoa(String.fromCharCode(...new Uint8Array(32).fill(9)));
const env: Env = {
  SUPABASE_URL: 'https://db.test',
  SUPABASE_SERVICE_KEY: 'service',
  MAIL_QUEUE_KEY: KEY
};
const LINK = 'https://robotsforall.org.za/enrol/confirm/#' + 'ab'.repeat(32);

/** A fake database: the queue as the two services see it through PostgREST. */
function fakeDb() {
  const queue: { id: string; sealed: string }[] = [];
  const bodies: string[] = [];
  const fetchFn = (async (url: string, init: RequestInit) => {
    const fn = url.split('/rpc/')[1];
    const args = JSON.parse(String(init.body)) as Record<string, string>;
    bodies.push(String(init.body));
    if (fn === 'service_mail_add') {
      const id = `m${queue.length + 1}`;
      queue.push({ id, sealed: String(args['p_sealed']) });
      return new Response(JSON.stringify(id));
    }
    if (fn === 'service_mail_due') return new Response(JSON.stringify(queue));
    if (fn === 'service_mail_sent') {
      const i = queue.findIndex((q) => q.id === args['p_id']);
      if (i >= 0) queue.splice(i, 1);
      return new Response('');
    }
    return new Response('{}', { status: 404 });
  }) as unknown as typeof fetch;
  return { queue, bodies, fetchFn };
}

const queueOne = async (db: ReturnType<typeof fakeDb>, key = KEY) => {
  const mailer = mailerFrom(
    { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 'service', MAIL_QUEUE_KEY: key },
    db.fetchFn
  );
  if (!mailer) throw new Error('no mailer');
  return mailer.send('parent@example.org', 'Confirm Sizwe Primary\r\nBcc: x@evil.test', LINK);
};

describe('the certificate service’s emails (EMAIL-CERT)', () => {
  it('queues each email sealed: the database never sees the address or the link', async () => {
    const db = fakeDb();
    expect(await queueOne(db)).toBe(true);
    expect(db.queue).toHaveLength(1);
    const sent = db.bodies.join('\n');
    expect(sent).not.toContain('parent@example.org');
    expect(sent).not.toContain('ab'.repeat(32));
    expect(db.queue[0]?.sealed).toMatch(/^\\x[0-9a-f]+$/);
  });

  it('has no mailer without the key, the database or a 32-byte key', async () => {
    expect(mailerFrom({})).toBeNull();
    expect(mailerFrom({ SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_KEY: 's' })).toBeNull();
    const db = fakeDb();
    expect(await queueOne(db, btoa('short'))).toBe(false);
    expect(db.queue).toHaveLength(0);
  });

  it('is sent through the mailbox and then deleted', async () => {
    const db = fakeDb();
    await queueOne(db);
    const out: Email[] = [];
    const n = await sendServiceMail(env, {
      fetch: db.fetchFn,
      email: async (m) => (out.push(m), { ok: true, providerId: null })
    });
    expect(n).toBe(1);
    expect(out).toEqual([
      { to: 'parent@example.org', subject: 'Confirm Sizwe Primary Bcc: x@evil.test', text: LINK }
    ]);
    expect(db.queue).toHaveLength(0);
  });

  it('stays queued while the mailbox isn’t set up or the host refuses for now', async () => {
    const db = fakeDb();
    await queueOne(db);
    const n = await sendServiceMail(env, {
      fetch: db.fetchFn,
      email: async () => ({ ok: false, final: false, error: 'not set up' })
    });
    expect(n).toBe(0);
    expect(db.queue).toHaveLength(1);
    // Without the key this service reads nothing.
    expect(
      await sendServiceMail(
        { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_SERVICE_KEY: env.SUPABASE_SERVICE_KEY },
        { fetch: db.fetchFn }
      )
    ).toBe(0);
    expect(db.queue).toHaveLength(1);
  });

  it('deletes unsent an email sealed with another key', async () => {
    const db = fakeDb();
    await queueOne(db, OTHER);
    const out: Email[] = [];
    const n = await sendServiceMail(env, {
      fetch: db.fetchFn,
      email: async (m) => (out.push(m), { ok: true, providerId: null })
    });
    expect(n).toBe(0);
    expect(out).toEqual([]);
    expect(db.queue).toHaveLength(0);
  });
});
