// The voice announcements block (migration 0459; event builder EV-94, EV-VA-a): the organiser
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
  announcements?: { id: string; body: string; at: string | null; tapped_at: string | null }[];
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
      moments: ['on_deck', 'next'],
      announcements: []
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

describe('programme announcements (EV-95)', () => {
  const save = (body: string, at: string | null = null, id: string | null = null, who = LEAD) =>
    t
      .as<{ id: string }>(
        who,
        `select public.save_event_voice_announcement($1, $2, $3, $4::timestamptz) as id`,
        [comp, id, body, at]
      )
      .then((r) => r[0]?.id ?? '');
  const play = (id: string, who = LEAD) =>
    t.as(who, `select public.play_event_voice_announcement($1, $2)`, [comp, id]);

  it('the organiser saves, plays and removes them; anyone who may see the event reads them', async () => {
    const later = await save('Prize giving starts at 14:00.', '2027-03-06T12:00:00Z');
    const now = await save('  Judging   closes in 10 minutes. ');
    await expect(save('Hello', null, null, STRANGER)).rejects.toThrow(/only the organiser/);
    await expect(save('')).rejects.toThrow(/1 to 200/);
    await expect(save('x'.repeat(201))).rejects.toThrow(/1 to 200/);
    await expect(save('See robots.co.za for more')).rejects.toThrow(/no links/);
    await expect(save('Pay 4111 1111 1111 1111 now')).rejects.toThrow(/card numbers/);
    const list = (await voiceAs(null))?.announcements ?? [];
    expect(list.map((a) => a.body)).toEqual([
      'Prize giving starts at 14:00.',
      'Judging closes in 10 minutes.'
    ]);
    expect(list[0]?.id).toBe(later);
    expect(list[1]?.tapped_at).toBeNull();
    await save('Prize giving starts at 14:30.', '2027-03-06T12:30:00Z', later);
    expect((await voiceAs(null))?.announcements?.[0]?.body).toBe('Prize giving starts at 14:30.');
    await play(now);
    expect((await voiceAs(null))?.announcements?.[1]?.tapped_at).not.toBeNull();
    await expect(play(later)).rejects.toThrow(/wait a few seconds/);
    await expect(play(now, STRANGER)).rejects.toThrow(/only the organiser/);
    await t.as(LEAD, `select public.delete_event_voice_announcement($1, $2)`, [comp, later]);
    expect((await voiceAs(null))?.announcements).toHaveLength(1);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'events.voice_announcement%'`
    );
    expect(audit.map((a) => a.action).sort()).toEqual([
      'events.voice_announcement_played',
      'events.voice_announcement_removed',
      'events.voice_announcement_saved',
      'events.voice_announcement_saved',
      'events.voice_announcement_saved'
    ]);
  });

  it('is refused while muted or with the module off, and keeps to 30 per event', async () => {
    const id = await save('Lunch until 13:00.');
    await set(true, ['next']);
    await expect(play(id)).rejects.toThrow(/muted/);
    for (let i = 1; i < 30; i++) await save(`Announcement ${i}.`);
    await expect(save('One too many.')).rejects.toThrow(/as many announcements/);
    await t.owner(
      `update public.module_kind_defaults set is_on = false
        where module = 'event_voice' and kind = 'club'`
    );
    await expect(save('Off.', null, id)).rejects.toThrow(/switched off/);
    expect((await voiceAs(null))?.announcements).toEqual([]);
  });
});
