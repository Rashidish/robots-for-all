// The volunteer shifts block (migration 0297; event builder EV-58, EV-k3b): shifts by the organiser
// only; the event's staff take and give up shifts; never more people than a shift needs, never two
// shifts at once; names on the roster for the organiser only; off the staff list, off every shift.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const ANNA = '00000000-0000-4000-8000-000000000012';
const BEN = '00000000-0000-4000-8000-000000000013';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
interface Shift {
  id: string;
  name: string;
  needed: number;
  taken: number;
  mine: boolean;
  people: { user: string; name: string }[] | null;
}
interface Shifts {
  on: boolean;
  can_edit: boolean;
  shifts: Shift[];
  staff: { user: string; name: string }[];
}
const show = async (who: string) =>
  (await t.as<{ v: Shifts | null }>(who, `select public.event_shifts($1) as v`, [comp]))[0]?.v ??
  null;
const hours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const shift = async (name: string, from: number, to: number, needed: number, who = LEAD) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.save_event_shift($1, null, $2::jsonb) as id`, [
        comp,
        JSON.stringify({
          name,
          place: 'Main hall',
          starts_at: hours(from),
          ends_at: hours(to),
          needed
        })
      ])
    )
  ).id;
const take = (who: string, s: string) => t.as(who, `select public.take_shift($1)`, [s]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [ANNA]: 'anna@example.org',
    [BEN]: 'ben@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(LEAD, `select public.touch_adult()`);
  await t.as(ANNA, `select public.touch_adult('Anna')`);
  await t.as(BEN, `select public.touch_adult('Ben')`);
  await t.as(STRANGER, `select public.touch_adult()`);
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
       values ($1, 'Robot Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
  for (const u of [ANNA, BEN])
    await t.owner(
      `insert into public.competition_judges (competition_id, user_id) values ($1, $2)`,
      [comp, u]
    );
});

describe('volunteer shifts (EV-58)', () => {
  it('the organiser makes shifts; staff take them; never more than needed or two at once', async () => {
    await expect(shift('Help desk', 24, 26, 1, STRANGER)).rejects.toThrow(/organiser/);
    await expect(shift('Help desk', 26, 24, 1)).rejects.toThrow(/ends after/);
    await expect(shift('Help desk', 24, 26, 0)).rejects.toThrow(/1 to 50/);
    const desk = await shift('Help desk', 24, 26, 1);
    const door = await shift('Door', 25, 27, 2);
    const lunch = await shift('Lunch', 28, 29, 2);

    await expect(take(STRANGER, desk)).rejects.toThrow(/staff/);
    await take(ANNA, desk);
    await take(ANNA, desk); // twice is once
    await expect(take(BEN, desk)).rejects.toThrow(/all the people/);
    await expect(take(ANNA, door)).rejects.toThrow(/another shift/);
    await take(ANNA, lunch);
    await take(BEN, door);

    // Staff see counts and their own shifts, never names; the organiser sees the roster.
    const anna = await show(ANNA);
    expect(anna?.shifts.map((s) => [s.name, s.taken, s.mine, s.people])).toEqual([
      ['Help desk', 1, true, null],
      ['Door', 1, false, null],
      ['Lunch', 1, true, null]
    ]);
    expect(anna?.staff).toEqual([]);
    expect(await show(STRANGER)).toBeNull();
    const lead = await show(LEAD);
    expect(lead?.shifts[0]?.people).toEqual([{ user: ANNA, name: 'Anna' }]);
    expect(lead?.staff.map((s) => s.name)).toEqual(['Anna', 'Ben']);

    // Changing a shift keeps its people fitting: places and times.
    await expect(
      t.as(LEAD, `select public.save_event_shift($1, $2, $3::jsonb)`, [
        comp,
        door,
        JSON.stringify({ name: 'Door', starts_at: hours(25), ends_at: hours(27), needed: 0 })
      ])
    ).rejects.toThrow(/1 to 50/);
    await expect(
      t.as(LEAD, `select public.save_event_shift($1, $2, $3::jsonb)`, [
        comp,
        lunch,
        JSON.stringify({ name: 'Lunch', starts_at: hours(25), ends_at: hours(26), needed: 2 })
      ])
    ).rejects.toThrow(/another shift then/);

    const listed = await one(
      t.as<{ ids: string[] }>(BEN, `select public.events_with_shifts() as ids`)
    );
    expect(listed.ids).toEqual([comp]);
    const none = await one(
      t.as<{ ids: string[] }>(STRANGER, `select public.events_with_shifts() as ids`)
    );
    expect(none.ids).toEqual([]);
  });

  it('the organiser puts staff on and takes them off (audited); leaving the staff list frees shifts', async () => {
    const desk = await shift('Help desk', 24, 26, 2);
    await expect(
      t.as(ANNA, `select public.set_shift_person($1, $2, true)`, [desk, BEN])
    ).rejects.toThrow(/organiser/);
    await expect(
      t.as(LEAD, `select public.set_shift_person($1, $2, true)`, [desk, STRANGER])
    ).rejects.toThrow(/staff/);
    await t.as(LEAD, `select public.set_shift_person($1, $2, true)`, [desk, BEN]);
    await take(ANNA, desk);
    await t.as(ANNA, `select public.give_up_shift($1)`, [desk]);
    expect((await show(LEAD))?.shifts[0]?.taken).toBe(1);
    await t.as(LEAD, `select public.set_shift_person($1, $2, false)`, [desk, BEN]);
    await t.as(LEAD, `select public.set_shift_person($1, $2, true)`, [desk, BEN]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.shift_%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'events.shift_on',
      'events.shift_off',
      'events.shift_on'
    ]);

    await t.owner(
      `delete from public.competition_judges where competition_id = $1 and user_id = $2`,
      [comp, BEN]
    );
    expect((await show(LEAD))?.shifts[0]?.taken).toBe(0);
  });

  it('a started shift is given up only by the organiser; the module switch turns it all off', async () => {
    const now = await shift('Set-up', -1, 1, 2);
    await expect(take(ANNA, now)).resolves.toBeDefined();
    await expect(t.as(ANNA, `select public.give_up_shift($1)`, [now])).rejects.toThrow(/started/);
    const past = await shift('Yesterday', -30, -28, 2);
    await expect(take(BEN, past)).rejects.toThrow(/over/);

    await t.owner(`update public.module_switches set is_on = false where module = 'event_shifts'`);
    expect((await show(LEAD))?.on).toBe(false);
    expect((await show(LEAD))?.shifts).toEqual([]);
    await expect(shift('Later', 30, 31, 1)).rejects.toThrow(/switched off/);
    await expect(take(BEN, now)).rejects.toThrow(/switched off/);
  });
});
