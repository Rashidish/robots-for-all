// The Build TB-b (migration 0326): the learners' edition and its pictures, and the checks that
// refuse approval whoever asks (TB-7): a link off our app, a learner named before each parent's
// opt-in, a picture showing a face, missing pictures and an issue over 1.5 MB.
import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE } from '../../thebuild/src/sample';
import { TestDb } from './test-db';

const ROOT = '00000000-0000-4000-8000-000000000001';
const OWNER = '00000000-0000-4000-8000-000000000002';
const COMMS = '00000000-0000-4000-8000-000000000003';
const PARENT = '00000000-0000-4000-8000-000000000004';
let t: TestDb;
let issue: string;

const ed = (title: string) => JSON.stringify({ title, blocks: [{ type: 'text', text: 'Hi' }] });
// A tiny valid JPEG-shaped data URL; size is what matters here.
const picture = (kb = 1) =>
  `data:image/jpeg;base64,${'A'.repeat(Math.ceil((kb * 1024 * 4) / 3 / 4) * 4)}`;
const saveLearners = (who: string, learners: unknown = SAMPLE) =>
  t.as(who, `select public.newsletter_learners_save($1, 'en', $2::jsonb)`, [
    issue,
    JSON.stringify(learners)
  ]);
const savePicture = (slot: string, face = false, kb = 1) =>
  t.as(COMMS, `select public.newsletter_picture_save($1, $2, $3, $4, 'A cardboard robot')`, [
    issue,
    slot,
    picture(kb),
    face
  ]);
const allPictures = async () => {
  for (const slot of ['cover', 'robot', 'story']) await savePicture(slot);
};
const approve = () => t.as(OWNER, `select public.newsletter_issue_publish($1)`, [issue]);
const problems = () =>
  t
    .as<{ r: { problems: string[] } }>(COMMS, `select public.newsletter_learners_read($1) as r`, [
      issue
    ])
    .then((x) => x[0]?.r.problems);

beforeEach(async () => {
  t = await TestDb.create({
    [ROOT]: 'root@example.org',
    [OWNER]: 'owner@example.org',
    [COMMS]: 'comms@example.org',
    [PARENT]: 'parent@example.org'
  });
  await t.service(`select public.bootstrap_super_admin($1)`, [ROOT]);
  await t.as(ROOT, `select public.grant_role($1, 'owner')`, [OWNER]);
  await t.as(ROOT, `select public.grant_role($1, 'communications')`, [COMMS]);
  issue = (
    await t.as<{ id: string }>(
      COMMS,
      `select public.newsletter_issue_save(null, '2027-02', 0, 'en', $1::jsonb, '{}'::jsonb) as id`,
      [ed('For adults')]
    )
  )[0]?.id as string;
});

