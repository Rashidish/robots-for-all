// The open designs register in the back office (migration 0487; open designs OD-3, OD-13, OD-21):
// content editors and owners add finds and move them on; a find needs an allowed licence or the
// maker's permission, can't be saved twice, and a can't-adapt needs a reason. Every change audited.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000011';
const REVIEWER = '00000000-0000-4000-8000-000000000021';
let t: TestDb;

const add = (who: string, url: string, licence: string | null, permission: string | null = null) =>
  t.as<{ id: string }>(
    who,
    `select public.od_find_add('Cardboard arm', 'A Maker', $1, $2, $3,
       'Licence shown at the foot of the page.', current_date, null) as id`,
    [url, licence, permission]
  );
const move = (id: string, status: string, extra: (string | null)[] = [null, null, null, null]) =>
  t.as(EDITOR, `select public.od_find_move($1, $2, $3, $4, $5, $6)`, [id, status, ...extra]);
const status = async (id: string) =>
  (
    await t.owner<{ status: string }>(`select status from public.open_design_finds where id = $1`, [
      id
    ])
  )[0]?.status;

beforeEach(async () => {
  t = await TestDb.create({ [EDITOR]: 'editor@example.org', [REVIEWER]: 'reviewer@example.org' });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'content_editor'), ($2, 'reviewer')`,
    [EDITOR, REVIEWER]
  );
});

describe('the open designs register (migration 0487)', () => {
  it('is for content editors and owners only', async () => {
    await expect(add(REVIEWER, 'https://example.org/arm', 'CC BY-NC-SA 4.0')).rejects.toThrow(
      /content editor or owner/
    );
    await expect(t.as(REVIEWER, `select * from public.od_finds()`)).rejects.toThrow();
    await expect(t.anon(`select * from public.od_finds()`)).rejects.toThrow();
  });

  it('takes only an allowed licence or the maker’s permission, and each design once (OD-3)', async () => {
    await expect(add(EDITOR, 'https://example.org/nd', 'CC BY-ND 4.0')).rejects.toThrow();
    await expect(add(EDITOR, 'https://example.org/none', null)).rejects.toThrow();
    await expect(add(EDITOR, 'http://example.org/plain', 'CC BY 4.0')).rejects.toThrow();
    const [a] = await add(EDITOR, 'https://example.org/arm', 'CC BY-NC-SA 4.0');
    expect(a?.id).toBeTruthy();
    await expect(add(EDITOR, 'https://example.org/arm', 'CC BY 4.0')).rejects.toThrow(
      /already in the register/
    );
    const [p] = await add(
      EDITOR,
      'https://example.org/asked',
      null,
      'Email from the maker, 2026-12-20'
    );
    expect(p?.id).toBeTruthy();
    expect(await t.as(EDITOR, `select title from public.od_finds()`)).toHaveLength(2);
  });

  it('moves a find on, with a reason for can’t adapt and a lesson for adapted (OD-13)', async () => {
    const [row] = await add(EDITOR, 'https://example.org/arm', 'CC BY 4.0');
    const id = row?.id ?? '';
    await expect(move(id, 'adapted', [null, null, 'arm-01', 'Our board'])).rejects.toThrow(
      /can't become/
    );
    await expect(move(id, 'cant_adapt', ['safety', '', null, null])).rejects.toThrow(/say why/);
    await move(id, 'cant_adapt', ['safety', 'Needs a 12 V supply and large servos.', null, null]);
    expect(await status(id)).toBe('cant_adapt');
    await move(id, 'candidate');
    await move(id, 'accepted');
    await expect(move(id, 'adapted', [null, null, 'arm-01', ''])).rejects.toThrow(
      /what we changed/
    );
    await move(id, 'adapted', [null, null, 'arm-01', 'Our micro:bit instead of an Arduino.']);
    const [f] = await t.owner<{ status: string; lesson_id: string; reason: string | null }>(
      `select status, lesson_id, reason from public.open_design_finds where id = $1`,
      [id]
    );
    expect(f).toEqual({ status: 'adapted', lesson_id: 'arm-01', reason: null });
    const actions = (
      await t.owner<{ action: string }>(
        `select action from public.audit_log where target = $1 order by id`,
        [`open_design_find:${id}`]
      )
    ).map((r) => r.action);
    expect(actions).toEqual([
      'opendesigns.find_add',
      'opendesigns.find_cant_adapt',
      'opendesigns.find_candidate',
      'opendesigns.find_accepted',
      'opendesigns.find_adapted'
    ]);
  });
});
