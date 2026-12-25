// Live session recording (LS-REC1, migration 0465; live sessions spec §4b, FR-24 to FR-29): the
// legal switch, the back office's rules, the record button, always record, only the coach as a
// source, the notice, the three uses and their retention.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const TEACHER = '00000000-0000-4000-8000-000000000011';
const PARENT = '00000000-0000-4000-8000-000000000021';
const STRANGER = '00000000-0000-4000-8000-000000000031';
const SUPPORT = '00000000-0000-4000-8000-000000000042';
let t: TestDb;
let cls: string;
let org: string;
let thandi: string;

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

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [TEACHER]: 'teacher@example.org',
    [PARENT]: 'parent@example.org',
    [STRANGER]: 'stranger@example.org',
    [SUPPORT]: 'support@example.org'
  });
  for (const u of [TEACHER, PARENT, STRANGER, SUPPORT])
    await t.as(u, `select public.touch_adult()`);
  ({ id: org } = await one(
    t.as<{ id: string }>(
      TEACHER,
      `select public.register_organisation('school', 'Sizwe Primary', 'Limpopo', '500123456', null) as id`
    )
  ));
  ({ id: cls } = await one(
    t.as<{ id: string }>(TEACHER, `select public.create_class($1, 'Grade 5', '5-6', 'en') as id`, [
      org
    ])
  ));
  const { enrol_token } = await one(
    t.as<{ enrol_token: string }>(TEACHER, `select enrol_token from public.classes where id = $1`, [
      cls
    ])
  );
  ({ id: thandi } = await one(
    t.as<{ id: string }>(
      PARENT,
      `select public.enrol_child($1, 'Thandi R', 5, 'rocket', 'en', '1.1', 'female') as id`,
      [enrol_token]
    )
  ));
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'support')`, [SUPPORT]);
  await t.as(ROOT, `select public.record_legal_signoff('live_sessions', $1)`, ['Coaches signed']);
  await t.as(ROOT, `select public.set_legal_switch('live_sessions', true)`);
  await t.owner(
    `insert into public.module_org_settings (organisation_id, module, is_on, reason)
     values ($1, 'live_sessions', true, 'Pilot school for live help')`,
    [org]
  );
});

const recordingOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('live_recording', $1)`, ['Clause signed']);
  await t.as(ROOT, `select public.set_legal_switch('live_recording', true)`);
};
const schedule = async () =>
  (
    await one(
      t.as<{ id: string }>(
        TEACHER,
        `select public.live_schedule('Gears help', '{p1-gear-01}', 5, now(), 45, 30, 'class', $1,
           null, true, true) as id`,
        [cls]
      )
    )
  ).id;
const rule = (
  scope: string,
  target: string | null,
  allow: boolean,
  always = false,
  reuse = false
) =>
  t.as(ROOT, `select public.live_recording_rule_set($1, $2, $3, $4, $5, $6, $7)`, [
    scope,
    scope === 'audience' ? target : null,
    scope === 'organisation' ? target : null,
    scope === 'session' ? target : null,
    allow,
    always,
    reuse
  ]);
const notice = (who: string, s: string) =>
  one(
    t.as<{ recording: boolean; may_record: boolean; always: boolean; may_control: boolean }>(
      who,
      `select * from public.live_recording_notice($1)`,
      [s]
    )
  );

