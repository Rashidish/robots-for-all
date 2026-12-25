// The voice announcements block (migration 0458; event builder EV-94, EV-VA-a): the organiser
// mutes the call-outs or chooses the moments while the module is on, audited; anyone who may see
// the event reads the settings, as the big screen is often signed out.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000011';
const STRANGER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let comp: string;

interface Voice {
  on: boolean;
  can_edit: boolean;
  muted: boolean;
  moments: string[];
}
const voiceAs = async (who: string | null) => {
  const sql = `select public.event_voice($1) as v`;
  const rows = who
    ? await t.as<{ v: Voice | null }>(who, sql, [comp])
    : await t.anon<{ v: Voice | null }>(sql, [comp]);
  return rows[0]?.v ?? null;
};
const set = (muted: boolean | null, moments: string[] | null, who = LEAD) =>
  t.as(who, `select public.set_event_voice($1, $2, $3::text[])`, [comp, muted, moments]);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [STRANGER]: 'stranger@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  for (const u of [LEAD, STRANGER]) await t.as(u, `select public.touch_adult()`);
  const [o] = await t.owner<{ id: string }>(
    `insert into public.organisations (kind, name, province, verified_at, verified_route)
     values ('club', 'Robot Club', 'Gauteng', now(), 'official_email') returning id`
  );
  await t.owner(
    `insert into public.organisation_staff (organisation_id, user_id, role) values ($1, $2, 'admin')`,
    [o?.id, LEAD]
  );
  const [c] = await t.owner<{ id: string }>(
    `insert into public.competitions (organisation_id, name, format, brackets, opens_at,
       closes_at, invite_code, status, visibility)
     values ($1, 'Robot Day', 'robot_timed', array['4-6'], now() - interval '1 day',
       now() + interval '9 days', 'BCDFGHJK', 'open', 'public') returning id`,
    [o?.id]
  );
  comp = c?.id ?? '';
});

describe('voice announcements (EV-94)', () => {
  it('calls on deck and next to start; the organiser mutes or chooses, audited', async () => {
    expect(await voiceAs(null)).toEqual({
      on: true,
      can_edit: false,
      muted: false,
      moments: ['on_deck', 'next']
    });
    await expect(set(true, [], STRANGER)).rejects.toThrow(/only the organiser/);
    await expect(set(false, ['on_deck', 'loud'])).rejects.toThrow(/on_deck and next/);
    await expect(set(null, ['next'])).rejects.toThrow(/muted/);
    await set(false, ['next', 'next']);
    expect((await voiceAs(LEAD))?.moments).toEqual(['next']);
    expect((await voiceAs(LEAD))?.can_edit).toBe(true);
    await set(true, ['on_deck', 'next']);
    expect((await voiceAs(null))?.muted).toBe(true);
    const audit = await t.owner(`select 1 from public.audit_log where action = 'events.voice'`);
    expect(audit).toHaveLength(2);
  });

  it('is off with its module off, and hidden for events nobody may see', async () => {
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_voice' and kind = 'club'`
    );
    expect((await voiceAs(null))?.on).toBe(false);
    await expect(set(true, [])).rejects.toThrow(/switched off/);
    await t.owner(`update public.competitions set visibility = 'entrants' where id = $1`, [comp]);
    expect(await voiceAs(STRANGER)).toBeNull();
  });
});
