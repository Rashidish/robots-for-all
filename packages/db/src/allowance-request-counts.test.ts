// Allowances AL-d2b (migration 0568; docs/specs/allowances.md AL-14): requests to upgrade and to be
// sponsored in the usage report. Counts only, no names; a school or club counts once per thing it
// asked; owners only.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const CLUB = '00000000-0000-4000-8000-000000000012';
let t: TestDb;
let school: string;
let club: string;

interface Count {
  allowance: string;
  by: string;
  group: string;
  upgrade: number;
  sponsor: number;
  open: number;
}
const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const counts = (who = ROOT) =>
  one(t.as<{ r: Count[] }>(who, `select public.allowance_request_counts() as r`)).then((x) => x.r);
const ask = (who: string, org: string, kind: string, allowance: string) =>
  one(
    t.as<{ id: string }>(who, `select id from public.request_allowance($1, $2, $3)`, [
      org,
      kind,
      allowance
    ])
  );
const register = async (
  who: string,
  kind: string,
  name: string,
  province: string,
  emis: string | null
) => {
  const { id } = await one(
    t.as<{ id: string }>(who, `select public.register_organisation($1, $2, $3, $4, null) as id`, [
      kind,
      name,
      province,
      emis
    ])
  );
  await t.as(ROOT, `select public.verify_organisation($1, 'official_phone')`, [id]);
  return id;
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [CLUB]: 'club@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [ADMIN, CLUB]) await t.as(u, `select public.touch_adult()`);
  school = await register(ADMIN, 'school', 'Sizwe Primary', 'Limpopo', '500123456');
  await t.owner(`update public.organisations set quintile = 2 where id = $1`, [school]);
  club = await register(CLUB, 'club', 'Saturday Robot Club', 'Gauteng', null);
  await t.as(ROOT, `select public.set_allowances_on(true, 'The owner decided this today')`);
});

describe('allowances: requests in the usage report (AL-d2b)', () => {
  it('counts schools and clubs that asked, by kind, school type and province, once each', async () => {
    const teachers = 'accounts.teachers_per_organisation';
    const first = await ask(ADMIN, school, 'upgrade', teachers);
    await ask(ADMIN, school, 'sponsor', teachers);
    await ask(CLUB, club, 'sponsor', teachers);
    await ask(ADMIN, school, 'sponsor', 'allowance.grades');
    // Answered, then asked again: still one school that asked to upgrade, and it waits again.
    await t.as(
      ROOT,
      `select public.answer_allowance_request($1, false, 'Prices are not set yet')`,
      [first.id]
    );
    await ask(ADMIN, school, 'upgrade', teachers);

    const r = await counts();
    const find = (allowance: string, by: string, group: string) =>
      r.find((c) => c.allowance === allowance && c.by === by && c.group === group);
    expect(find(teachers, 'kind', 'school')).toMatchObject({ upgrade: 1, sponsor: 1, open: 1 });
    expect(find(teachers, 'kind', 'club')).toMatchObject({ upgrade: 0, sponsor: 1, open: 1 });
    expect(find(teachers, 'school_type', 'no_fee')).toMatchObject({ upgrade: 1, sponsor: 1 });
    expect(find(teachers, 'school_type', 'not_a_school')).toMatchObject({ sponsor: 1 });
    expect(find(teachers, 'province', 'Gauteng')).toMatchObject({ sponsor: 1 });
    expect(find('allowance.grades', 'province', 'Limpopo')).toMatchObject({
      upgrade: 0,
      sponsor: 1,
      open: 1
    });
    expect(JSON.stringify(r)).not.toMatch(/Sizwe|Saturday|example\.org/);
  });

  it('only owners see it', async () => {
    await expect(counts(ADMIN)).rejects.toThrow(/only an owner/);
    expect(await counts()).toEqual([]);
  });
});
