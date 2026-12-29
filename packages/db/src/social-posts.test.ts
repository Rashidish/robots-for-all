// Social posts SOC-a (migration 0571; docs/specs/social-posts.md SOC-1 to SOC-8, SOC-14, SOC-15):
// every draft from a source (acceptance 1), no AI call while social_ai is off (acceptance 2), and
// a post naming a price, an unapproved partner, a planned feature as available or the founder's
// employer fails its checks and can't be approved (acceptance 3).
import { beforeEach, describe, expect, it } from 'vitest';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const FUND = '00000000-0000-4000-8000-000000000021';
const COMMS = '00000000-0000-4000-8000-000000000003';
let t: TestDb;

interface Saved {
  id: string;
  status: 'ready' | 'failed' | 'approved';
  checks: { check: string; text: string }[];
}
interface Batch {
  week: string;
  ideas: {
    id: string;
    account: string;
    source_title: string;
    source_text: string;
    drafts: (Saved & { platform: string; post_at: string | null; voice_version: number })[];
    missing: string[];
  }[];
}

const one = async <T>(who: string, sql: string, args: unknown[] = []): Promise<T> => {
  const rows = await t.as<{ r: T }>(who, sql, args);
  return rows[0]?.r as T;
};
const idea = (who: string, kind: string, ref: string, account = 'company', given = '') =>
  one<string>(who, `select public.soc_idea_create($1, $2, $3, $4) r`, [kind, ref, given, account]);
const save = (
  who: string,
  ideaId: string,
  platform: string,
  media: string,
  body: string,
  tags: string[] = []
) =>
  one<Saved>(
    who,
    `select public.soc_draft_save(null, $1, $2, $3, $4, $5, true, false, 'social-v1') r`,
    [ideaId, platform, media, body, tags]
  );
const batch = (who: string) => one<Batch>(who, `select public.soc_batch(null) r`);
const kept = async (name: string) => {
  const id = await one<string>(FUND, `select public.fr_add_card($1, null, 'Found', $2) r`, [
    name,
    `https://news.example.org/${name.length}`
  ]);
  await t.as(FUND, `select public.fr_save_organisation($1, $2)`, [
    id,
    JSON.stringify({ name, kind: 'foundation_trust' })
  ]);
  await t.as(FUND, `select public.fr_decide($1, 'keep', null, null)`, [id]);
  return id;
};
const kinds = (s: Saved) => s.checks.map((c) => c.check);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [FUND]: 'fund@example.org',
    [COMMS]: 'comms@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'fundraising')`, [FUND]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  await t.as(OWNER, `select public.helper_settings_update('{"enabled": true}'::jsonb)`);
  await t.as(
    FUND,
    `select public.fr_save_fact('clubs_first_term', 'Clubs in the first term', 'Clubs built a waving rhino from one cereal box in their first week.')`
  );
});

