// Allowances AL-c (migrations 0566 public, 0567 private; docs/specs/allowances.md AL-10, AL-16):
// a school or club that reached an allowance asks to upgrade (its admins) or asks a sponsor
// (anyone on its staff). One open request per organisation, kind and allowance; owners answer
// them in the back office, with a reason; everything is audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const SECOND = '00000000-0000-4000-8000-000000000012';
const MOM = '00000000-0000-4000-8000-000000000021';
let t: TestDb;
let org: string;

interface Asked {
  id: string;
  already: boolean;
}
const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const switchOn = (on = true) =>
  t.as(ROOT, `select public.set_allowances_on($1, 'The owner decided this today')`, [on]);
const ask = (who: string, kind: string, allowance = 'accounts.teachers_per_organisation') =>
  one(
    t.as<Asked>(who, `select * from public.request_allowance($1, $2, $3)`, [org, kind, allowance])
  );
const answer = (id: string, done: boolean, why: string | null, who = ROOT) =>
  t.as(who, `select public.answer_allowance_request($1, $2, $3)`, [id, done, why]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [SECOND]: 'second@example.org',
    [MOM]: 'mom@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, SECOND, MOM]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      ADMIN,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [org]);
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'teacher')`,
    [org, SECOND]
  );
});

describe('allowances: asking for more (AL-c)', () => {
  it('the second teacher reaches the allowance, then asks a sponsor; asking again finds it (AL-10)', async () => {
    await switchOn();
    await t.as(ADMIN, `select public.create_class($1, 'Grade 4A', '3-4', 'en')`, [org]);
    await expect(
      t.as(SECOND, `select public.create_class($1, 'Grade 4B', '3-4', 'en')`, [org])
    ).rejects.toThrow(/your school or club's allowance is 1 teacher: ask your admin/);
    const first = await ask(SECOND, 'sponsor');
    expect(first.already).toBe(false);
    const again = await ask(ADMIN, 'sponsor');
    expect(again).toMatchObject({ id: first.id, already: true });
    const list = await t.as<{ kind: string; allowance: string; status: string }>(
      SECOND,
      `select kind, allowance, status from public.organisation_allowance_requests($1)`,
      [org]
    );
    expect(list).toEqual([
      { kind: 'sponsor', allowance: 'accounts.teachers_per_organisation', status: 'open' }
    ]);
    const [audit] = await t.owner<{ n: string }>(
      `select count(*) as n from public.audit_log where action = 'allowances.request'`
    );
    expect(Number(audit?.n)).toBe(1);
  });

  it('only admins upgrade; anyone on the staff asks a sponsor; nobody else asks', async () => {
    await switchOn();
    await expect(ask(SECOND, 'upgrade')).rejects.toThrow(/only your school or club's admin/);
    expect((await ask(ADMIN, 'upgrade')).already).toBe(false);
    await expect(ask(MOM, 'sponsor')).rejects.toThrow(/only your school or club's staff/);
    await expect(
      t.as(MOM, `select * from public.organisation_allowance_requests($1)`, [org])
    ).rejects.toThrow(/staff see its requests/);
    await expect(ask(ADMIN, 'discount')).rejects.toThrow(/upgrade or ask a sponsor/);
    await expect(ask(ADMIN, 'sponsor', 'accounts.everything')).rejects.toThrow();
  });

  it('nothing to ask about while allowances are off', async () => {
    await expect(ask(ADMIN, 'sponsor')).rejects.toThrow(/no allowance to ask about/);
  });

  it('owners see and answer requests with a reason; asked again after an answer is a new one (AL-16)', async () => {
    await switchOn();
    const { id } = await ask(SECOND, 'sponsor', 'accounts.learners_per_class');
    await expect(
      t.as(ADMIN, `select * from public.allowance_requests_for_back_office()`)
    ).rejects.toThrow(/only an owner/);
    const rows = await t.as<{ organisation: string; province: string; status: string }>(
      ROOT,
      `select organisation, province, status from public.allowance_requests_for_back_office()`
    );
    expect(rows).toEqual([{ organisation: 'Sizwe Primary', province: 'Limpopo', status: 'open' }]);
    await expect(answer(id, true, 'short')).rejects.toThrow(/give a reason/);
    await expect(answer(id, true, 'Matched with the district sponsor', ADMIN)).rejects.toThrow(
      /only an owner/
    );
    await answer(id, true, 'Matched with the district sponsor');
    await expect(answer(id, false, 'Answered twice by mistake')).rejects.toThrow(
      /no such open request/
    );
    const [mine] = await t.as<{ status: string; answer: string }>(
      ADMIN,
      `select status, answer from public.organisation_allowance_requests($1)`,
      [org]
    );
    expect(mine).toEqual({ status: 'done', answer: 'Matched with the district sponsor' });
    const next = await ask(ADMIN, 'sponsor', 'accounts.learners_per_class');
    expect(next.already).toBe(false);
    expect(next.id).not.toBe(id);
    const [audit] = await t.owner<{ reason: string }>(
      `select override_reason as reason from public.audit_log where action = 'allowances.request_answer'`
    );
    expect(audit?.reason).toBe('Matched with the district sponsor');
  });

  it('requests go with their organisation', async () => {
    await switchOn();
    await ask(ADMIN, 'upgrade');
    await t.owner(`delete from public.organisations where id = $1`, [org]);
    const [left] = await t.owner<{ n: string }>(
      `select count(*) as n from public.allowance_requests`
    );
    expect(Number(left?.n)).toBe(0);
  });
});
