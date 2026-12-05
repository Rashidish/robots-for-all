// Parent engagement PE-e part 2 (migration 0066): templates reviewed by a second person, Meta's
// approval status, notices to groups of parents (a school only once it agreed), the audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const PARENT2 = '00000000-0000-4000-8000-000000000022';
let t: TestDb;
let org: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const save = (
  who: string,
  body = 'This week: {question} {link}',
  wa: string | null = 'weekly_question'
) => t.as(who, `select public.template_save('question', 'en', $1, $2)`, [body, wa]);
const published = () =>
  t.service<{ kind: string; whatsapp_ok: boolean }>(
    `select kind, whatsapp_ok from public.notify_templates()`
  );
const draft = (
  who: string,
  audience: string,
  province: string | null = null,
  o: string | null = null
) =>
  one(
    t.as<{ id: string }>(
      who,
      `select public.notice_draft('Competition results are out on Saturday.', 'en', $1::public.notice_audience, $2, $3) as id`,
      [audience, province, o]
    )
  ).then((r) => r.id);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [PARENT2]: 'parent2@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  for (const u of [TEACHER, PARENT, PARENT2]) await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'KwaZulu-Natal', '500123456', null) as id`
    )
  ));
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4', '3-4', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  await t.as(PARENT, `select public.enrol_child($1, 'Bee', 4, 'robot', 'en', '1.0', 'female')`, [
    enrol_token
  ]);
  // A family with no class.
  await t.as(PARENT2, `select public.create_family_group('en')`);
  await t.as(
    PARENT2,
    `select public.enrol_into_family('Sipho', 4, 'robot', 'en', '1.0', 'male', '7-9')`
  );
});

describe('templates (PE-15)', () => {
  it('a template is used only once someone else has reviewed it', async () => {
    await save(COMMS);
    expect(await published()).toEqual([]);
    await expect(t.as(COMMS, `select public.template_review('question', 'en')`)).rejects.toThrow(
      /someone else/
    );
    await t.as(OWNER, `select public.template_review('question', 'en')`);
    expect(await published()).toEqual([{ kind: 'question', whatsapp_ok: false }]);
    // Meta's approval comes from WhatsApp Manager.
    await t.as(COMMS, `select public.template_meta_status('question', 'en', 'approved')`);
    expect(await published()).toEqual([{ kind: 'question', whatsapp_ok: true }]);
    // A change goes back to review, and a new Meta name needs Meta's approval again.
    await save(OWNER, 'This week: {question} {link}', 'weekly_question_v2');
    expect(await published()).toEqual([]);
    await t.as(COMMS, `select public.template_review('question', 'en')`);
    expect(await published()).toEqual([{ kind: 'question', whatsapp_ok: false }]);
  });

  it('only the owner or communications writes; teachers can do nothing; all audited', async () => {
    await expect(save(TEACHER)).rejects.toThrow(/only the owner or communications/);
    await expect(t.as(TEACHER, `select * from public.templates_read()`)).rejects.toThrow();
    await expect(t.as(OWNER, `select * from public.notify_templates()`)).rejects.toThrow();
    await save(COMMS);
    await t.as(OWNER, `select public.template_review('question', 'en')`);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'templates.%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual(['templates.save', 'templates.review']);
  });
});

describe('notices (PE-16)', () => {
  it('to all parents, approved and sent by a second person, into each inbox', async () => {
    const id = await draft(COMMS, 'all');
    const [row] = await t.as<{ recipients: number; mine: boolean }>(
      COMMS,
      `select recipients, mine from public.notices_read()`
    );
    expect(row).toEqual({ recipients: 2, mine: true });
    await expect(t.as(COMMS, `select public.notice_approve_send($1)`, [id])).rejects.toThrow(
      /someone else/
    );
    const sent = await one(
      t.as<{ n: number }>(OWNER, `select public.notice_approve_send($1) as n`, [id])
    );
    expect(sent.n).toBe(2);
    const inbox = await t.as<{ kind: string; body: string }>(
      PARENT,
      `select kind, body from public.my_parent_messages()`
    );
    expect(inbox).toEqual([{ kind: 'notice', body: 'Competition results are out on Saturday.' }]);
    await expect(t.as(OWNER, `select public.notice_approve_send($1)`, [id])).rejects.toThrow(
      /only a draft/
    );
    const audit = await t.owner<{ action: string; after: { recipients?: number } | null }>(
      `select action, after from public.audit_log where action like 'notices.%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual(['notices.draft', 'notices.send']);
    expect(audit[1]?.after?.recipients).toBe(2);
  });

  it('to a province, or a school once it agreed', async () => {
    const kzn = await draft(OWNER, 'province', 'KwaZulu-Natal');
    expect(
      await one(t.as<{ n: number }>(COMMS, `select public.notice_approve_send($1) as n`, [kzn]))
    ).toEqual({
      n: 1
    });
    await expect(draft(OWNER, 'school', null, org)).rejects.toThrow(/not agreed/);
    await expect(t.as(PARENT, `select public.set_parent_notices($1, true)`, [org])).rejects.toThrow(
      /admins/
    );
    await t.as(TEACHER, `select public.set_parent_notices($1, true)`, [org]);
    expect(await t.as(OWNER, `select name from public.notice_schools()`)).toEqual([
      { name: 'Sizwe Primary' }
    ]);
    const school = await draft(OWNER, 'school', null, org);
    // The school withdraws before it is sent: nobody gets it.
    await t.as(TEACHER, `select public.set_parent_notices($1, false)`, [org]);
    expect(
      await one(t.as<{ n: number }>(COMMS, `select public.notice_approve_send($1) as n`, [school]))
    ).toEqual({ n: 0 });
  });

  it('a draft can be cancelled; teachers and parents can do nothing', async () => {
    const id = await draft(COMMS, 'all');
    await t.as(COMMS, `select public.notice_cancel($1)`, [id]);
    await expect(t.as(OWNER, `select public.notice_approve_send($1)`, [id])).rejects.toThrow(
      /only a draft/
    );
    await expect(draft(TEACHER, 'all')).rejects.toThrow(/only the owner or communications/);
    await expect(t.as(PARENT, `select * from public.notices_read()`)).rejects.toThrow();
  });
});
