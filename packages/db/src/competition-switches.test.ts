// Competitions CPT-8 (migration 0176; competitions §4.7 CP-36 to CP-40, event builder EV-32):
// every kind of competition behind a switch, who may organise, one organisation switched off,
// pausing mid-competition, server checks and the audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const STRANGER = '00000000-0000-4000-8000-000000000014';
let t: TestDb;
let club: string;

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
let code = 0;
async function competition(o: { official?: boolean; format?: string; status?: string } = {}) {
  const format = o.format ?? 'sim_challenge';
  const sim = ['sim_challenge', 'season_run', 'maze_day'].includes(format);
  code += 1;
  const [row] = await t.owner<{ id: string }>(
    `insert into public.competitions (official, organisation_id, name, format, world_id, brackets,
       opens_at, closes_at, invite_code, visibility, status)
     values ($1, $2, 'Maze day', $3, $4, array['4-6'], $5, $6, $7, $8, $9) returning id`,
    [
      o.official ?? false,
      o.official ? null : club,
      format,
      sim ? 'maze-1' : null,
      inDays(-1),
      inDays(5),
      'BCDFGHJ' + 'KLMNPQRSTV'[code % 10],
      o.official ? 'public' : 'entrants',
      o.status ?? 'open'
    ]
  );
  if (row === undefined) throw new Error('no competition');
  return row.id;
}
const enter = (competition: string) =>
  t.owner(
    `insert into public.competition_entries (competition_id, user_id, world_id, saved_at,
       program_hash, program, status, time_ms, report)
     values ($1, $2, 'maze-1', now(), 'abc', 'x', 'done', 100, '{}')`,
    [competition, STRANGER]
  );
const setSwitch = (key: string, on: boolean) =>
  t.as(ROOT, `select public.set_competition_switch($1, $2, 'Testing the switches')`, [key, on]);

beforeEach(async () => {
  t = await TestDb.create({ [ROOT]: 'root@example.org', [STRANGER]: 'x@example.org' });
  await t.owner(`insert into public.admin_roles (user_id, role) values ($1, 'owner')`, [ROOT]);
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name) values ('club', 'Robot club') returning id`
  );
  if (o === undefined) throw new Error('no club');
  club = o.id;
});

describe('competition switches', () => {
  it('start off on the live site, so nothing can be made or entered', async () => {
    const live = await TestDb.create({}, { liveSwitches: true });
    const rows = await live.owner<{ n: number }>(
      `select count(*)::int as n from public.competition_switches where is_on`
    );
    expect(rows[0]?.n).toBe(0);
    // A second database is made here, which is slow on a busy CI machine.
  }, 30_000);

  it('pause a running competition and carry on when switched back on (CP-39)', async () => {
    const c = await competition();
    await enter(c);
    await setSwitch('simulator_challenges', false);
    await expect(enter(c)).rejects.toThrow(/switched off/);
    expect(await t.anon(`select public.competition_running($1) as on`, [c])).toEqual([
      { on: false }
    ]);
    // Results stay readable and nothing is deleted.
    const n = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.competition_entries where competition_id = $1`,
      [c]
    );
    expect(n[0]?.n).toBe(1);
    await setSwitch('simulator_challenges', true);
    await enter(c);
  });

  it('check each kind, the master switch and who organises (CP-36, CP-37)', async () => {
    await setSwitch('community_competitions', false);
    await expect(competition()).rejects.toThrow(/community_competitions/);
    await competition({ official: true });
    await setSwitch('community_competitions', true);
    await setSwitch('organiser_club', false);
    await expect(competition()).rejects.toThrow(/organiser_club/);
    await setSwitch('organiser_club', true);
    await setSwitch('real_robot_events', false);
    await expect(competition({ format: 'robot_timed' })).rejects.toThrow(/real_robot_events/);
    await competition();
    // Hosted events: a template other than the format's built-in one (EV-32).
    await setSwitch('real_robot_events', true);
    await setSwitch('hosted_events', false);
    const built = await competition({ format: 'robot_timed', status: 'draft' });
    await t.owner(`update public.competitions set status = 'open' where id = $1`, [built]);
    await t.owner(`update public.competitions set status = 'draft' where id = $1`, [built]);
    await t.owner(`insert into public.event_templates (id, version, format) values
      ('league-run', 1, 'robot_timed')`);
    await t.owner(
      `update public.competitions set template_id = 'league-run', template_version = 1
        where id = $1`,
      [built]
    );
    await expect(
      t.owner(`update public.competitions set status = 'open' where id = $1`, [built])
    ).rejects.toThrow(/hosted_events/);
    await setSwitch('hosted_events', true);
    await setSwitch('competitions', false);
    await expect(competition({ official: true })).rejects.toThrow(/competitions/);
    // A draft can't be opened while switched off.
    await setSwitch('competitions', true);
    const d = await competition({ status: 'draft' });
    await setSwitch('competitions', false);
    await expect(
      t.owner(`update public.competitions set status = 'open' where id = $1`, [d])
    ).rejects.toThrow(/switched off/);
  });

  it('switch one organisation off with a reason (CP-38)', async () => {
    const c = await competition();
    await t.as(
      ROOT,
      `select public.set_competition_org_override($1, true, 'A complaint came in')`,
      [club]
    );
    await expect(enter(c)).rejects.toThrow(/switched off/);
    const list = await t.as<{ reason: string }>(
      ROOT,
      `select reason from public.competition_org_overrides_for_back_office()`
    );
    expect(list).toEqual([{ reason: 'A complaint came in' }]);
    await t.as(
      ROOT,
      `select public.set_competition_org_override($1, false, 'Complaint sorted out')`,
      [club]
    );
    await enter(c);
  });

  it('an organisation with one kind of competition switched off (MOD-c4)', async () => {
    const sim = await competition();
    const robot = await competition({ format: 'robot_timed' });
    await t.as(
      ROOT,
      `select public.set_module_org_setting($1, 'simulator_challenges', 'off', 'Testing the module')`,
      [club]
    );
    await expect(enter(sim)).rejects.toThrow(/switched off/);
    const rows = await t.owner<{ s: string | null }>(
      `select public.competition_stopped_by(false, 'robot_timed', null, $1, null) as s`,
      [club]
    );
    expect(rows[0]?.s).toBeNull();
    expect(robot).toBeTruthy();
  });

  it('are owners only, need a reason and are in the audit log (CP-40)', async () => {
    await expect(
      t.as(STRANGER, `select public.set_competition_switch('competitions', false, 'No')`)
    ).rejects.toThrow(/owner/);
    await expect(
      t.as(ROOT, `select public.set_competition_switch('competitions', false, '')`)
    ).rejects.toThrow(/reason/);
    const c = await competition();
    await setSwitch('competitions', false);
    const rows = await t.as<{ key: string; is_on: boolean; running: number }>(
      ROOT,
      `select key, is_on, running from public.competition_switches_for_back_office()`
    );
    expect(rows[0]).toEqual({ key: 'competitions', is_on: false, running: 1 });
    expect(c).toBeTruthy();
    const audit = await t.owner<{ action: string; reason: string }>(
      `select action, override_reason as reason from public.audit_log where action = 'competitions.switch'`
    );
    expect(audit).toEqual([{ action: 'competitions.switch', reason: 'Testing the switches' }]);
  });
});
