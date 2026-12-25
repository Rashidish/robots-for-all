// Interview slots and the public viewing in one go (migration 0455; event builder EV-93,
// EV-SF-g2b): a run of numbered back-to-back slots made by the organiser only, every rule of a
// session kept, and nothing made when any slot can't be.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const run = (p: Record<string, unknown>, who = LEAD) =>
  one(
    t.as<{ n: number }>(who, `select public.make_event_session_run($1, $2::jsonb) as n`, [
      comp,
      JSON.stringify(p)
    ])
  );
const sessions = async () =>
  (
    await one(
      t.as<{
        p: {
          sessions: {
            title: string;
            starts_at: string;
            room: string | null;
            capacity: number | null;
          }[];
        };
      }>(LEAD, `select public.event_programme($1) as p`, [comp])
    )
  ).p.sessions;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, STRANGER]) await t.as(u, `select public.touch_adult()`);
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ('club', 'Hill Science Club', 'Gauteng', now(), 'official_email') returning id`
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
       values ($1, 'Science Fair', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
      [org]
    )
  ));
});

describe('a run of slots (EV-93)', () => {
  it('makes numbered 10-minute slots and the public viewing in one go', async () => {
    const { id: hall } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_event_room($1, null, 'Judging hall', null) as id`,
        [comp]
      )
    );
    const { n } = await run({
      title: 'Interview',
      from: '2027-03-06T08:00:00Z',
      to: '2027-03-06T09:05:00Z',
      room: hall,
      capacity: 1,
      viewing: {
        title: 'Public viewing',
        starts_at: '2027-03-06T12:00:00Z',
        ends_at: '2027-03-06T14:00:00Z',
        room: hall
      }
    });
    expect(n).toBe(6);
    const all = await sessions();
    expect(all.map((s) => s.title)).toEqual([
      'Interview 1',
      'Interview 2',
      'Interview 3',
      'Interview 4',
      'Interview 5',
      'Interview 6',
      'Public viewing'
    ]);
    expect(new Date(all[1]?.starts_at ?? '').toISOString()).toBe('2027-03-06T08:10:00.000Z');
    expect(all[0]?.capacity).toBe(1);
    expect(all[6]?.capacity).toBeNull();
  });

  it('keeps a gap between slots', async () => {
    const { n } = await run({
      title: 'Interview',
      from: '2027-03-06T08:00:00Z',
      to: '2027-03-06T09:00:00Z',
      minutes: 10,
      gap: 5
    });
    expect(n).toBe(4);
    const all = await sessions();
    expect(new Date(all[3]?.starts_at ?? '').toISOString()).toBe('2027-03-06T08:45:00.000Z');
  });

  it('refuses strangers, bad times and runs that clash, making nothing', async () => {
    const window = { title: 'Interview', from: '2027-03-06T08:00:00Z', to: '2027-03-06T09:00:00Z' };
    await expect(run(window, STRANGER)).rejects.toThrow(/organiser/);
    await expect(run({ ...window, minutes: 3 })).rejects.toThrow(/5 to 120/);
    await expect(run({ ...window, to: '2027-03-06T08:05:00Z' })).rejects.toThrow(/no slot fits/);
    await expect(run({ ...window, from: '2027-03-06T10:00:00Z' })).rejects.toThrow(/end after/);
    await expect(
      run({ ...window, from: '2027-03-06T00:00:00Z', to: '2027-03-06T23:00:00Z' })
    ).rejects.toThrow(/at most 60/);
    const { id: hall } = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.save_event_room($1, null, 'Judging hall', null) as id`,
        [comp]
      )
    );
    // The viewing clashes with the slots in the same room: nothing is made.
    await expect(
      run({
        ...window,
        room: hall,
        viewing: {
          title: 'Public viewing',
          starts_at: '2027-03-06T08:30:00Z',
          ends_at: '2027-03-06T10:00:00Z',
          room: hall
        }
      })
    ).rejects.toThrow(/another session/);
    expect(await sessions()).toEqual([]);
  });
});