describe('sources (SOC-1, acceptance 1)', () => {
  it('makes no idea, so no draft, without a source the growth engine holds', async () => {
    await expect(idea(COMMS, 'fact', 'no_such_fact')).rejects.toThrow(/no source, no draft/);
    await expect(idea(COMMS, 'impact', 'learners_enrolled')).rejects.toThrow(/no source/);
    await expect(idea(COMMS, 'lesson', 'p1-crank-01')).rejects.toThrow(/no source/);
    await expect(idea(COMMS, 'brief', 'not-a-uuid')).rejects.toThrow(/no source/);
    await expect(
      t.as(
        COMMS,
        `select public.soc_draft_save(null, null, 'linkedin_company', 'picture', 'Hello', '{}', false, false, null)`
      )
    ).rejects.toThrow(/no source, no draft/);
    expect(await t.owner(`select 1 from public.soc_ideas`)).toHaveLength(0);
  });

  it('takes an owner note only once the owner checked it; the source shows on every draft', async () => {
    const note = await one<string>(
      OWNER,
      `select public.soc_note_save(null, 'Teachers in a workshop built cranes from cardboard today.') r`
    );
    await expect(idea(OWNER, 'note', note)).rejects.toThrow(/no source/);
    await expect(t.as(COMMS, `select public.soc_note_check($1)`, [note])).rejects.toThrow(/owner/);
    await t.as(OWNER, `select public.soc_note_check($1)`, [note]);
    const id = await idea(OWNER, 'note', note);
    await save(
      OWNER,
      id,
      'linkedin_company',
      'picture',
      'Teachers built cranes from cardboard today. robotsforall.org.za'
    );
    const b = await batch(OWNER);
    expect(b.ideas[0]?.source_text).toContain('Teachers in a workshop built cranes');
    expect(b.ideas[0]?.source_title).toMatch(/owner's note/);
    expect(b.ideas[0]?.drafts[0]?.status).toBe('ready');
    // Notes are the owner's only: communications never see them.
    const sources = await one<{ notes: unknown[] }>(COMMS, `select public.soc_sources() r`);
    expect(sources.notes).toEqual([]);
  });

  it('takes a facts-library entry and a published lesson the back office gives', async () => {
    const f = await idea(COMMS, 'fact', 'clubs_first_term');
    const l = await idea(COMMS, 'lesson', 'p1-crank-01', 'company', 'Crank-powered waving rhino');
    const b = await batch(COMMS);
    expect(b.ideas.map((i) => i.id)).toEqual([f, l]);
    expect(b.ideas[1]?.source_title).toBe('Published lesson: p1-crank-01');
    // Cut once per platform: the company platforms that are on.
    expect(b.ideas[0]?.missing).toEqual([
      'linkedin_company',
      'instagram',
      'tiktok',
      'youtube_shorts',
      'whatsapp_channel'
    ]);
    const audit = await t.owner<{ n: number }>(
      `select count(*)::int n from public.audit_log where action = 'social.idea'`
    );
    expect(audit[0]?.n).toBe(2);
  });
});

describe('the drafting switch (acceptance 2)', () => {
  it('says off while social_ai is off and counts nothing', async () => {
    const id = await idea(COMMS, 'fact', 'clubs_first_term');
    expect(await one(COMMS, `select public.soc_take($1, false) r`, [id])).toEqual({
      reason: 'off'
    });
    expect(await t.owner(`select 1 from public.ge_month`)).toHaveLength(0);
  });

  it('with the switch on gives the source, the platforms and the voice, never the block list', async () => {
    await t.as(OWNER, `select public.ge_switch_set('social_ai', true)`);
    await t.as(OWNER, `select public.soc_settings_save(0, '16:00', $1, $2)`, [
      ['Acme Bank Group'],
      ['banking']
    ]);
    const id = await idea(OWNER, 'fact', 'clubs_first_term', 'founder');
    const got = await one<{ reason: null; inputs: { platforms: { platform: string }[] } }>(
      OWNER,
      `select public.soc_take($1, false) r`,
      [id]
    );
    expect(got.reason).toBeNull();
    expect(got.inputs.platforms.map((p) => p.platform)).toEqual(['linkedin_founder']);
    const text = JSON.stringify(got);
    expect(text).toContain('waving rhino');
    expect(text).toContain('game-changer');
    expect(text).not.toContain('Acme Bank');
    // Revising: only failed drafts not yet revised.
    expect(
      (await one<{ reason: string }>(OWNER, `select public.soc_take($1, true) r`, [id])).reason
    ).toBe('done');
  });
});

describe('the checks (SOC-2, SOC-4, SOC-14, acceptance 3)', () => {
  it('fails a price, an unapproved partner and a planned feature said as available, and refuses approval', async () => {
    const acme = await kept('Acme Trust');
    const id = await idea(COMMS, 'fact', 'clubs_first_term');
    const price = await save(
      COMMS,
      id,
      'linkedin_company',
      'picture',
      'A kit is only R350. robotsforall.org.za'
    );
    expect(price.status).toBe('failed');
    expect(price.checks.map((c) => c.text).join()).toMatch(/price/);
    const partner = await save(
      COMMS,
      id,
      'instagram',
      'carousel',
      'Thanks to Acme Trust for the cardboard. robotsforall.org.za'
    );
    expect(partner.checks.map((c) => c.text).join()).toMatch(/Acme Trust is named without/);
    const planned = await save(
      COMMS,
      id,
      'tiktok',
      'video_script',
      'Join our live help sessions every Friday. robotsforall.org.za'
    );
    expect(planned.checks.map((c) => c.text).join()).toMatch(/live help sessions/);

    for (const s of [price, partner, planned]) {
      await t.as(OWNER, `select public.soc_draft_approve($1)`, [s.id]);
    }
    const statuses = await t.owner<{ status: string }>(
      `select status from public.soc_drafts order by created_at`
    );
    expect(statuses.map((s) => s.status)).toEqual(['failed', 'failed', 'failed']);

    // With the partner's social permission (not only may_name) the same text passes.
    await t.as(FUND, `select public.fr_set_may_name($1, true)`, [acme]);
    await t.as(OWNER, `select public.soc_draft_approve($1)`, [partner.id]);
    expect(
      (
        await t.owner<{ status: string }>(`select status from public.soc_drafts where id = $1`, [
          partner.id
        ])
      )[0]?.status
    ).toBe('failed');
    await t.as(FUND, `select public.fr_set_may_post($1, true)`, [acme]);
    await t.as(OWNER, `select public.soc_draft_approve($1)`, [partner.id]);
    expect(
      (
        await t.owner<{ status: string }>(`select status from public.soc_drafts where id = $1`, [
          partner.id
        ])
      )[0]?.status
    ).toBe('approved');
    await expect(t.as(COMMS, `select public.soc_draft_approve($1)`, [planned.id])).rejects.toThrow(
      /owner/
    );
  });

  it('blocks the founder’s employer and work topics on founder posts only', async () => {
    await t.as(OWNER, `select public.soc_settings_save(0, '16:00', $1, $2)`, [
      ['Acme Bank Group'],
      ['banking']
    ]);
    const mine = await idea(OWNER, 'fact', 'clubs_first_term', 'founder');
    const named = await save(
      OWNER,
      mine,
      'linkedin_founder',
      'text',
      'At Acme Bank Group we think about this too.'
    );
    expect(kinds(named)).toEqual(['employer']);
    await expect(idea(COMMS, 'fact', 'clubs_first_term', 'founder')).rejects.toThrow(/founder/);
    const s = await one<{ founder_block_names: unknown }>(
      COMMS,
      `select public.soc_settings_read() r`
    );
    expect(s.founder_block_names).toBeNull();
    // A company post may say "banking" (not the founder's hat); the employer name is still his.
    const co = await idea(COMMS, 'fact', 'clubs_first_term');
    const ok = await save(
      COMMS,
      co,
      'linkedin_company',
      'picture',
      'Banking on cardboard: clubs built a waving rhino in week one. robotsforall.org.za'
    );
    expect(ok.status).toBe('ready');
  });

  it('fails invented numbers, rankings, the trademark, micro:bit spelling, banned words and format', async () => {
    const id = await idea(COMMS, 'fact', 'clubs_first_term');
    const r = await save(
      COMMS,
      id,
      'instagram',
      'video_script',
      'A game-changer: 4500 kids, the top learners, built LEGO robots with a Microbit.',
      ['robots', 'stem', 'cardboard', 'sa']
    );
    const text = r.checks.map((c) => c.text).join('\n');
    expect(text).toMatch(/4500 is not from/);
    expect(text).toMatch(/ranking/);
    expect(text).toMatch(/brick-system compatible/);
    expect(text).toMatch(/micro:bit/);
    expect(text).toMatch(/game-changer/);
    expect(text).toMatch(/4 hashtags/);
    expect(text).toMatch(/robotsforall\.org\.za/);
    await expect(save(COMMS, id, 'tiktok', 'carousel', 'Hi')).rejects.toThrow(/media type/);
    await expect(save(COMMS, id, 'facebook', 'picture', 'Hi')).rejects.toThrow(/off/);
    await expect(save(COMMS, id, 'instagram', 'carousel', 'Again')).rejects.toThrow();
  });

  it('a person’s edit is checked again and records the voice version', async () => {
    const id = await idea(COMMS, 'fact', 'clubs_first_term');
    const bad = await save(
      COMMS,
      id,
      'whatsapp_channel',
      'text',
      'Clubs built a rhino in week one.'
    );
    expect(bad.status).toBe('failed');
    await t.as(
      OWNER,
      `select public.soc_voice_save('Warm and plain, never hype at all.', '{}', $1, '{}')`,
      [['awesome']]
    );
    const fixed = await one<Saved>(
      COMMS,
      `select public.soc_draft_save($1, null, null, null, $2, '{}', false, false, null) r`,
      [bad.id, 'Clubs built a waving rhino in week one: robotsforall.org.za']
    );
    expect(fixed.status).toBe('ready');
    const again = await one<Saved>(
      COMMS,
      `select public.soc_draft_save($1, null, null, null, $2, '{}', false, false, null) r`,
      [bad.id, 'An awesome week: robotsforall.org.za']
    );
    expect(kinds(again)).toEqual(['voice']);
    const b = await batch(COMMS);
    expect(b.ideas[0]?.drafts[0]?.voice_version).toBe(2);
    await expect(
      t.as(COMMS, `select public.soc_voice_save('Warm and plain, never hype.', '{}', '{}', '{}')`)
    ).rejects.toThrow(/owner/);
  });
});

describe('the rhythm and the weekly batch (SOC-7, SOC-16)', () => {
  it('places posts on the platform’s days and times, skips quiet days and stops at the week’s rhythm', async () => {
    const week = (await one<{ week: string }>(COMMS, `select public.soc_settings_read() r`)).week;
    // LinkedIn (company) starts at 3 a week, Tuesday to Thursday at 08:00.
    const wed = await one<string>(COMMS, `select ($1::date + 2)::text r`, [week]);
    await t.as(OWNER, `select public.soc_quiet_set($1, 'Exams')`, [wed]);
    const at: (string | null)[] = [];
    for (let n = 0; n < 4; n++) {
      const id = await idea(COMMS, 'fact', 'clubs_first_term');
      await save(
        COMMS,
        id,
        'linkedin_company',
        'picture',
        `Clubs built a rhino. robotsforall.org.za`
      );
      const rows = await t.owner<{ at: string | null }>(
        `select to_char(post_at at time zone 'Africa/Johannesburg', 'YYYY-MM-DD HH24:MI') at
           from public.soc_drafts d join public.soc_ideas i on i.id = d.idea_id
          where i.id = $1`,
        [id]
      );
      at.push(rows[0]?.at ?? null);
    }
    const day = (n: number) =>
      new Date(Date.parse(`${week}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    expect(at).toEqual([`${day(1)} 08:00`, `${day(3)} 08:00`, null, null]);
  });
});
