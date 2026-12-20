// Children's names at events, EN-a (migration 0319; event names EN-1 to EN-3, EN-9): the legal
// switch, the organiser's request with a justification, the data protection officer's decision
// with a reason (approving may only lower), and the audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const DPO = '00000000-0000-4000-8000-000000000041';
const OWNER = '00000000-0000-4000-8000-000000000042';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Req {
  id: string;
  status: string;
  name_level: string;
  places: string[];
  days: number;
  other_bodies: string | null;
  names_until: string | null;
  decision_reason: string | null;
}
const WHY = 'Prize-giving at the club championship: certificates carry first names.';
const ask = (who: string, p: Record<string, unknown>) =>
  t.as<{ id: string }>(who, `select public.ask_event_names($1, $2::jsonb) as id`, [
    comp,
    JSON.stringify(p)
  ]);
const view = async (who: string) =>
  (
    await one(
      t.as<{
        v: { switch_on: boolean; live: boolean; request: Req | null } | null;
      }>(who, `select public.event_names_request($1) as v`, [comp])
    )
  ).v;
const decide = (
  id: string,
  approve: boolean,
  reason: string,
  level: string | null = null,
  places: string[] | null = null,
  days: number | null = null,
  who = DPO
) =>
  t.as(who, `select public.decide_event_names($1, $2, $3, $4, $5, $6)`, [
    id,
    approve,
    reason,
    level,
    places,
    days
  ]);
const live = async () =>
  (await one(t.owner<{ v: boolean }>(`select public.event_names_live($1) as v`, [comp]))).v;
const switchOn = async () => {
  await t.as(OWNER, `select public.record_legal_signoff('child_names_at_events', $1)`, [
    'A lawyer confirmed the event names wording and notice.'
  ]);
  await t.as(OWNER, `select public.set_legal_switch('child_names_at_events', true)`);
};

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [STRANGER]: 'stranger@example.org',
    [DPO]: 'dpo@example.org',
    [OWNER]: 'owner@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, STRANGER, DPO, OWNER]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'owner'), ($2, 'data_protection_officer')`,
    [OWNER, DPO]
  );
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, LEAD]
  );
  ({ id: comp } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'Club Championship', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
});

describe('children names at events, the request (EN-1 to EN-3)', () => {
  it('nobody can ask while the legal switch is off', async () => {
    expect((await view(LEAD))?.switch_on).toBe(false);
    expect(await view(STRANGER)).toBeNull();
    await expect(ask(LEAD, { justification: WHY, places: ['results'] })).rejects.toThrow(
      /not open yet/
    );
  });

  it('the organiser asks with a justification; the officer approves with a lower level', async () => {
    await switchOn();
    await expect(ask(STRANGER, { justification: WHY, places: ['results'] })).rejects.toThrow(
      /organiser/
    );
    await expect(ask(LEAD, { justification: 'Because', places: ['results'] })).rejects.toThrow(
      /20 characters/
    );
    await expect(ask(LEAD, { justification: WHY, places: [] })).rejects.toThrow(/where/);
    await expect(ask(LEAD, { justification: WHY, places: ['other_body'] })).rejects.toThrow(
      /name the body/
    );
    const { id } = await one(
      ask(LEAD, {
        justification: WHY,
        places: ['results', 'certificates'],
        name_level: 'first_initial',
        days: 90
      })
    );
    await expect(ask(LEAD, { justification: WHY, places: ['results'] })).rejects.toThrow(
      /already has a request/
    );
    expect((await view(LEAD))?.request?.status).toBe('asked');
    expect(await live()).toBe(false);

    // Only the officer decides, always with a reason, and may only lower.
    await expect(decide(id, true, 'Looks right', null, null, null, LEAD)).rejects.toThrow(
      /data protection officer/
    );
    await expect(decide(id, true, '')).rejects.toThrow(/reason/);
    await expect(decide(id, true, 'Real prize-giving', 'full')).rejects.toThrow(/lower/);
    await expect(decide(id, true, 'Real prize-giving', null, ['big_screen'])).rejects.toThrow(
      /kept or dropped/
    );
    await expect(decide(id, true, 'Real prize-giving', null, null, 200)).rejects.toThrow(/fewer/);
    await decide(id, true, 'Real prize-giving; first names are enough', 'first', ['results'], 30);
    const req = (await view(LEAD))?.request;
    expect(req).toMatchObject({ status: 'approved', name_level: 'first', places: ['results'] });
    expect(req?.days).toBe(30);
    expect(req?.decision_reason).toMatch(/first names are enough/);
    // Names show until the event's end plus the days.
    const until = new Date(req?.names_until ?? 0).getTime();
    expect(until).toBeGreaterThan(Date.now() + 38 * 86_400_000);
    expect(until).toBeLessThan(Date.now() + 40 * 86_400_000);
    expect(await live()).toBe(true);
    await expect(decide(id, false, 'Changed my mind')).rejects.toThrow(/not waiting/);

    // Switching the legal switch off stops names at once.
    await t.as(OWNER, `select public.set_legal_switch('child_names_at_events', false)`);
    expect(await live()).toBe(false);
    await switchOn();
    expect(await live()).toBe(true);
    // Withdrawing stops them too, and a new request can then be made.
    await t.as(LEAD, `select public.withdraw_event_names($1)`, [comp]);
    expect(await live()).toBe(false);
    expect((await view(LEAD))?.request?.status).toBe('withdrawn');
    await one(ask(LEAD, { justification: WHY, places: ['results'] }));

    const audit = await t.owner<{ action: string; reason: string | null }>(
      `select action, after ->> 'reason' as reason from public.audit_log where action like 'events.names_%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'events.names_asked',
      'events.names_approved',
      'events.names_withdrawn',
      'events.names_asked'
    ]);
    expect(audit[1]?.reason).toMatch(/first names are enough/);
  });

  it('a refusal carries its reason; a body outside South Africa waits for the lawyer', async () => {
    await switchOn();
    const { id } = await one(ask(LEAD, { justification: WHY, places: ['big_screen'] }));
    await decide(id, false, 'A big screen does not need names');
    expect((await view(LEAD))?.request).toMatchObject({
      status: 'refused',
      decision_reason: 'A big screen does not need names'
    });
    const { id: abroad } = await one(
      ask(LEAD, {
        justification: WHY,
        places: ['results', 'other_body'],
        other_bodies: 'An international robotics final',
        outside_sa: true
      })
    );
    await expect(decide(abroad, true, 'Real final')).rejects.toThrow(/transfer check/);
    const list = (
      await one(
        t.as<{ v: { requests: { id: string; status: string; organiser: string }[] } }>(
          DPO,
          `select public.event_name_requests_review() as v`
        )
      )
    ).v.requests;
    expect(list[0]).toMatchObject({ id: abroad, status: 'asked', organiser: 'Robot Club' });
    expect(list.map((r) => r.status)).toEqual(['asked', 'refused']);
    await expect(t.as(LEAD, `select public.event_name_requests_review()`)).rejects.toThrow(
      /data protection officer/
    );
  });
});
