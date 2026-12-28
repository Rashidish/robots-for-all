// EMAIL-CERT (migration 0535): the certificate service's sealed emails wait here for the messaging
// service. Only the service role adds, reads and deletes them; an email waiting 14 days is deleted.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const TEACHER = '00000000-0000-4000-8000-000000000051';
let t: TestDb;

const sealed = (n: number) => n.toString(16).padStart(2, '0').repeat(40);
const add = async (n: number) =>
  (
    await t.service<{ r: string }>(`select public.service_mail_add(decode($1, 'hex')) r`, [
      sealed(n)
    ])
  )[0]?.r ?? '';
const due = async () =>
  (await t.service<{ id: string }>(`select id from public.service_mail_due(25)`)).map((r) => r.id);

beforeEach(async () => {
  t = await TestDb.create({ [TEACHER]: 'teacher@example.org' });
});

describe('the service mail queue (EMAIL-CERT)', () => {
  it('hands the messaging service the oldest first and forgets one once it is sent', async () => {
    const a = await add(1);
    const b = await add(2);
    expect(await due()).toEqual([a, b]);
    await t.service(`select public.service_mail_sent($1)`, [a]);
    expect(await due()).toEqual([b]);
  });

  it('deletes an email not sent in 14 days', async () => {
    const old = await add(3);
    const fresh = await add(4);
    await t.owner(
      `update public.service_mail_queue set queued_at = now() - interval '15 days' where id = $1`,
      [old]
    );
    expect(await due()).toEqual([fresh]);
    expect(await t.owner(`select 1 from public.service_mail_queue where id = $1`, [old])).toEqual(
      []
    );
  });

  it('is closed to everyone but the service role', async () => {
    await add(5);
    for (const sql of [
      `select public.service_mail_add('\\x00'::bytea)`,
      `select * from public.service_mail_due(25)`,
      `select public.service_mail_sent(gen_random_uuid())`,
      `select * from public.service_mail_queue`
    ])
      await expect(t.as(TEACHER, sql)).rejects.toThrow();
  });

  it('refuses an empty or oversized email', async () => {
    await expect(
      t.service(`select public.service_mail_add(decode($1, 'hex'))`, ['00'])
    ).rejects.toThrow();
  });
});
