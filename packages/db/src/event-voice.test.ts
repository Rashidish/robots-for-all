// The voice announcements block (migration 0457; event builder EV-94, EV-VA-a): the organiser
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

// EV-VA-b1 (migration 0461; EV-95): programme announcements at a set time or by a tap.
interface Announcement {
  id: string;
  text: string;
  at: string | null;
  tapped_at: string | null;
}
const listAs = async (who: string | null) => {
  const sql = `select public.spoken_announcements($1) as v`;
  const rows = who
    ? await t.as<{ v: Announcement[] | null }>(who, sql, [comp])
    : await t.anon<{ v: Announcement[] | null }>(sql, [comp]);
  return rows[0]?.v ?? null;
};
const save = async (text: string, at: string | null, id: string | null = null, who = LEAD) => {
  const [r] = await t.as<{ id: string }>(
    who,
    `select public.save_spoken_announcement($1, $2, $3, $4::timestamptz) as id`,
    [comp, id, text, at]
  );
  return r?.id ?? '';
};

describe('programme announcements (EV-95)', () => {
  it('the organiser writes, changes, says and deletes them; anyone who may see reads', async () => {
    const later = await save('Prize giving starts in 15 minutes.', '2026-12-26T12:00:00Z');
    const tap = await save('  Please go back to your tables.  ', null);
    await save('Judging closes in 10 minutes.', '2026-12-26T09:50:00Z');
    const list = await listAs(null);
    expect(list?.map((a) => a.text)).toEqual([
      'Judging closes in 10 minutes.',
      'Prize giving starts in 15 minutes.',
      'Please go back to your tables.'
    ]);
    await save('Prize giving starts in 5 minutes.', '2026-12-26T12:10:00Z', later);
    expect((await listAs(null))?.[1]?.text).toBe('Prize giving starts in 5 minutes.');
    expect((await listAs(null))?.[2]?.tapped_at).toBeNull();
    await t.as(LEAD, `select public.say_spoken_announcement($1, $2)`, [comp, tap]);
    expect((await listAs(null))?.[2]?.tapped_at).not.toBeNull();
    await t.as(LEAD, `select public.delete_spoken_announcement($1, $2)`, [comp, tap]);
    expect(await listAs(null)).toHaveLength(2);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.spoken_announcement%'`
    );
    expect(audit).toHaveLength(6);
  });

  it('refuses others, blocked words, empty or long texts and a 31st', async () => {
    await expect(save('Hello everyone.', null, null, STRANGER)).rejects.toThrow(
      /only the organiser/
    );
    await expect(save(' a ', null)).rejects.toThrow(/2 to 160/);
    await expect(save('x'.repeat(161), null)).rejects.toThrow(/2 to 160/);
    const [w] = await t.owner<{ w: string }>(`select word as w from public.blocked_words limit 1`);
    if (w) await expect(save(`Hello ${w.w}`, null)).rejects.toThrow(/isn't allowed/);
    const one = await save('Lunch is ready.', null);
    await expect(
      t.as(STRANGER, `select public.say_spoken_announcement($1, $2)`, [comp, one])
    ).rejects.toThrow(/only the organiser/);
    for (let n = 1; n < 30; n += 1) await save(`Announcement ${n}`, null);
    await expect(save('One too many.', null)).rejects.toThrow(/at most 30/);
  });

  it('is empty with the module off, and hidden for events nobody may see', async () => {
    await save('Lunch is ready.', null);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_voice' and kind = 'club'`
    );
    expect(await listAs(null)).toEqual([]);
    await expect(save('Lunch is over.', null)).rejects.toThrow(/switched off/);
    await t.owner(`update public.competitions set visibility = 'entrants' where id = $1`, [comp]);
    expect(await listAs(STRANGER)).toBeNull();
  });
});
