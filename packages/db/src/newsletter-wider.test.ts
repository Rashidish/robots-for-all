// Newsletter NL-e1 (migration 0381): Wider world. Intake cards and the newsletter's writers queue
// items in our own words; only the newsletter's writers mark one child-safe, and never a funding
// call or a thanks; the queue offers open funding calls from kept organisations.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const FUND = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const EDITOR = '00000000-0000-4000-8000-000000000004';
let t: TestDb;

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [FUND]: 'fund@example.org',
    [COMMS]: 'comms@example.org',
    [EDITOR]: 'editor@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.grant_role($1, 'content_editor')`, [EDITOR]);
});

const save = (who: string, section: string, childSafe = false, org: string | null = null) =>
  t.as<{ id: string }>(
    who,
    `select public.newsletter_wider_save(null, $1, $2, 'A new science centre', 'A centre opens in Gqeberha for schools.', 'https://example.org/centre', $3) as id`,
    [org, section, childSafe]
  );

describe('Wider world (NL-12 to NL-14, FR-31)', () => {
  it('is for the register and the newsletter writers, and child-safe is a writer’s mark', async () => {
    const [org] = await t.owner<{ id: string }>(
      `insert into public.fr_organisations (name, website, kind, card)
       values ('Science Trust', 'https://science.example', 'foundation_trust', 'kept') returning id`
    );
    await expect(save(EDITOR, 'news')).rejects.toThrow(/owner, communications or fundraising/);
    await expect(t.anon(`select public.newsletter_wider_list()`)).rejects.toThrow();
    const [item] = await save(FUND, 'news', false, org?.id ?? null);
    await expect(save(FUND, 'news', true)).rejects.toThrow(/child-safe/);
    await expect(save(COMMS, 'opportunities', true)).rejects.toThrow(/never go into the child/);
    await expect(save(COMMS, 'thanks', true)).rejects.toThrow(/never go into the child/);
    await save(COMMS, 'community', true);
    await expect(
      t.as(
        COMMS,
        `select public.newsletter_wider_save(null, null, 'news', 'Hi', 'Two lines.', 'http://plain.example', false)`
      )
    ).rejects.toThrow();
    await t.as(COMMS, `select public.newsletter_wider_mark($1, 'used')`, [item?.id]);
    await t.owner(
      `insert into public.fr_opportunities (organisation_id, title, deadline, status)
       values ($1, 'Robotics grants', current_date + 20, 'open'),
              ($1, 'Closed call', current_date - 1, 'open')`,
      [org?.id]
    );
    const [list] = await t.as<{
      l: {
        items: {
          section: string;
          status: string;
          organisation: string | null;
          child_safe: boolean;
        }[];
        calls: { title: string; organisation: string }[];
      };
    }>(COMMS, `select public.newsletter_wider_list() as l`);
    expect(list?.l.items.map((i) => [i.section, i.status, i.child_safe])).toEqual([
      ['community', 'queued', true],
      ['news', 'used', false]
    ]);
    expect(list?.l.items[1]?.organisation).toBe('Science Trust');
    expect(list?.l.calls).toEqual([
      expect.objectContaining({ title: 'Robotics grants', organisation: 'Science Trust' })
    ]);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'newsletter.wider%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual([
      'newsletter.wider_added',
      'newsletter.wider_added',
      'newsletter.wider_used'
    ]);
  });

  it('a child-safe item names a learners’ slot for The Build (TB-g, migration 0410)', async () => {
    const [plain] = await save(COMMS, 'news');
    const [safe] = await save(COMMS, 'news', true);
    const [event] = await save(COMMS, 'community', true);
    const slot = (who: string, id: string | undefined, s: string | null, place = '', date = '') =>
      t.as(who, `select public.newsletter_wider_slot($1, $2, $3, nullif($4, '')::date)`, [
        id,
        s,
        place,
        date
      ]);
    await expect(slot(FUND, safe?.id, 'news')).rejects.toThrow(/owner or communications/);
    await expect(slot(COMMS, plain?.id, 'news')).rejects.toThrow(/only a child-safe item/);
    await expect(slot(COMMS, safe?.id, 'cover')).rejects.toThrow(/Coming up/);
    await expect(slot(COMMS, event?.id, 'coming')).rejects.toThrow(/event's date/);
    await slot(COMMS, safe?.id, 'news', ' Gqeberha ');
    await slot(COMMS, event?.id, 'coming', 'ignored', '2027-03-14');
    await expect(t.as(FUND, `select public.newsletter_wider_learners()`)).rejects.toThrow();
    const read = async () =>
      (
        await t.as<{
          l: { slot: string; place: string | null; date: string | null; source: string }[];
        }>(COMMS, `select public.newsletter_wider_learners() as l`)
      )[0]?.l ?? [];
    expect(await read()).toEqual([
      expect.objectContaining({
        slot: 'news',
        place: 'Gqeberha',
        date: null,
        source: 'example.org'
      }),
      expect.objectContaining({ slot: 'coming', place: null, date: '2027-03-14' })
    ]);
    // No longer child-safe: the slot goes too.
    await t.as(
      COMMS,
      `select public.newsletter_wider_save($1, null, 'news', 'A new science centre', 'Two lines.', null, false)`,
      [safe?.id]
    );
    await t.as(COMMS, `select public.newsletter_wider_mark($1, 'used')`, [event?.id]);
    expect(await read()).toEqual([]);
  });
});