describe('rules and the legal switch (FR-25, FR-32)', () => {
  it('nothing is recorded while the switch is off, even with a rule', async () => {
    const s = await schedule();
    await rule('platform', null, true);
    await expect(t.as(TEACHER, `select public.live_record($1, true)`, [s])).rejects.toThrow(
      /isn't allowed/
    );
    expect(await notice(TEACHER, s)).toMatchObject({ recording: false, may_record: false });
  });

  it('no rule means not allowed; the most specific rule wins', async () => {
    await recordingOn();
    const s = await schedule();
    await expect(t.as(TEACHER, `select public.live_record($1, true)`, [s])).rejects.toThrow(
      /isn't allowed/
    );
    await rule('platform', null, true);
    await rule('organisation', org, false);
    expect((await notice(TEACHER, s)).may_record).toBe(false);
    await rule('session', s, true);
    expect((await notice(TEACHER, s)).may_record).toBe(true);
    // Only the owner sets rules, and every change is audited.
    await expect(
      t.as(
        TEACHER,
        `select public.live_recording_rule_set('platform', null, null, null, true, false, false)`
      )
    ).rejects.toThrow(/only the owner/);
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int as n from public.audit_log where action = 'live.recording_rule'`
    );
    expect(audit[0]?.n).toBe(3);
    // Always or reuse needs allow.
    await expect(rule('platform', null, false, true)).rejects.toThrow();
  });
});

describe('the record button (FR-24) and always record (FR-25)', () => {
  it('the host starts and stops; a learner or a stranger cannot; copies are made per use', async () => {
    await recordingOn();
    const s = await schedule();
    await rule('platform', null, true);
    await expect(asLearner(thandi, `select public.live_record($1, true)`, [s])).rejects.toThrow(
      /Not your session/
    );
    await expect(t.as(STRANGER, `select public.live_record($1, true)`, [s])).rejects.toThrow(
      /Not your session/
    );
    await t.as(TEACHER, `select public.live_join($1)`, [s]);
    await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
    // Anyone in it, or who may join, sees the notice; a stranger sees nothing.
    expect(await notice(TEACHER, s)).toMatchObject({ recording: true, may_control: true });
    expect(
      (await asLearner(thandi, `select * from public.live_recording_notice($1)`, [s]))[0]
    ).toMatchObject({
      recording: true,
      may_control: false
    });
    expect((await notice(PARENT, s)).recording).toBe(true);
    expect(await t.as(STRANGER, `select * from public.live_recording_notice($1)`, [s])).toEqual([]);

    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    const copies = await t.owner<{ use: string; days: number | null }>(
      `select c.use, extract(day from c.delete_after - r.stopped_at)::int as days
         from public.live_recording_copies c join public.live_recordings r on r.id = c.recording_id
        order by c.use`
    );
    // No reuse rule, so no copy for Robots For All.
    expect(copies).toEqual([
      { use: 'organisation', days: 365 },
      { use: 'safeguarding', days: 90 }
    ]);
    const log = await t.owner<{ action: string }>(
      `select action from public.live_log where action like 'recording%' order by id`
    );
    expect(log.map((l) => l.action)).toEqual(['recording_on', 'recording_off']);
  });

  it('always record starts when the coach joins, cannot be stopped, and stops when the session ends', async () => {
    await recordingOn();
    const s = await schedule();
    await rule('session', s, true, true, true);
    expect((await notice(TEACHER, s)).always).toBe(true);
    await t.as(TEACHER, `select public.live_join($1)`, [s]);
    expect((await notice(TEACHER, s)).recording).toBe(true);
    expect((await notice(TEACHER, s)).may_control).toBe(false);
    await expect(t.as(TEACHER, `select public.live_record($1, false)`, [s])).rejects.toThrow(
      /always recorded/
    );
    await t.as(TEACHER, `select public.live_control($1, 'end')`, [s]);
    const r = await one(
      t.owner<{ status: string; always: boolean }>(
        `select status, always from public.live_recordings`
      )
    );
    expect(r).toMatchObject({ status: 'processing', always: true });
    const uses = await t.owner<{ use: string }>(
      `select use from public.live_recording_copies order by use`
    );
    expect(uses.map((u) => u.use)).toEqual(['organisation', 'platform', 'safeguarding']);
  });
});

describe('only the coach is a source (FR-26)', () => {
  it('names the host and the host’s phone cameras, never a learner', async () => {
    await recordingOn();
    const s = await schedule();
    await rule('platform', null, true);
    await t.as(TEACHER, `select public.live_join($1)`, [s]);
    await asLearner(thandi, `select public.live_join($1)`, [s]);
    await t.as(PARENT, `select public.live_join($1)`, [s]);
    expect(await t.service(`select * from public.live_recording_sources($1)`, [s])).toEqual([]);
    await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
    const sources = await t.service<{ identity: string; kind: string }>(
      `select * from public.live_recording_sources($1)`,
      [s]
    );
    const host = await one(
      t.owner<{ identity: string }>(
        `select identity from public.live_people where session_id = $1 and role = 'coach'`,
        [s]
      )
    );
    expect(sources).toEqual([{ identity: host.identity, kind: 'coach' }]);
    // Signed-in people can't ask for the sources at all.
    await expect(
      t.as(TEACHER, `select * from public.live_recording_sources($1)`, [s])
    ).rejects.toThrow();
  });
});

describe('three users and retention (FR-28, FR-29)', () => {
  it('each use has its own reader, every opening is audited, and copies go when their time ends', async () => {
    await recordingOn();
    const s = await schedule();
    await rule('platform', null, true, false, true);
    await t.as(TEACHER, `select public.live_join($1)`, [s]);
    await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    const { id } = await one(t.owner<{ id: string }>(`select id from public.live_recordings`));

    // The organisation's staff see its copy; not the safeguarding one.
    expect(
      await t.as(TEACHER, `select id from public.live_recordings_list('organisation')`)
    ).toHaveLength(1);
    expect(
      await t.as(TEACHER, `select id from public.live_recordings_list('safeguarding')`)
    ).toEqual([]);
    expect(
      await t.as(STRANGER, `select id from public.live_recordings_list('organisation')`)
    ).toEqual([]);
    await expect(
      t.as(TEACHER, `select public.live_recording_open($1, 'safeguarding', 'a look')`, [id])
    ).rejects.toThrow(/no such recording/);
    await t.as(TEACHER, `select public.live_recording_open($1, 'organisation', null)`, [id]);
    // Safeguarding needs a reason.
    await expect(
      t.as(SUPPORT, `select public.live_recording_open($1, 'safeguarding', '')`, [id])
    ).rejects.toThrow(/say why/);
    await t.as(SUPPORT, `select public.live_recording_open($1, 'safeguarding', 'Report 12')`, [id]);
    await t.as(ROOT, `select public.live_recording_open($1, 'platform', null)`, [id]);
    const opened = await t.owner<{ use: string }>(
      `select after->>'use' as use from public.audit_log
        where action = 'live.recording_opened' order by id`
    );
    expect(opened.map((o) => o.use)).toEqual(['organisation', 'safeguarding', 'platform']);

    // Retention: owner only; safeguarding always has a time.
    await expect(
      t.as(TEACHER, `select public.live_recording_retention_set('organisation', 30)`)
    ).rejects.toThrow(/only the owner/);
    await expect(
      t.as(ROOT, `select public.live_recording_retention_set('safeguarding', null)`)
    ).rejects.toThrow(/need a time/);
    await t.as(ROOT, `select public.live_recording_retention_set('organisation', 30)`);

    // Past their time: the organisation's copy goes; the safeguarding copy stays while a report is open.
    await t.owner(`update public.live_recording_copies set delete_after = now() - interval '1 day'
                    where use in ('organisation', 'safeguarding')`);
    await t.owner(
      `insert into public.live_reports (session_id, reporter, kind)
         select session_id, identity, 'safety' from public.live_people where session_id = $1 limit 1`,
      [s]
    );
    expect(
      (await one(t.service<{ n: number }>(`select public.live_recordings_purge() as n`))).n
    ).toBe(1);
    expect(
      await t.as(TEACHER, `select id from public.live_recordings_list('organisation')`)
    ).toEqual([]);
    await t.owner(`update public.live_reports set status = 'closed'`);
    expect(
      (await one(t.service<{ n: number }>(`select public.live_recordings_purge() as n`))).n
    ).toBe(1);
    // The platform copy (as licensed) keeps the recording.
    expect(await t.owner(`select id from public.live_recordings`)).toHaveLength(1);
  });

  it('a recording outlives its session being purged', async () => {
    await recordingOn();
    const s = await schedule();
    await rule('platform', null, true);
    await t.as(TEACHER, `select public.live_join($1)`, [s]);
    await t.as(TEACHER, `select public.live_record($1, true)`, [s]);
    await t.as(TEACHER, `select public.live_record($1, false)`, [s]);
    await t.owner(`delete from public.live_sessions`);
    const r = await one(
      t.owner<{ title: string; session_id: string | null }>(
        `select title, session_id from public.live_recordings`
      )
    );
    expect(r).toEqual({ title: 'Gears help', session_id: null });
  });
});
