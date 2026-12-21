// The Build TB-f1 (migration 0335): a learner's first name in the learners' edition only when
// every parent said yes, once for all issues, behind the child_names_in_newsletter switch; a no
// works at any time and takes the name out at once.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const PARENT2 = '00000000-0000-4000-8000-000000000022';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const OWNER = '00000000-0000-4000-8000-000000000042';
const COMMS = '00000000-0000-4000-8000-000000000043';
const NAME = Buffer.from([1, 2, 3]);
let t: TestDb;
let thandi: string;
let lulu: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const id = async (who: string, sql: string, params: unknown[] = []) =>
  (await one(t.as<{ id: string }>(who, sql, params))).id;
const answer = (who: string, learner: string, yes: boolean) =>
  t.as(who, `select public.answer_newsletter_names($1, $2)`, [learner, yes]);
const mine = (who: string) =>
  t.as<{ learner_id: string; yes: boolean | null; named: boolean }>(
    who,
    `select * from public.my_children_newsletter_names() order by learner_id`
  );
const allowed = async (who: string, ids: string[]) =>
  (
    await one(
      t.as<{ v: string[] }>(who, `select public.newsletter_names_allowed($1::uuid[]) as v`, [ids])
    )
  ).v;
const candidates = (who: string) =>
  t.as<{ learner_id: string; nickname: string }>(
    who,
    `select learner_id, nickname from public.newsletter_name_candidates()`
  );
const switchTo = async (on: boolean) => {
  if (on)
    await t.as(OWNER, `select public.record_legal_signoff('child_names_in_newsletter', $1)`, [
      'A lawyer confirmed the newsletter names wording and notice.'
    ]);
  await t.as(OWNER, `select public.set_legal_switch('child_names_in_newsletter', $1)`, [on]);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [PARENT2]: 'parent2@example.org',
    [STRANGER]: 'stranger@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [TEACHER, PARENT, PARENT2, STRANGER, OWNER, COMMS])
    await t.as(u, `select public.touch_adult()`);
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  const school = await id(
    TEACHER,
    `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
  );
  const cls = await id(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
    school
  ]);
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  const enrol = (nick: string) =>
    id(PARENT, `select public.enrol_child($1, $2, 5, 'robot', 'en', '1.0', 'female') as id`, [
      enrol_token,
      nick
    ]);
  thandi = await enrol('Thandi');
  lulu = await enrol('Lulu');
  for (const l of [thandi, lulu])
    await t.service(`select public.set_certificate_name($1, $2, $3, 1, '1.0')`, [l, PARENT, NAME]);
});

describe('The Build names (TB-f1)', () => {
  it('starts off: nobody can say yes and nobody is named', async () => {
    expect(await mine(PARENT)).toEqual([]);
    await expect(answer(PARENT, thandi, true)).rejects.toThrow(/not showing names/);
    await answer(PARENT, thandi, false);
    expect(await allowed(COMMS, [thandi])).toEqual([]);
  });

  it('names a child once every parent said yes, and a no takes it out at once', async () => {
    await switchTo(true);
    await expect(answer(STRANGER, thandi, true)).rejects.toThrow(/parent or guardian/);
    await answer(PARENT, thandi, true);
    expect(await allowed(COMMS, [thandi, lulu])).toEqual([thandi]);
    expect((await candidates(COMMS)).map((c) => c.nickname)).toEqual(['Thandi']);
    expect((await mine(PARENT)).find((r) => r.learner_id === thandi)).toMatchObject({
      yes: true,
      named: true
    });

    // A second parent who hasn't said yes holds the name back.
    await t.owner(`insert into public.learner_guardians (learner_id, user_id) values ($1, $2)`, [
      thandi,
      PARENT2
    ]);
    expect(await allowed(COMMS, [thandi])).toEqual([]);
    expect(await candidates(COMMS)).toEqual([]);
    await answer(PARENT2, thandi, true);
    expect(await allowed(COMMS, [thandi])).toEqual([thandi]);

    await answer(PARENT2, thandi, false);
    expect(await allowed(COMMS, [thandi])).toEqual([]);
    const log = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'newsletter.names_%' order by id`
    );
    expect(log.map((r) => r.action)).toEqual([
      'newsletter.names_yes',
      'newsletter.names_yes',
      'newsletter.names_no'
    ]);
  });

  it('stops every name when the switch goes off, and only the editors may ask', async () => {
    await switchTo(true);
    await answer(PARENT, thandi, true);
    await expect(allowed(PARENT, [thandi])).rejects.toThrow(/owner or communications/);
    await expect(candidates(STRANGER)).rejects.toThrow(/owner or communications/);
    await switchTo(false);
    expect(await allowed(COMMS, [thandi])).toEqual([]);
    expect(await mine(PARENT)).toEqual([]);
    await expect(t.as(PARENT, `select * from public.newsletter_name_answers`)).rejects.toThrow();
  });

  it('hands the certificate service only the named learners of a published issue (TB-f2)', async () => {
    await switchTo(true);
    await answer(PARENT, thandi, true);
    const did = (ids: string[]) =>
      JSON.stringify({
        en: { cover: { line: 'Robots on patrol' }, did: { items: [{ learners: ids }] } }
      });
    const add = (month: string, status: string, ids: string[]) =>
      t.owner(
        `insert into public.newsletter_issues (month, special, status, adult, child, learners, published_at)
         values ($1, 0, $2, '{}'::jsonb, '{}'::jsonb, $3::jsonb, $4)`,
        [month, status, did(ids), status === 'published' ? '2026-11-01T08:00:00Z' : null]
      );
    await add('2027-01', 'published', [thandi, lulu]);
    await add('2027-02', 'draft', [thandi]);
    const shown = (month: string, lang = 'en') =>
      t.service<{ learner_id: string }>(
        `select learner_id from public.build_display_names($1, 0, $2)`,
        [month, lang]
      );
    // Lulu's parent never said yes; a draft names nobody; another language falls back to English.
    expect((await shown('2027-01')).map((r) => r.learner_id)).toEqual([thandi]);
    expect((await shown('2027-01', 'zu')).map((r) => r.learner_id)).toEqual([thandi]);
    expect(await shown('2027-02')).toEqual([]);
    const may = async (who: string, month: string) =>
      (
        await one(
          t.as<{ v: boolean }>(who, `select public.may_read_build_names($1, 0, 'en') as v`, [month])
        )
      ).v;
    expect(await may(PARENT, '2027-01')).toBe(true);
    expect(await may(PARENT, '2027-02')).toBe(false);
    await expect(
      t.as(PARENT, `select * from public.build_display_names('2027-01', 0, 'en')`)
    ).rejects.toThrow();
    // Approval: Lulu (no yes) blocks it; naming only Thandi doesn't.
    const blocks = async (month: string) =>
      (
        await one(
          t.owner<{ v: string[] }>(
            `select public.newsletter_learners_problems(id) as v from public.newsletter_issues
              where month = $1`,
            [month]
          )
        )
      ).v.includes("a learner's name without each parent's opt-in");
    expect(await blocks('2027-01')).toBe(true);
    await t.owner(
      `update public.newsletter_issues set learners = $1::jsonb where month = '2027-02'`,
      [did([thandi])]
    );
    expect(await blocks('2027-02')).toBe(false);
    // A parent's no takes the name out of the issue at once, and blocks approval again.
    await answer(PARENT, thandi, false);
    expect(await shown('2027-01')).toEqual([]);
    expect(await blocks('2027-02')).toBe(true);
  });
});
