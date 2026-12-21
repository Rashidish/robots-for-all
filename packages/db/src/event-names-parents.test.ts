// Children's names at events, EN-b (migration 0320; event names EN-4 to EN-6, EN-8, EN-9): each
// parent says Yes or No per child and per event after approval (no answer means no), can
// withdraw at once, the organiser sees who said Yes by nickname, names come out only for the
// approved places while the event shows names, and approvals expire.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const TEACHER = '00000000-0000-4000-8000-000000000012';
const PARENT = '00000000-0000-4000-8000-000000000021';
const PARENT2 = '00000000-0000-4000-8000-000000000022';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const DPO = '00000000-0000-4000-8000-000000000041';
const OWNER = '00000000-0000-4000-8000-000000000042';
const NAME = Buffer.from([1, 2, 3]);
let t: TestDb;
let comp: string;
let thandi: string;
let sipho: string;
let outsider: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const id = async (who: string, sql: string, params: unknown[] = []) =>
  (await one(t.as<{ id: string }>(who, sql, params))).id;
interface Offer {
  request: string;
  learner: string;
  event: string;
  yes: boolean | null;
}
const offers = async (who: string) =>
  (await one(t.as<{ v: Offer[] }>(who, `select public.my_children_event_names() as v`))).v;
const answer = (who: string, req: string, learner: string, yes: boolean) =>
  t.as(who, `select public.answer_event_names($1, $2, $3)`, [req, learner, yes]);
const shown = (place: string) =>
  t.service<{ learner_id: string; nickname: string; name_level: string }>(
    `select learner_id, nickname, name_level from public.event_display_names($1, $2)`,
    [comp, place]
  );
const organiser = async () =>
  (
    await one(
      t.as<{ v: { children: number; consented: string[] } }>(
        LEAD,
        `select public.event_names_request($1) as v`,
        [comp]
      )
    )
  ).v;
const switchOn = async () => {
  await t.as(OWNER, `select public.record_legal_signoff('child_names_at_events', $1)`, [
    'A lawyer confirmed the event names wording and notice.'
  ]);
  await t.as(OWNER, `select public.set_legal_switch('child_names_at_events', true)`);
};
const enter = (learner: string) =>
  t.owner(
    `insert into public.competition_entries (competition_id, learner_id, world_id, saved_at,
       program_hash, program, status, time_ms, score, report, random_seed, calls, inputs)
     values ($1, $2, 'rhino-patrol', now(), 'abc', 'print(1)', 'done', 10000, 5, '{}'::jsonb, 1,
       '[]'::jsonb, '[]'::jsonb)`,
    [comp, learner]
  );
async function approve(places = ['results']) {
  const req = await id(LEAD, `select public.ask_event_names($1, $2::jsonb) as id`, [
    comp,
    JSON.stringify({
      justification: 'Prize-giving at the club championship: first names on the results.',
      places,
      name_level: 'first'
    })
  ]);
  await t.as(DPO, `select public.decide_event_names($1, true, 'Real prize-giving')`, [req]);
  return req;
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [PARENT2]: 'parent2@example.org',
    [STRANGER]: 'stranger@example.org',
    [DPO]: 'dpo@example.org',
    [OWNER]: 'owner@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, TEACHER, PARENT, PARENT2, STRANGER, DPO, OWNER])
    await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'owner'), ($2, 'data_protection_officer')`,
    [OWNER, DPO]
  );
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
  const enrol = (who: string, nick: string) =>
    id(who, `select public.enrol_child($1, $2, 5, 'robot', 'en', '1.0', 'female') as id`, [
      enrol_token,
      nick
    ]);
  thandi = await enrol(PARENT, 'Thandi');
  sipho = await enrol(PARENT2, 'Sipho');
  outsider = await enrol(PARENT, 'Lulu');
  for (const l of [thandi, sipho, outsider])
    await t.service(`select public.set_certificate_name($1, $2, $3, 1, '1.0')`, [
      l,
      l === sipho ? PARENT2 : PARENT,
      NAME
    ]);
  const club = (
    await one(
      t.owner<{ id: string }>(
        `insert into public.organisations (kind, name, province, verified_at, verified_route)
         values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
      )
    )
  ).id;
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [club, LEAD]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Club Championship', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [club]
    )
  ));
  await enter(thandi);
  await enter(sipho);
  await switchOn();
});

