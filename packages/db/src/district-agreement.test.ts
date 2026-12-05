// Formal enrolment, part b (assessment spec §5.11 step 4, ASM-3b, migration 0080): the principal
// asks a district official; the emailed link lets them agree, decline or withdraw for every
// school that asked them; B and C follow the agreement; the plan carries the parent notice.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const ADMIN = '00000000-0000-4000-8000-000000000011';
const PRINCIPAL = '00000000-0000-4000-8000-000000000012';
const TEACHER = '00000000-0000-4000-8000-000000000013';
const PRINCIPAL2 = '00000000-0000-4000-8000-000000000014';
const VERIFIER = '00000000-0000-4000-8000-000000000031';
const OFFICIAL = 'Subject.Adviser@District.gov.za';
let t: TestDb;
let school: string;
let school2: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const enrolment = (org: string) =>
  one(
    t.owner<{ ai_moderation: boolean; scans: boolean; district_agreed_at: string | null }>(
      `select * from public.formal_enrolments where organisation_id = $1`,
      [org]
    )
  );
const due = (now = 'now()') =>
  t.service<{ id: string; kind: string; email: string; token: string; school: string }>(
    `select * from public.district_mail_due(${now})`
  );
const ask = (who: string, org: string, scans = false, told = false, email = OFFICIAL) =>
  one(
    t.as<{ id: string }>(who, `select public.request_district_agreement($1, $2, $3, $4) as id`, [
      org,
      email,
      scans,
      told
    ])
  );

async function school_(admin: string, name: string, emis: string, principal: string) {
  const { id } = await one(
    t.as<{ id: string }>(
      admin,
      `select public.register_organisation('school', $1, 'Limpopo', $2, null) as id`,
      [name, emis]
    )
  );
  await t.as(admin, `select public.add_staff($1, $2, 'principal')`, [id, principal]);
  await t.as(VERIFIER, `select public.verify_organisation($1, 'official_phone')`, [id]);
  await t.as(principal, `select public.accept_formal($1, '0.3', false)`, [id]);
  return id;
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [ADMIN]: 'admin@example.org',
    [PRINCIPAL]: 'principal@example.org',
    [TEACHER]: 'teacher@example.org',
    [PRINCIPAL2]: 'principal2@example.org',
    [VERIFIER]: 'verifier@example.org'
  });
  for (const u of [ADMIN, PRINCIPAL, TEACHER, PRINCIPAL2])
    await t.as(u, `select public.touch_adult()`);
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  school = await school_(ADMIN, 'Sizwe Primary', '500123456', PRINCIPAL);
  school2 = await school_(ADMIN, 'Mopani Primary', '500123457', PRINCIPAL2);
  await t.as(ADMIN, `select public.add_staff($1, $2, 'teacher')`, [school, TEACHER]);
});

