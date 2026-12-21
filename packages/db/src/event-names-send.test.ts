// Children's names at events, EN-c2 (migration 0323; event names EN-7, EN-9): the names file for
// another body opens only for the event's organiser, while the event shows names, when the
// approval lists sending names to a body (outside South Africa: with the lawyer's transfer
// check), and every download is logged.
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
const answer = (who: string, req: string, learner: string, yes: boolean) =>
  t.as(who, `select public.answer_event_names($1, $2, $3)`, [req, learner, yes]);
const shown = (place: string) =>
  t.service<{ learner_id: string; nickname: string; name_level: string }>(
    `select learner_id, nickname, name_level from public.event_display_names($1, $2)`,
    [comp, place]
  );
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

const send = async (who: string) =>
  (
    await one(
      t.as<{ v: { bodies: string; outside_sa: boolean; name_level: string } | null }>(
        who,
        `select public.send_event_names($1) as v`,
        [comp]
      )
    )
  ).v;
const ask = (bodies: string, outside: boolean) =>
  id(LEAD, `select public.ask_event_names($1, $2::jsonb) as id`, [
    comp,
    JSON.stringify({
      justification: 'Our winners go on to the district final, which registers first names.',
      places: ['results', 'other_body'],
      name_level: 'first',
      other_bodies: bodies,
      outside_sa: outside
    })
  ]);

describe('the names file for another body (EN-7, EN-9)', () => {
  it('opens for the organiser only, with the Yes children, and logs each download', async () => {
    const req = await ask('The district robotics league', false);
    expect(await send(LEAD)).toBeNull();
    await t.as(DPO, `select public.decide_event_names($1, true, 'District final')`, [req]);
    expect(await send(STRANGER)).toBeNull();
    expect(await send(PARENT)).toBeNull();
    expect(await send(LEAD)).toEqual({
      bodies: 'The district robotics league',
      outside_sa: false,
      name_level: 'first'
    });
    await answer(PARENT, req, thandi, true);
    await answer(PARENT2, req, sipho, false);
    expect(await shown('other_body')).toEqual([
      { learner_id: thandi, nickname: 'Thandi', name_level: 'first' }
    ]);
    await send(LEAD);
    const audit = await t.owner<{ consented: number; bodies: string }>(
      `select (after ->> 'consented')::int as consented, after ->> 'bodies' as bodies
         from public.audit_log where action = 'events.names_sent' order by id`
    );
    expect(audit).toEqual([
      { consented: 0, bodies: 'The district robotics league' },
      { consented: 1, bodies: 'The district robotics league' }
    ]);
    // The legal switch off closes it at once.
    await t.as(OWNER, `select public.set_legal_switch('child_names_at_events', false)`);
    expect(await send(LEAD)).toBeNull();
  });

  it('an approval without sending names to a body has no file', async () => {
    const req = await ask('An international robotics final', true);
    await t.as(
      DPO,
      `select public.decide_event_names($1, true, 'Results only', null, array['results'])`,
      [req]
    );
    expect(await send(LEAD)).toBeNull();
  });

  it('outside South Africa, the file opens after the lawyer’s transfer check', async () => {
    const req = await ask('An international robotics final', true);
    await t.as(DPO, `select public.record_event_names_transfer_check($1, $2)`, [
      req,
      'Lawyer letter 2026-12-20'
    ]);
    await t.as(DPO, `select public.decide_event_names($1, true, 'International final')`, [req]);
    expect(await send(LEAD)).toMatchObject({ outside_sa: true });
  });
});