describe('the learners edition (TB-b)', () => {
  it('is written by the owner or communications only, and goes back to draft', async () => {
    await expect(saveLearners(PARENT)).rejects.toThrow(/owner or communications/);
    await saveLearners(COMMS);
    const [row] = await t.owner<{ status: string; en: string }>(
      `select status, learners -> 'en' -> 'cover' ->> 'line' as en from public.newsletter_issues where id = $1`,
      [issue]
    );
    expect(row).toEqual({ status: 'draft', en: 'Robots on rhino patrol' });
  });

  it('is approved by someone else once it is safe, in place of the child edition', async () => {
    await saveLearners(COMMS);
    await allPictures();
    expect(await problems()).toEqual([]);
    await approve();
    const [row] = await t.owner<{ status: string }>(
      `select status from public.newsletter_issues where id = $1`,
      [issue]
    );
    expect(row?.status).toBe('published');
  });

  it('refuses approval with a link off our app', async () => {
    const l = structuredClone(SAMPLE);
    l.story.links[0] = { label: 'Read more', href: 'https://example.org/' };
    await saveLearners(COMMS, l);
    await allPictures();
    expect(await problems()).toEqual(['a link off our app']);
    await expect(approve()).rejects.toThrow(/a link off our app/);
    l.story.links[0] = { label: 'Read more', href: '//example.org/' };
    await saveLearners(COMMS, l);
    await expect(approve()).rejects.toThrow(/a link off our app/);
  });

  it('refuses approval with a learner named (first names wait for each parent, TB-f)', async () => {
    const l = structuredClone(SAMPLE);
    for (const d of l.did.items.slice(0, 1)) d.learners = ['11111111-2222-4333-8444-555555555555'];
    await saveLearners(COMMS, l);
    await allPictures();
    await expect(approve()).rejects.toThrow(/without each parent's opt-in/);
  });

  it('refuses a picture showing a face, missing pictures and an issue over 1.5 MB', async () => {
    await saveLearners(COMMS);
    await savePicture('cover');
    expect(await problems()).toEqual(['the cover, robot and story pictures']);
    await savePicture('robot', true);
    await savePicture('story');
    await expect(approve()).rejects.toThrow(/showing a face/);
    await savePicture('robot', false, 580);
    await savePicture('story', false, 580);
    await savePicture('maker', false, 580);
    await expect(approve()).rejects.toThrow(/over 1.5 MB/);
    await t.as(COMMS, `select public.newsletter_picture_delete($1, 'maker')`, [issue]);
    await approve();
  });

  it('keeps pictures to images under 600 KB, with a description and a face mark', async () => {
    await expect(savePicture('cover', false, 700)).rejects.toThrow();
    await expect(
      t.as(COMMS, `select public.newsletter_picture_save($1, 'cover', $2, false, 'Robot')`, [
        issue,
        'data:text/html;base64,PGgxPg=='
      ])
    ).rejects.toThrow();
    await expect(
      t.as(COMMS, `select public.newsletter_picture_save($1, 'cover', $2, null, 'Robot')`, [
        issue,
        picture()
      ])
    ).rejects.toThrow(/face/);
    const audit = await t.owner<{ action: string }>(
      `select action from public.audit_log where action like 'newsletter.%' order by id`
    );
    expect(audit.map((a) => a.action)).toEqual(['newsletter.save']);
  });
  it('gives each picked world the winner of its latest confirmed public competition', async () => {
    const comp = (name: string, world: string, vis: string, code: string, confirmed: string) =>
      t
        .owner<{ id: string }>(
          `insert into public.competitions (official, organisation_id, name, format, world_id,
             brackets, opens_at, closes_at, entry, visibility, invite_code, status,
             results_confirmed_at)
           values (true, null, $1, 'sim_challenge', $2, array['4-6'], now() - interval '9 days',
             now() - interval '1 day', 'open', $3, $4, 'open', ${confirmed}) returning id`,
          [name, world, vis, code]
        )
        .then((r) => r[0]?.id ?? '');
    const old = await comp(
      'Old Run',
      'dark-tunnel',
      'public',
      'BCDFGHJK',
      "now() - interval '5 days'"
    );
    const id = await comp('Tunnel Dash', 'dark-tunnel', 'public', 'MNPQRSTV', 'now()');
    for (const c of [old, id])
      await t.owner(
        `insert into public.competition_entries (competition_id, user_id, world_id, saved_at,
           program_hash, program, status, time_ms, score, report)
         values ($1, $2, 'dark-tunnel', now(), 'abc', 'print(1)', 'done', 12340, 50, '{}')`,
        [c, PARENT]
      );
    await expect(
      t.as(PARENT, `select public.newsletter_world_records(array['dark-tunnel'])`)
    ).rejects.toThrow(/owner or communications/);
    const [row] = await t.as<{
      r: { world: string; competition: string; team: null; time_ms: number }[];
    }>(
      COMMS,
      `select public.newsletter_world_records(array['dark-tunnel', 'art-floor', 'nowhere']) as r`
    );
    expect(row?.r.map((x) => [x.world, x.competition, x.team, x.time_ms])).toEqual([
      ['dark-tunnel', 'Tunnel Dash', null, 12340]
    ]);
  });
});
