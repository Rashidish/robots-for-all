// AI drafting of open designs (migration 0488; open designs OD-14, acceptance 6): only for an
// accepted find, only while the legal switch open_designs_ai is on, within the monthly cap. While
// the switch is off nothing is asked and the helper's take gives back nothing.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000011';
const OWNER = '00000000-0000-4000-8000-000000000031';
let t: TestDb;
let find: string;

const ABOUT = 'A cardboard arm that lifts with two servos, driven by an Arduino.';
const ask = () =>
  t.as<{ id: string }>(EDITOR, `select public.od_draft_ask($1, 2, array[5, 6], $2) as id`, [
    find,
    ABOUT
  ]);
const take = () =>
  t.service<{ id: string; title: string; about: string }>(`select * from public.od_draft_take(5)`);
const switchAi = async (on: boolean) => {
  if (on)
    await t.as(OWNER, `select public.record_legal_signoff('open_designs_ai', $1)`, [
      'A lawyer confirmed AI drafting of adapted open designs.'
    ]);
  await t.as(OWNER, `select public.set_legal_switch('open_designs_ai', $1)`, [on]);
};

beforeEach(async () => {
  t = await TestDb.create({ [EDITOR]: 'editor@example.org', [OWNER]: 'owner@example.org' });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'content_editor'), ($2, 'owner')`,
    [EDITOR, OWNER]
  );
  const [row] = await t.as<{ id: string }>(
    EDITOR,
    `select public.od_find_add('Cardboard arm', 'A Maker', 'https://example.org/arm',
       'CC BY-NC-SA 4.0', null, 'Licence shown at the foot of the page.', current_date, null) as id`
  );
  find = row?.id ?? '';
});

describe('AI drafts of open designs (migration 0488)', () => {
  it('asks nothing and gives the helper nothing while open_designs_ai is off (acceptance 6)', async () => {
    await t.as(EDITOR, `select public.od_find_move($1, 'accepted', null, null, null, null)`, [
      find
    ]);
    await expect(ask()).rejects.toThrow(/switched off/);
    expect(await take()).toEqual([]);
    expect(await t.as(EDITOR, `select * from public.od_drafts()`)).toEqual([]);
    // Switched on, asked, then switched off before the helper came: closed, never handed out.
    await switchAi(true);
    await ask();
    await switchAi(false);
    expect(await take()).toEqual([]);
    expect(await t.owner(`select status, failure from public.open_design_drafts`)).toEqual([
      { status: 'failed', failure: 'switched_off' }
    ]);
  });

  it('drafts only an accepted find, one at a time, within the cap', async () => {
    await switchAi(true);
    await expect(ask()).rejects.toThrow(/accepted/);
    await t.as(EDITOR, `select public.od_find_move($1, 'accepted', null, null, null, null)`, [
      find
    ]);
    await ask();
    await expect(ask()).rejects.toThrow(/already on its way/);
    const got = await take();
    // The helper gets the title and the description: never the maker or the link.
    expect(got).toEqual([
      expect.objectContaining({ title: 'Cardboard arm', about: ABOUT, phase: 2, grades: [5, 6] })
    ]);
    expect(JSON.stringify(got)).not.toMatch(/A Maker|example\.org/);
    await t.service(`select public.od_draft_record($1, $2::jsonb, null, 12, 'model')`, [
      got[0]?.id,
      JSON.stringify({ front: { title: 'Lifting arm' }, body: '## Predict\n\nWhat will it do?' })
    ]);
    const drafts = await t.as<{ status: string }>(EDITOR, `select status from public.od_drafts()`);
    expect(drafts).toEqual([{ status: 'done' }]);
    await expect(t.as(EDITOR, `select public.od_set_draft_cap(1)`)).rejects.toThrow(/owner/);
    await t.as(OWNER, `select public.od_set_draft_cap(1)`);
    await expect(ask()).rejects.toThrow(/used up/);
    await expect(t.as(EDITOR, `select * from public.od_draft_take(1)`)).rejects.toThrow();
  });
});
