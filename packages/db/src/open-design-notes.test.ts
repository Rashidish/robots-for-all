// Open designs OD-b2a (migration 0506; open designs OD-19, OD-20): the recheck of library designs
// in a finder run, flagged for a person, and the courtesy note to a maker drafted into the Outbox
// once a CC design's lesson is published, once, never sent on its own.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const EDITOR = '00000000-0000-4000-8000-000000000011';
const OWNER = '00000000-0000-4000-8000-000000000012';
let t: TestDb;

const switchFinder = async (on: boolean) => {
  if (on)
    await t.as(OWNER, `select public.record_legal_signoff('open_designs_finder', $1)`, [
      'A lawyer confirmed the finder and its sources.'
    ]);
  await t.as(OWNER, `select public.set_legal_switch('open_designs_finder', $1)`, [on]);
};

/** A find adapted into lesson p1-arm-01, with a licence (or written permission) and a contact. */
const adapted = async (
  licence: string | null,
  contact: string | null,
  url = 'https://example.org/arm'
) => {
  const [r] = await t.as<{ id: string }>(
    EDITOR,
    `select public.od_find_add('Cardboard arm', 'Ada Maker', $1, $2, $3,
       'The design page links the licence, read on the day.', current_date, $4) as id`,
    [url, licence, licence ? null : 'Email from the maker, 2026-12-01', contact]
  );
  const id = r?.id ?? '';
  await t.as(EDITOR, `select public.od_find_move($1, 'accepted', null, null, null, null)`, [id]);
  await t.as(
    EDITOR,
    `select public.od_find_move($1, 'adapted', null, null, 'p1-arm-01',
       'Rebuilt on a micro:bit with an SG90 servo and an A4 template.')`,
    [id]
  );
  return id;
};
const items = () =>
  t.owner<{ kind: string; recipient: string; status: string; body: string; about_type: string }>(
    `select kind, recipient, status, body, about_type from public.ob_items order by created_at`
  );

beforeEach(async () => {
  t = await TestDb.create({ [EDITOR]: 'editor@example.org', [OWNER]: 'owner@example.org' });
  await t.owner(
    `insert into public.admin_roles (user_id, role) values ($1, 'content_editor'), ($2, 'owner')`,
    [EDITOR, OWNER]
  );
});

