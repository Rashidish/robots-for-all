// Growth engine GE-b2 (migration 0481): after an event closes with public, confirmed results, a
// thank-you and results summary and a news item are drafted for a person to approve and send.
// Places appear as the results show them (a nickname or team, never an adult's name or a school);
// the AI's inputs for a follow-up carry no places.
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const FUND = '00000000-0000-4000-8000-000000000021';
const A = '00000000-0000-4000-8000-000000000031';
const B = '00000000-0000-4000-8000-000000000032';
let t: TestDb;

interface Draft {
  kind: string;
  title: string;
  body: string;
  flags: unknown[];
  status: string;
  competition: string | null;
  competition_id: string | null;
}
const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const draft = (who: string, id: string) => one<Draft>(who, `select public.ge_draft($1) r`, [id]);

async function competition(
  name: string,
  o: { hidden?: boolean; confirmed?: boolean; closed?: boolean; code: string }
) {
  const [row] = await t.owner<{ id: string }>(
    `insert into public.competitions (official, organisation_id, name, format, world_id, brackets,
       opens_at, closes_at, entry, visibility, invite_code, status, results_confirmed_at)
     values ($1, null, $2, 'sim_challenge', 'rhino-patrol', array['4-6'],
       now() - interval '20 days', now() + $3::interval, 'open', $4, $5, 'open',
       ${o.confirmed === false ? 'null' : 'now()'})
     returning id`,
    [true, name, o.closed === false ? '5 days' : '-1 day', 'public', o.code]
  );
  if (o.hidden)
    await t.owner(`update public.competitions set hidden_at = now() where id = $1`, [row?.id]);
  return row?.id ?? '';
}

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [FUND]: 'fund@example.org',
    [A]: 'a@example.org',
    [B]: 'b@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
});

describe('event follow-ups (GE-8)', () => {
  it('drafts a thank-you and a news item for a closed event, places without adults’ names', async () => {
    const id = await competition('Rhino Run', { code: 'BCDFGHJK' });
    for (const [who, score] of [
      [A, 40],
      [B, 30]
    ] as const)
      await t.owner(
        `insert into public.competition_entries (competition_id, user_id, world_id, saved_at,
           program_hash, program, status, time_ms, score, report)
         values ($1, $2, 'rhino-patrol', now(), 'abc', 'print(1)', 'done', 10000, $3, '{}')`,
        [id, who, score]
      );
    await competition('Still Open Cup', { code: 'MNPQRSTV', closed: false });
    await competition('Waiting Cup', { code: 'MNPQRSTW', confirmed: false });
    await competition('Hidden Cup', { code: 'MNPQRSTX', hidden: true });

    const ready = await one<{ name: string; drafts: number }[]>(
      COMMS,
      `select public.ge_events_closed() r`
    );
    expect(ready.map((e) => e.name)).toEqual(['Rhino Run']);

    const made = await one<{ thanks: string; news: string }>(
      COMMS,
      `select public.ge_event_followup($1) r`,
      [id]
    );
    const thanks = await draft(COMMS, made.thanks);
    const news = await draft(COMMS, made.news);
    expect(thanks.kind).toBe('event_followup');
    expect(news.kind).toBe('newsletter');
    expect(thanks.competition).toBe('Rhino Run');
    expect(thanks.body).toContain('Place 1 (adults): an entrant');
    expect(thanks.body).toContain('Place 2 (adults): an entrant');
    expect(thanks.body).not.toMatch(/@example\.org/);
    expect(news.body).toContain('Congratulations to:');
    // Dates and places are sourced, so the claims check has nothing to flag.
    expect(thanks.flags).toEqual([]);
    expect(news.flags).toEqual([]);
    expect(thanks.status).toBe('draft');
    expect(
      (await one<{ drafts: number }[]>(COMMS, `select public.ge_events_closed() r`))[0]?.drafts
    ).toBe(2);
  });

  it('is refused for an event not closed, not confirmed or hidden, and for fundraising', async () => {
    for (const [name, o] of [
      ['Still Open Cup', { code: 'MNPQRSTV', closed: false }],
      ['Waiting Cup', { code: 'MNPQRSTW', confirmed: false }],
      ['Hidden Cup', { code: 'MNPQRSTX', hidden: true }]
    ] as const) {
      const id = await competition(name, o);
      await expect(t.as(COMMS, `select public.ge_event_followup($1)`, [id])).rejects.toThrow(
        /closed event with public, confirmed results/
      );
    }
    const id = await competition('Rhino Run', { code: 'BCDFGHJK' });
    await expect(t.as(FUND, `select public.ge_event_followup($1)`, [id])).rejects.toThrow(/role/);
  });

  it('gives the AI the event without places, and links its draft to the event', async () => {
    const id = await competition('Rhino Run', { code: 'BCDFGHJK' });
    await t.as(OWNER, `select public.helper_settings_update('{"enabled": true}'::jsonb)`);
    await t.as(OWNER, `select public.ge_switch_set('newsletter_ai', true)`);
    const taken = await one<{
      competition: string;
      inputs: { event: Record<string, unknown>; month?: unknown };
    }>(COMMS, `select public.ge_draft_take('event_followup', $1) r`, [id]);
    expect(taken.competition).toBe(id);
    expect(taken.inputs.event['name']).toBe('Rhino Run');
    expect(Object.keys(taken.inputs.event).sort()).toEqual([
      'closed',
      'format',
      'name',
      'official',
      'opened'
    ]);
    expect(taken.inputs.month).toBeUndefined();
    const saved = await one<string>(
      COMMS,
      `select public.ge_draft_save(null, 'event_followup', 'Thank you', 'Thank you for Rhino Run.', null, '[]'::jsonb, true) r`
    );
    await t.as(COMMS, `select public.ge_draft_event($1, $2)`, [saved, id]);
    expect((await draft(COMMS, saved)).competition_id).toBe(id);
    await expect(t.as(OWNER, `select public.ge_draft_event($1, $2)`, [saved, id])).rejects.toThrow(
      /no such follow-up/
    );
    const waiting = await competition('Waiting Cup', { code: 'MNPQRSTW', confirmed: false });
    await expect(
      t.as(COMMS, `select public.ge_draft_take('event_followup', $1)`, [waiting])
    ).rejects.toThrow(/closed event/);
  });
});
