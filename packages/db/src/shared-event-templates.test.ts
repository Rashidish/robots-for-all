// Shared templates (migration 0304; event builder EV-60): an organiser offers their own template,
// a competition manager reviews it before it is listed, it is credited to its organisation and can
// be taken down at once. Foundations' templates stay in their workspace.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const OTHER = '00000000-0000-4000-8000-000000000012';
const MANAGER = '00000000-0000-4000-8000-000000000013';
const FOUND = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let comp: string;
let otherComp: string;
let foundComp: string;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};

const orgWithEvent = async (kind: string, name: string, admin: string, code: string) => {
  const { id: org } = await one(
    t.owner<{ id: string }>(
      `insert into public.organisations (kind, name, province, verified_at, verified_route)
       values ($1, $2, 'Gauteng', now(), 'official_email') returning id`,
      [kind === 'foundation' ? 'club' : kind, name]
    )
  );
  const { id } = await one(
    t.owner<{ id: string }>(
      `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
         closes_at, invite_code, status, visibility)
       values ($1, 'League Day', 'robot_timed', array['4-6'], now() - interval '1 day',
         now() + interval '9 days', $2, 'draft', 'public') returning id`,
      [org, code]
    )
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [org, admin]
  );
  // A foundation's own events need its licence; the event exists before it becomes one.
  if (kind === 'foundation')
    await t.owner(`update public.organisations set kind = 'foundation' where id = $1`, [org]);
  return id;
};
const saveMine = async (who: string, c: string, name: string, items: string[]) => {
  await t.as(who, `select public.save_my_event_template($1, $2, $3)`, [c, name, items]);
  const [m] = (
    await one(t.as<{ m: { id: string }[] }>(who, `select public.my_event_templates($1) as m`, [c]))
  ).m;
  if (!m) throw new Error('no template');
  return m.id;
};
const offer = async (who: string, c: string, tmpl: string, about: string) =>
  (
    await one(
      t.as<{ id: string }>(who, `select public.offer_event_template($1, $2, $3) as id`, [
        c,
        tmpl,
        about
      ])
    )
  ).id;
interface Listed {
  id: string;
  name: string;
  items: string[];
  by: string;
  uses: number;
}
const listed = async (who: string, c: string) =>
  (await one(t.as<{ l: Listed[] }>(who, `select public.listed_event_templates($1) as l`, [c]))).l;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [OTHER]: 'other@example.org',
    [MANAGER]: 'manager@example.org',
    [FOUND]: 'found@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'competition_manager')`, [MANAGER]);
  for (const u of [LEAD, OTHER, MANAGER, FOUND]) await t.as(u, `select public.touch_adult()`);
  await t.owner(
    `update public.legal_switches set is_on = true, lawyer_signed_off_at = now()
      where key in ('guest_teams', 'foundations')`
  );
  comp = await orgWithEvent('organiser', 'Robot League SA', LEAD, 'BCDFGHJK');
  otherComp = await orgWithEvent('club', 'Bolt Club', OTHER, 'BCDFGHJM');
  foundComp = await orgWithEvent('foundation', 'Rhino Foundation', FOUND, 'BCDFGHJN');
});