describe("parents' Yes or No (EN-4, EN-9)", () => {
  it('approval tells the parents of children in the event; no answer means no', async () => {
    expect(await offers(PARENT)).toEqual([]);
    const req = await approve();
    const inbox = await t.owner<{ user_id: string; learner_id: string; body: string }>(
      `select user_id, learner_id, body from public.parent_messages where kind = 'event_names'
        order by user_id`
    );
    expect(inbox).toEqual([
      { user_id: PARENT, learner_id: thandi, body: 'Club Championship' },
      { user_id: PARENT2, learner_id: sipho, body: 'Club Championship' }
    ]);
    // Only the child in the event, not the parent's other child.
    expect((await offers(PARENT)).map((o) => [o.learner, o.yes])).toEqual([[thandi, null]]);
    expect(await shown('results')).toEqual([]);
    expect(await organiser()).toMatchObject({ children: 2, consented: [] });

    await expect(answer(STRANGER, req, thandi, true)).rejects.toThrow(/parent or guardian/);
    await expect(answer(PARENT, req, outsider, true)).rejects.toThrow(/not taking part/);
    await answer(PARENT, req, thandi, true);
    await answer(PARENT2, req, sipho, false);
    expect(await shown('results')).toEqual([
      { learner_id: thandi, nickname: 'Thandi', name_level: 'first' }
    ]);
    // Only the approved places.
    expect(await shown('big_screen')).toEqual([]);
    expect(await organiser()).toMatchObject({ consented: ['Thandi'] });

    // Withdrawing works at once; the name consent itself also counts.
    await answer(PARENT, req, thandi, false);
    expect(await shown('results')).toEqual([]);
    await answer(PARENT, req, thandi, true);
    await t.as(PARENT, `select public.withdraw_consent($1, 'name')`, [thandi]);
    expect(await shown('results')).toEqual([]);

    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action in ('events.names_yes', 'events.names_no')
        order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'events.names_yes',
      'events.names_no',
      'events.names_no',
      'events.names_yes'
    ]);
  });

  it('names stop with the switch, and approvals expire after their days', async () => {
    const req = await approve();
    await answer(PARENT, req, thandi, true);
    expect(await shown('results')).toHaveLength(1);
    await t.as(OWNER, `select public.set_legal_switch('child_names_at_events', false)`);
    expect(await shown('results')).toEqual([]);
    expect(await offers(PARENT)).toEqual([]);
    await expect(answer(PARENT, req, thandi, true)).rejects.toThrow(/not showing names/);
    // No (withdrawing) always works.
    await answer(PARENT, req, thandi, false);
    await switchOn();
    await answer(PARENT, req, thandi, true);

    await t.owner(
      `update public.event_name_requests set names_until = now() - interval '1 minute' where id = $1`,
      [req]
    );
    expect(await shown('results')).toEqual([]);
    expect(await offers(PARENT)).toEqual([]);
    expect(await t.service(`select public.expire_event_names() as n`)).toEqual([{ n: 1 }]);
    expect(await t.service(`select public.expire_event_names() as n`)).toEqual([{ n: 0 }]);
    const { status } = await one(
      t.owner<{ status: string }>(`select status from public.event_name_requests where id = $1`, [
        req
      ])
    );
    expect(status).toBe('expired');
    // A new request can follow an expired one.
    await approve();
  });

  it('only adults who may see the results get names; the list itself is service only', async () => {
    await approve();
    expect(await t.as(LEAD, `select public.may_see_event_names($1) as v`, [comp])).toEqual([
      { v: true }
    ]);
    expect(
      await t.anon(`select public.may_see_event_names($1) as v`, [comp]).catch(() => 'no')
    ).toBe('no');
    await expect(
      t.as(LEAD, `select * from public.event_display_names($1, 'results')`, [comp])
    ).rejects.toThrow(/permission denied/);
  });
});
