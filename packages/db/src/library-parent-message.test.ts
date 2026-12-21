// Community project library PL-a3b (migration 0325): a child's share waiting for a parent puts a
// message in each parent's inbox and on their chosen channel; a WhatsApp button from the parent's
// own number makes the same decision as the account page.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const MAKER = '00000000-0000-4000-8000-000000000031';
const READER = '00000000-0000-4000-8000-000000000041';
const NUMBER = '+27821234567';
let t: TestDb;
let learner: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

async function asLearner<T = Record<string, unknown>>(
  who: string,
  sql: string,
  params: unknown[] = []
) {
  const claims = JSON.stringify({ role: 'authenticated', kind: 'learner', learner_id: who, sv: 1 });
  await t.db.query(`select set_config('request.jwt.claims', $1, false)`, [claims]);
  await t.db.exec('set role authenticated');
  try {
    return (await t.db.query<T>(sql, params)).rows;
  } finally {
    await t.db.exec('reset role');
    await t.db.query(`select set_config('request.jwt.claims', '', false)`);
  }
}

const SUB = 'a'.repeat(64);
const P1 = '1'.repeat(32);
const P2 = '2'.repeat(32);
const PHOTO = '00000000-0000-4000-8000-0000000000a1';
const CODE = '00000000-0000-4000-8000-0000000000c1';

const project = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    title: 'Waving rhino',
    description: 'A cardboard rhino that waves its head when you turn the crank.',
    difficulty: 1,
    phase: 1,
    grades: [4],
    parts: [{ part: 'cardboard-thick', qty: 2 }],
    safety_notes: ['Ask an adult to cut the slots.'],
    adult_help: true,
    photo_items: [PHOTO],
    code_item: CODE,
    steps: [{ body: 'Cut out the rhino parts.', photo_item: PHOTO }],
    ...over
  });

const shareAsLearner = (id = P1, over: Record<string, unknown> = {}) =>
  asLearner<{ s: string }>(
    learner,
    `select public.library_share($1, $2, $3::jsonb, true)::text as s`,
    [id, SUB, project(over)]
  ).then((r) => r[0]?.s);
const shareAsAdult = (id = P2, over: Record<string, unknown> = {}) =>
  t
    .as<{ s: string }>(MAKER, `select public.library_share($1, null, $2::jsonb, true)::text as s`, [
      id,
      project({ photo_items: [], code_item: null, steps: [], credit_name: 'Mr Maker', ...over })
    ])
    .then((r) => r[0]?.s);
const status = (id: string) =>
  one(
    t.owner<{ status: string; reasons: string[] }>(
      `select status::text, reasons from public.library_projects where id = $1`,
      [id]
    )
  );

const switchChildrenOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('community_projects_children', $1)`, [
    'Automated publishing signed off on 2026-12-09'
  ]);
  await t.as(ROOT, `select public.set_legal_switch('community_projects_children', true)`);
};
beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [MAKER]: 'maker@example.org',
    [READER]: 'reader@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [TEACHER, PARENT, MAKER, READER]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  );
  const { id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 4B', '3-4', 'en') as id`, [
      org
    ])
  );
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  learner = (
    await one(
      t.as<{ id: string }>(
        PARENT,
        `select public.enrol_child($1, 'Zola', 4, 'rocket', 'en', '1.1', 'female') as id`,
        [enrol_token]
      )
    )
  ).id;
  await asLearner(learner, `select public.hand_in($1, 'p1-crank-01', now(), $2::jsonb, 0)`, [
    SUB,
    JSON.stringify([{ type: 'notes', prompt: 'made', body: 'A rhino that waves.' }])
  ]);
  await t.owner(
    `insert into public.submission_items (id, submission_id, type, position, object_key,
       content_type, bytes, sha256, face_check, description, runs, source)
     values ($1::uuid, $3, 'photo', 5, $5, 'image/webp', 1000, $4, 'passed',
             'The rhino', null, 'camera'),
            ($2::uuid, $3, 'code', 6, $6, 'application/json', 500, $4, null,
             null, true, 'editor')`,
    [PHOTO, CODE, SUB, 'f'.repeat(64), `sub/${SUB}/${PHOTO}`, `sub/${SUB}/${CODE}`]
  );
});

const messages = () =>
  t.owner<{ id: string; user_id: string; body: string; project_id: string | null }>(
    `select id, user_id, body, project_id from public.parent_messages where kind = 'library_share'`
  );
const press = (message: string, phone: string, yes: boolean) =>
  one(
    t.service<{ r: string }>(`select public.notify_library_reply($1, $2, $3) as r`, [
      message,
      phone,
      yes
    ])
  ).then((r) => r.r);
const useWhatsApp = () =>
  t.as(
    PARENT,
    `select public.save_parent_settings('{whatsapp,inbox}'::public.parent_channel[], 6, false, $1, '1.0')`,
    [NUMBER]
  );

describe('the parent hears a share waits (PL-a3b)', () => {
  it('a child’s share messages each parent with the title; an adult’s share messages nobody', async () => {
    await switchChildrenOn();
    expect(await shareAsLearner()).toBe('awaiting_parent');
    await shareAsAdult();
    const rows = await messages();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: PARENT, body: 'Waving rhino', project_id: P1 });
  });

  it('goes on the parent’s first chosen channel', async () => {
    await switchChildrenOn();
    await useWhatsApp();
    await shareAsLearner();
    const [m] = await messages();
    const rows = await t.owner<{ channel: string }>(
      `select channel::text from public.parent_deliveries where message_id = $1`,
      [m?.id]
    );
    expect(rows.map((r) => r.channel)).toEqual(['whatsapp']);
  });

  it('Yes, share it from the parent’s number sends it to the judge, once', async () => {
    await switchChildrenOn();
    await useWhatsApp();
    await shareAsLearner();
    const [m] = await messages();
    if (!m) throw new Error('no message');
    expect(await press(m.id, '+27829999999', true)).toBe('stale');
    expect(await status(P1)).toMatchObject({ status: 'awaiting_parent' });
    expect(await press(m.id, NUMBER, true)).toBe('shared');
    expect((await status(P1)).status).toBe('judging');
    expect(await press(m.id, NUMBER, false)).toBe('stale');
    const audit = await t.owner<{ after: { approve: boolean } }>(
      `select after from public.audit_log where action = 'library.parent_whatsapp'`
    );
    expect(audit.map((a) => a.after.approve)).toEqual([true]);
  });

  it('Not yet sends it back to the maker', async () => {
    await switchChildrenOn();
    await useWhatsApp();
    await shareAsLearner();
    const [m] = await messages();
    if (!m) throw new Error('no message');
    expect(await press(m.id, NUMBER, false)).toBe('not_yet');
    expect(await status(P1)).toMatchObject({ status: 'changes_requested', reasons: ['parent'] });
  });

  it('only notify presses the buttons; the account page still decides as before', async () => {
    await switchChildrenOn();
    await useWhatsApp();
    await shareAsLearner();
    const [m] = await messages();
    await expect(
      t.as(PARENT, `select public.notify_library_reply($1, $2, true)`, [m?.id, NUMBER])
    ).rejects.toThrow(/permission denied/);
    await expect(
      t.as(READER, `select public.library_parent_decide($1, true)`, [P1])
    ).rejects.toThrow(/not your child/);
    const [r] = await t.as<{ s: string }>(
      PARENT,
      `select public.library_parent_decide($1, true)::text as s`,
      [P1]
    );
    expect(r?.s).toBe('judging');
  });
});