describe('the district agreement (§5.11 step 4, ASM-3b)', () => {
  it('only the principal asks; scans need parents told; B needs an agreement', async () => {
    await expect(ask(TEACHER, school)).rejects.toThrow(/principal/);
    await expect(ask(PRINCIPAL, school, true, false)).rejects.toThrow(/parents/);
    await expect(ask(PRINCIPAL, school, false, false, 'not-an-email')).rejects.toThrow();
    await expect(
      t.as(PRINCIPAL, `select public.set_ai_options($1, true, false, false)`, [school])
    ).rejects.toThrow(/district/);
    await expect(
      t.owner(`update public.formal_enrolments set ai_moderation = true`)
    ).rejects.toThrow(/check/);
    await expect(t.as(TEACHER, `select * from public.district_requests`)).rejects.toThrow(
      /permission denied/
    );
    await expect(t.anon(`select * from public.district_mail_due()`)).rejects.toThrow(
      /permission denied/
    );
  });

  it('emails the link with reminders; one official answers for two schools', async () => {
    await ask(PRINCIPAL, school, true, true);
    await ask(PRINCIPAL2, school2);
    const first = await due();
    expect(first.map((d) => [d.kind, d.school, d.email]).sort()).toEqual([
      ['request', 'Mopani Primary', OFFICIAL.toLowerCase()],
      ['request', 'Sizwe Primary', OFFICIAL.toLowerCase()]
    ]);
    for (const d of first)
      await t.service(`select public.district_mail_sent($1, $2)`, [d.id, d.kind]);
    expect(await due()).toEqual([]);
    expect((await due(`now() + interval '8 days'`)).map((d) => d.kind)).toEqual([
      'reminder_7',
      'reminder_7'
    ]);
    expect((await due(`now() + interval '22 days'`)).map((d) => d.kind)).toEqual([
      'reminder_21',
      'reminder_21'
    ]);
    const token = first.find((d) => d.school === 'Sizwe Primary')?.token ?? '';
    const list = await t.anon<{ id: string; school: string; scans: boolean; decision: null }>(
      `select * from public.district_view($1)`,
      [token]
    );
    expect(list.map((r) => [r.school, r.scans])).toEqual([
      ['Mopani Primary', false],
      ['Sizwe Primary', true]
    ]);
    await expect(t.anon(`select * from public.district_view('nope')`)).rejects.toThrow(/expired/);
    const [mopani, sizwe] = list;
    await expect(
      t.anon(`select public.district_decide($1, $2, 'agree', '')`, [token, sizwe?.id])
    ).rejects.toThrow(/name/);
    await t.anon(`select public.district_decide($1, $2, 'agree', 'N. Mthembu')`, [
      token,
      sizwe?.id
    ]);
    await t.anon(`select public.district_decide($1, $2, 'decline', 'N. Mthembu')`, [
      token,
      mopani?.id
    ]);
    expect(await enrolment(school)).toMatchObject({ ai_moderation: true, scans: true });
    expect(await enrolment(school2)).toMatchObject({ ai_moderation: false, scans: false });
    expect(await due(`now() + interval '22 days'`)).toEqual([]);
    expect(
      await t.as(TEACHER, `select decision, decided_name, mailed from public.district_status($1)`, [
        school
      ])
    ).toEqual([{ decision: 'agreed', decided_name: 'N. Mthembu', mailed: true }]);
    // The agreed link still works for withdrawing; the declined school is gone from the list.
    const after = await t.anon<{ school: string }>(`select school from public.district_view($1)`, [
      token
    ]);
    expect(after).toEqual([{ school: 'Sizwe Primary' }]);
    await t.anon(`select public.district_decide($1, $2, 'withdraw', 'N. Mthembu')`, [
      token,
      sizwe?.id
    ]);
    expect(await enrolment(school)).toMatchObject({
      ai_moderation: false,
      scans: false,
      district_agreed_at: null
    });
    await expect(t.anon(`select * from public.district_view($1)`, [token])).rejects.toThrow(
      /expired/
    );
    const log = await t.as<{ change: string }>(
      PRINCIPAL,
      `select change from public.formal_log($1)`,
      [school]
    );
    expect(log.map((l) => l.change)).toEqual([
      'district_withdrawn',
      'district_agreed',
      'district_requested',
      'accepted'
    ]);
  });

  it('a link expires after 30 days; and the principal can turn B off', async () => {
    await ask(PRINCIPAL, school);
    const [d] = await due();
    await t.owner(`update public.district_requests set expires_at = now() - interval '1 second'`);
    await expect(
      t.anon(`select public.district_decide($1, $2, 'agree', 'N. Mthembu')`, [d?.token, d?.id])
    ).rejects.toThrow(/expired/);
    await t.owner(`update public.district_requests set expires_at = now() + interval '1 day'`);
    await t.anon(`select public.district_decide($1, $2, 'agree', 'N. Mthembu')`, [d?.token, d?.id]);
    await t.as(PRINCIPAL, `select public.set_ai_options($1, true, true, true)`, [school]);
    expect(await enrolment(school)).toMatchObject({ ai_moderation: true, scans: true });
    await t.as(PRINCIPAL, `select public.set_ai_options($1, false, false, false)`, [school]);
    expect(await enrolment(school)).toMatchObject({
      ai_moderation: false,
      district_agreed_at: null
    });
    await expect(t.anon(`select * from public.district_view($1)`, [d?.token])).rejects.toThrow(
      /expired/
    );
  });

  it('withdrawing from formal mode ends the agreement', async () => {
    await ask(PRINCIPAL, school);
    const [d] = await due();
    await t.anon(`select public.district_decide($1, $2, 'agree', 'N. Mthembu')`, [d?.token, d?.id]);
    await t.as(PRINCIPAL, `select public.withdraw_formal($1)`, [school]);
    expect(await enrolment(school)).toMatchObject({
      ai_moderation: false,
      district_agreed_at: null
    });
    await t.as(PRINCIPAL, `select public.accept_formal($1, '0.3', false)`, [school]);
    expect(await enrolment(school)).toMatchObject({ ai_moderation: false });
  });
});