describe('shared event templates', () => {
  it('lists an offer only once reviewed, credits it and takes it down at once', async () => {
    const tmpl = await saveMine(LEAD, comp, 'League Day 2027', ['timed_run', 'inspection']);
    await expect(offer(LEAD, comp, tmpl, 'short')).rejects.toThrow(/10 to 300/);
    await expect(offer(OTHER, otherComp, tmpl, 'A one-day line race.')).rejects.toThrow(
      /no such template/
    );
    const id = await offer(LEAD, comp, tmpl, 'A one-day line race with inspection.');
    await expect(offer(LEAD, comp, tmpl, 'A one-day line race again.')).rejects.toThrow(
      /already offered/
    );
    // Not listed before review.
    expect(await listed(OTHER, otherComp)).toEqual([]);
    await expect(
      t.as(LEAD, `select public.review_shared_template($1, true, null)`, [id])
    ).rejects.toThrow(/competition manager/);
    const queue = (
      await one(
        t.as<{ q: { id: string; organisation: string }[] }>(
          MANAGER,
          `select public.shared_templates_review() as q`
        )
      )
    ).q;
    expect(queue).toMatchObject([{ id, organisation: 'Robot League SA' }]);
    await t.as(MANAGER, `select public.review_shared_template($1, true, null)`, [id]);

    // A later change to the organisation's own template does not reach the listed copy.
    await saveMine(LEAD, comp, 'League Day 2027', ['timed_run']);
    expect(await listed(OTHER, otherComp)).toEqual([
      expect.objectContaining({
        id,
        name: 'League Day 2027',
        items: ['timed_run', 'inspection'],
        by: 'Robot League SA',
        uses: 0
      })
    ]);
    await t.as(OTHER, `select public.count_shared_template_use($1, $2)`, [otherComp, id]);
    // Its own organisation using it does not count.
    await t.as(LEAD, `select public.count_shared_template_use($1, $2)`, [comp, id]);
    expect((await listed(OTHER, otherComp))[0]?.uses).toBe(1);

    await t.as(LEAD, `select public.take_down_my_shared_template($1, $2)`, [comp, id]);
    expect(await listed(OTHER, otherComp)).toEqual([]);
    const mine = (
      await one(
        t.as<{ m: { status: string }[] }>(LEAD, `select public.my_shared_templates($1) as m`, [
          comp
        ])
      )
    ).m;
    expect(mine[0]?.status).toBe('taken_down');
    // Offered again after taking it down: a new review.
    await offer(LEAD, comp, tmpl, 'A one-day line race, the 2028 cart.');

    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.template_%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining([
        'events.template_offered',
        'events.template_listed',
        'events.template_taken_down'
      ])
    );
  });

  it('declines with a note, and a manager takes a listed one down with a reason', async () => {
    const a = await offer(
      LEAD,
      comp,
      await saveMine(LEAD, comp, 'Open day', ['check_in']),
      'An open day for families.'
    );
    await expect(
      t.as(MANAGER, `select public.review_shared_template($1, false, null)`, [a])
    ).rejects.toThrow(/why it is declined/);
    await t.as(MANAGER, `select public.review_shared_template($1, false, $2)`, [
      a,
      'Add the awards block so it ends well.'
    ]);
    const b = await offer(
      LEAD,
      comp,
      await saveMine(LEAD, comp, 'Expo', ['exhibition']),
      'A science expo with stands.'
    );
    await t.as(MANAGER, `select public.review_shared_template($1, true, null)`, [b]);
    await expect(
      t.as(MANAGER, `select public.take_down_shared_template($1, 'no')`, [b])
    ).rejects.toThrow(/reason/);
    await t.as(MANAGER, `select public.take_down_shared_template($1, $2)`, [
      b,
      'A block it uses was retired.'
    ]);
    expect(await listed(OTHER, otherComp)).toEqual([]);
    const mine = (
      await one(
        t.as<{ m: { name: string; status: string; note: string | null }[] }>(
          LEAD,
          `select public.my_shared_templates($1) as m`,
          [comp]
        )
      )
    ).m;
    expect(mine.map((m) => [m.name, m.status])).toEqual([
      ['Expo', 'taken_down'],
      ['Open day', 'declined']
    ]);
  });

  it("keeps a foundation's templates in its workspace, and only organisers see the list", async () => {
    const tmpl = await saveMine(FOUND, foundComp, 'Foundation day', ['timed_run']);
    await expect(offer(FOUND, foundComp, tmpl, 'Our own robotics day.')).rejects.toThrow(
      /foundation/
    );
    await expect(listed(OTHER, comp)).rejects.toThrow(/organiser/);
  });
});