describe('the courtesy note to a maker (migration 0506, OD-19)', () => {
  it('is drafted once the lesson is published, once, and never sent on its own', async () => {
    const id = await adapted('CC BY-NC-SA 4.0', 'Ada on her site: Ada@Example.org');
    expect((await t.as<{ n: number }>(EDITOR, `select public.od_notes_due('{}') as n`))[0]?.n).toBe(
      0
    );
    expect(
      (await t.as<{ n: number }>(EDITOR, `select public.od_notes_due(array['p1-arm-01']) as n`))[0]
        ?.n
    ).toBe(1);
    expect(
      (await t.as<{ n: number }>(EDITOR, `select public.od_notes_due(array['p1-arm-01']) as n`))[0]
        ?.n
    ).toBe(0);
    const [i] = await items();
    expect(i).toMatchObject({
      kind: 'designer_note',
      recipient: 'ada@example.org',
      status: 'draft',
      about_type: 'open_design'
    });
    expect(i?.body).toContain('https://robotsforall.org.za/open-designs/p1-arm-01/');
    expect(i?.body).toContain('https://robotsforall.org.za/open-designs/register/');
    expect(i?.body).toContain('(CC BY-NC-SA 4.0)');
    expect(i?.body).toContain('never sold');
    expect(i?.body).toContain('taken down');
    expect(i?.body).not.toMatch(/donat|sponsor|R\d|utm_/i);
    const [n] = await t.as<{ find_id: string; status: string; replies: number }>(
      EDITOR,
      `select find_id, status, replies::int from public.od_notes()`
    );
    expect(n).toMatchObject({ find_id: id, status: 'draft', replies: 0 });
    // A second one by hand while the first waits is refused.
    await expect(
      t.as(EDITOR, `select public.od_note_draft($1, array['p1-arm-01'])`, [id])
    ).rejects.toThrow(/in the Outbox already/);
  });

  it('waits for a public email, then drafts; discarded, it comes back only by hand', async () => {
    const id = await adapted('CC BY 4.0', 'https://example.org/ada');
    expect(
      (await t.as<{ n: number }>(EDITOR, `select public.od_notes_due(array['p1-arm-01']) as n`))[0]
        ?.n
    ).toBe(0);
    await expect(
      t.as(EDITOR, `select public.od_note_draft($1, array['p1-arm-01'])`, [id])
    ).rejects.toThrow(/public email/);
    await t.as(EDITOR, `select public.od_find_notes($1, 'ada@example.org', null)`, [id]);
    await t.as(EDITOR, `select public.od_notes_due(array['p1-arm-01'])`);
    await t.owner(`update public.ob_items set status = 'discarded', discarded_at = now()`);
    expect(
      (await t.as<{ n: number }>(EDITOR, `select public.od_notes_due(array['p1-arm-01']) as n`))[0]
        ?.n
    ).toBe(0);
    await expect(t.as(EDITOR, `select public.od_note_draft($1, '{}')`, [id])).rejects.toThrow(
      /published/
    );
    await t.as(EDITOR, `select public.od_note_draft($1, array['p1-arm-01'])`, [id]);
    expect((await items()).map((i) => i.status)).toEqual(['discarded', 'draft']);
  });

  it('never goes for a permission-only design, and only content editors and owners call it', async () => {
    const id = await adapted(null, 'ada@example.org');
    expect(
      (await t.as<{ n: number }>(EDITOR, `select public.od_notes_due(array['p1-arm-01']) as n`))[0]
        ?.n
    ).toBe(0);
    await expect(
      t.as(EDITOR, `select public.od_note_draft($1, array['p1-arm-01'])`, [id])
    ).rejects.toThrow(/permission request/);
    expect(await items()).toHaveLength(0);
    await expect(t.anon(`select public.od_notes_due(array['p1-arm-01'])`)).rejects.toThrow();
  });
});

describe('the recheck of library designs (migration 0506, OD-20)', () => {
  it('records each design in the caller’s run and flags changes for a person', async () => {
    await expect(
      t.as(
        EDITOR,
        `select public.od_recheck_save(gen_random_uuid(), 'p1-arm-01', 'https://example.org/arm',
           'CC BY 4.0', 'ok', 'CC BY 4.0')`
      )
    ).rejects.toThrow(/switched off/);
    await switchFinder(true);
    const run = (await t.as<{ id: string }>(EDITOR, `select public.od_finder_start() as id`))[0]
      ?.id;
    await t.as(
      EDITOR,
      `select public.od_recheck_save($1, 'p1-arm-01', 'https://example.org/arm', 'CC BY 4.0', 'ok',
         'CC BY 4.0')`,
      [run]
    );
    await t.as(
      EDITOR,
      `select public.od_recheck_save($1, 'p1-cam-01', 'https://example.org/cam', 'CC BY 4.0',
         'licence_changed', null)`,
      [run]
    );
    await expect(
      t.as(
        EDITOR,
        `select public.od_recheck_save($1, 'p1-x-01', 'https://example.org/x', null, 'fine', null)`,
        [run]
      )
    ).rejects.toThrow();
    const rows = await t.as<{ id: string; design_id: string; result: string }>(
      EDITOR,
      `select id, design_id, result from public.od_rechecks()`
    );
    expect(rows.map((r) => r.design_id)).toEqual(['p1-cam-01', 'p1-arm-01']);
    const flagged = rows[0]?.id ?? '';
    const ok = rows[1]?.id ?? '';
    await expect(t.as(EDITOR, `select public.od_recheck_seen($1, 'x')`, [flagged])).rejects.toThrow(
      /say what/
    );
    await expect(t.as(EDITOR, `select public.od_recheck_seen($1, 'Fine')`, [ok])).rejects.toThrow(
      /no flagged/
    );
    await t.as(EDITOR, `select public.od_recheck_seen($1, 'Withdrawn until the maker answers.')`, [
      flagged
    ]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'opendesigns.recheck%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'opendesigns.recheck_flag',
      'opendesigns.recheck_seen'
    ]);
  });
});
