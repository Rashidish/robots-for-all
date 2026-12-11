// Foundations FO-a part 1 (migration 0161; docs/specs/foundations.md FO-1 to FO-5): the
// foundation kind behind the `foundations` legal switch, verification before use, centres, staff
// roles with MFA, branding readable on white, and the foundation's own audit log.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const LEAD = '00000000-0000-4000-8000-000000000031';
const EDITOR = '00000000-0000-4000-8000-000000000032';
const FACILITATOR = '00000000-0000-4000-8000-000000000033';
const VERIFIER = '00000000-0000-4000-8000-000000000034';
const TEACHER = '00000000-0000-4000-8000-000000000035';
let t: TestDb;

const one = async <T>(p: Promise<T[]>): Promise<T> => {
  const [row] = await p;
  if (row === undefined) throw new Error('no row');
  return row;
};
const switchOn = async () => {
  await t.as(ROOT, `select public.record_legal_signoff('foundations', 'Signed off in test.')`);
  await t.as(ROOT, `select public.set_legal_switch('foundations', true)`);
};
const register = (opts?: { mfa?: boolean }) =>
  one(
    t.as<{ id: string }>(
      LEAD,
      `select public.register_organisation('foundation', 'Ubuntu Robotics Trust', 'Gauteng',
         null, 'NPO-987-654', true) as id`,
      [],
      opts
    )
  ).then((r) => r.id);
const verify = (org: string) =>
  t.as(VERIFIER, `select public.verify_organisation($1, 'register')`, [org]);
const invite = (org: string, role: string, opts?: { mfa?: boolean }) =>
  one(
    t.as<{ token: string }>(
      LEAD,
      `select public.create_staff_invitation($1, $2::public.staff_role) as token`,
      [org, role],
      opts
    )
  ).then((r) => r.token);
const accept = (user: string, token: string, opts?: { mfa?: boolean }) =>
  t.as(user, `select public.accept_staff_invitation($1)`, [token], opts);
const centre = (org: string, name = 'Soweto Centre') =>
  one(
    t.as<{ id: string }>(
      LEAD,
      `select public.save_foundation_centre($1, null, $2, 'Gauteng', 'township') as id`,
      [org, name]
    )
  ).then((r) => r.id);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [LEAD]: 'lead@example.org',
    [EDITOR]: 'editor@example.org',
    [FACILITATOR]: 'facilitator@example.org',
    [VERIFIER]: 'verifier@example.org',
    [TEACHER]: 'teacher@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'coach_verifier')`, [VERIFIER]);
  for (const u of [LEAD, EDITOR, FACILITATOR, TEACHER])
    await t.as(u, `select public.touch_adult()`);
});

