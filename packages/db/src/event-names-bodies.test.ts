// Children's names at events, EN-c (migration 0322; event names EN-7): names sent to a body
// outside South Africa wait for the lawyer's transfer check, which the data protection officer
// records with a reference; parents are told the body is outside South Africa.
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
  outside_sa: boolean;
  transfer_check: { reference: string; recorded_at: string } | null;
  rules_link: string | null;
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

describe('children names sent to other bodies (EN-7)', () => {
  const ABROAD = {
    justification: WHY,
    places: ['results', 'other_body'],
    other_bodies: 'An international robotics final',
    outside_sa: true
  };
  const record = (id: string, ref: string, who = DPO) =>
    t.as(who, `select public.record_event_names_transfer_check($1, $2)`, [id, ref]);

  it('a body outside South Africa is approved only after the transfer check', async () => {
    await switchOn();
    const { id } = await one(ask(LEAD, ABROAD));
    await expect(decide(id, true, 'Real final')).rejects.toThrow(/transfer check/);
    await expect(record(id, 'Advice 2026-12', LEAD)).rejects.toThrow(/data protection officer/);
    await expect(record(id, 'x')).rejects.toThrow(/reference/);
    await record(id, 'Lawyer letter 2026-12-20, s72 transfer');
    await expect(record(id, 'Again later')).rejects.toThrow(/already recorded/);
    expect((await view(LEAD))?.request?.transfer_check).toMatchObject({
      reference: 'Lawyer letter 2026-12-20, s72 transfer'
    });
    await decide(id, true, 'Real final, transfer checked');
    expect((await view(LEAD))?.request).toMatchObject({
      status: 'approved',
      other_bodies: 'An international robotics final'
    });
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.names_%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'events.names_asked',
      'events.names_transfer_checked',
      'events.names_approved'
    ]);
  });

  it('dropping the other body approves without a transfer check', async () => {
    await switchOn();
    const { id } = await one(ask(LEAD, ABROAD));
    await decide(id, true, 'Results only, names stay here', null, ['results']);
    expect((await view(LEAD))?.request).toMatchObject({
      status: 'approved',
      places: ['results'],
      other_bodies: null,
      outside_sa: false
    });
  });

  it('only a waiting request with a body outside South Africa takes a transfer check', async () => {
    await switchOn();
    const { id } = await one(
      ask(LEAD, {
        justification: WHY,
        places: ['other_body'],
        other_bodies: 'The district office'
      })
    );
    await expect(record(id, 'Lawyer letter one')).rejects.toThrow(/only names sent outside/);
    await decide(id, true, 'District results list');
    await expect(record(id, 'Lawyer letter one')).rejects.toThrow(/not waiting/);
  });
});

describe('a link to the rules with the request (EN-2, EN-a2)', () => {
  it('keeps an https link for the organiser and the officer, and refuses anything else', async () => {
    await switchOn();
    for (const bad of ['http://example.org/rules', 'javascript:alert(1)', 'https://a b.org/x'])
      await expect(
        ask(LEAD, { justification: WHY, places: ['results'], rules_link: bad })
      ).rejects.toThrow(/https:\/\//);
    const link = 'https://league.example.org/rules-2027.pdf';
    await one(ask(LEAD, { justification: WHY, places: ['results'], rules_link: link }));
    expect((await view(LEAD))?.request?.rules_link).toBe(link);
    const list = (
      await one(
        t.as<{ v: { requests: { rules_link: string | null }[] } }>(
          DPO,
          `select public.event_name_requests_review() as v`
        )
      )
    ).v.requests;
    expect(list[0]?.rules_link).toBe(link);
    const audit = await t.owner<{ link: string }>(
      `select after ->> 'rules_link' as link from public.audit_log where action = 'events.names_asked'`
    );
    expect(audit).toEqual([{ link }]);
  });

  it('a request without a link has none', async () => {
    await switchOn();
    await one(ask(LEAD, { justification: WHY, places: ['results'], rules_link: '  ' }));
    expect((await view(LEAD))?.request?.rules_link).toBeNull();
  });
});