describe('foundation workspaces (FO-a, migration 0161)', () => {
  it('register only behind the legal switch, with MFA, and stay a foundation', async () => {
    await expect(register()).rejects.toThrow(/waiting for the lawyer/);
    await switchOn();
    await expect(register({ mfa: false })).rejects.toThrow(/authenticator app/);
    const org = await register();
    await expect(
      t.owner(`update public.organisations set kind = 'club' where id = $1`, [org])
    ).rejects.toThrow(/stays a foundation/);
    // Verified against a register, official contact details or a voucher.
    await expect(
      t.as(VERIFIER, `select public.verify_organisation($1, 'references')`, [org])
    ).rejects.toThrow(/register, official contact details or a voucher/);
    await verify(org);
  });

  it('is used only once verified: no centres, staff or classes before', async () => {
    await switchOn();
    const org = await register();
    await expect(centre(org)).rejects.toThrow(/verified it/);
    await expect(invite(org, 'facilitator')).rejects.toThrow(/verified it/);
    await expect(
      t.as(LEAD, `select public.create_class($1, 'Trial', '5-6', 'en')`, [org])
    ).rejects.toThrow(/verified it/);
    await verify(org);
    const soweto = await centre(org);
    const cls = await one(
      t.as<{ id: string }>(
        LEAD,
        `select public.create_centre_class($1, 'Saturday Robotics', '5-6', 'en') as id`,
        [soweto]
      )
    );
    expect(await t.owner(`select centre_id from public.classes where id = $1`, [cls.id])).toEqual([
      { centre_id: soweto }
    ]);
    // A class always sits in a centre; other organisations' classes never do.
    await expect(
      t.as(LEAD, `select public.create_class($1, 'No centre', '5-6', 'en')`, [org])
    ).rejects.toThrow(/belongs to one of its centres/);
    await expect(
      t.as(LEAD, `select public.remove_foundation_centre($1, $2)`, [org, soweto])
    ).rejects.toThrow(/classes first/);
  });

  it('has its own staff roles; admins, editors and checkers need MFA, facilitators make classes', async () => {
    await switchOn();
    const org = await register();
    await verify(org);
    const soweto = await centre(org);
    await expect(invite(org, 'teacher')).rejects.toThrow(/admins, content editors/);
    await expect(invite(org, 'facilitator', { mfa: false })).rejects.toThrow(/authenticator app/);
    const editorToken = await invite(org, 'content_editor');
    await expect(accept(EDITOR, editorToken, { mfa: false })).rejects.toThrow(/authenticator app/);
    await accept(EDITOR, editorToken);
    await accept(FACILITATOR, await invite(org, 'facilitator'), { mfa: false });
    await t.as(
      FACILITATOR,
      `select public.create_centre_class($1, 'After school', '7-9', 'en')`,
      [soweto],
      { mfa: false }
    );
    await expect(
      t.as(EDITOR, `select public.create_centre_class($1, 'Editors club', '5-6', 'en')`, [soweto])
    ).rejects.toThrow(/admin or a facilitator/);
    await expect(
      t.as(EDITOR, `select public.save_foundation_centre($1, null, 'Second', null, null)`, [org])
    ).rejects.toThrow(/only the foundation's admin/);
    // Foundation roles stay in foundations.
    await t.as(
      TEACHER,
      `select public.register_organisation('club', 'Code Club', 'Gauteng',
      null, null, false)`
    );
    const club = await one(
      t.owner<{ id: string }>(`select id from public.organisations where name = 'Code Club'`)
    );
    await expect(
      t.as(TEACHER, `select public.create_staff_invitation($1, 'facilitator')`, [club.id])
    ).rejects.toThrow(/belong to foundations/);
    const list = await t.as<{ role: string }>(
      LEAD,
      `select role::text from public.organisation_staff_list($1) order by role`,
      [org]
    );
    expect(list.map((r) => r.role).sort()).toEqual(['admin', 'content_editor', 'facilitator']);
    const mine = await t.as<{
      role: string;
      mfa_needed: boolean;
      centres: number;
      classes: number;
    }>(FACILITATOR, `select role, mfa_needed, centres, classes from public.my_foundations()`, [], {
      mfa: false
    });
    expect(mine).toEqual([{ role: 'facilitator', mfa_needed: false, centres: 1, classes: 1 }]);
    const editorView = await t.as<{ mfa_needed: boolean }>(
      EDITOR,
      `select mfa_needed from public.my_foundations()`,
      [],
      { mfa: false }
    );
    expect(editorView).toEqual([{ mfa_needed: true }]);
  });

  it('sets branding readable on white, shown for verified foundations only', async () => {
    await switchOn();
    const org = await register();
    const brand = () =>
      t.as<{ name: string; colour: string | null }>(
        LEAD,
        `select name, colour from public.foundation_brand($1)`,
        [org]
      );
    expect(await brand()).toEqual([]);
    await verify(org);
    const set = (colour: string, colour2: string | null = null) =>
      t.as(LEAD, `select public.set_foundation_branding($1, null, $2, $3)`, [org, colour, colour2]);
    await expect(set('#ffdd00')).rejects.toThrow(/readable on white/);
    await expect(set('#0d6477', '#99ccff')).rejects.toThrow(/readable on white/);
    await set('#0D6477', '#7a1f5c');
    expect(await brand()).toEqual([{ name: 'Ubuntu Robotics Trust', colour: '#0d6477' }]);
    await expect(
      t.as(LEAD, `select public.set_foundation_branding($1, null, '#0d6477', null)`, [org], {
        mfa: false
      })
    ).rejects.toThrow(/authenticator app/);
  });

  it('keeps every staff action in an audit log only its admin reads', async () => {
    await switchOn();
    const org = await register();
    await verify(org);
    await centre(org);
    await accept(EDITOR, await invite(org, 'content_editor'));
    await t.as(LEAD, `select public.remove_staff($1, $2)`, [org, EDITOR]);
    const log = await t.as<{ action: string }>(
      LEAD,
      `select action from public.foundation_audit($1) order by at, action`,
      [org]
    );
    expect(log.map((r) => r.action).sort()).toEqual([
      'foundation.centre_saved',
      'foundation.staff_delete',
      'foundation.staff_insert',
      'foundation.staff_insert',
      'foundation.staff_invited'
    ]);
    await expect(t.as(EDITOR, `select * from public.foundation_audit($1)`, [org])).rejects.toThrow(
      /only the foundation's admin/
    );
  });
});
