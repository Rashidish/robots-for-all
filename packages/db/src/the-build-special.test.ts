// The Build TB-i1 (migration 0329): a special edition (special > 0) is four pages and needs only
// its cover picture; its format must match its kind, and a monthly issue's must too.
import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE, SPECIAL_SAMPLE } from '../../thebuild/src/sample';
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
const saveLearners = (who: string, learners: unknown = SPECIAL_SAMPLE) =>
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
      `select public.newsletter_issue_save(null, '2027-02', 1, 'en', $1::jsonb, '{}'::jsonb) as id`,
      [ed('For adults')]
    )
  )[0]?.id as string;
});

describe('the special edition (TB-i1)', () => {
  it('is approved with only its cover picture', async () => {
    await saveLearners(COMMS);
    expect(await problems()).toEqual(['the cover picture']);
    await savePicture('cover');
    expect(await problems()).toEqual([]);
    await approve();
  });

  it('refuses the monthly format in a special issue', async () => {
    await saveLearners(COMMS, SAMPLE);
    await savePicture('cover');
    expect(await problems()).toEqual(['a special edition in the monthly format']);
    await expect(approve()).rejects.toThrow(/special edition in the monthly format/);
  });

  it('refuses the special format in a monthly issue', async () => {
    const monthly = (
      await t.as<{ id: string }>(
        COMMS,
        `select public.newsletter_issue_save(null, '2027-03', 0, 'en', $1::jsonb, '{}'::jsonb) as id`,
        [ed('For adults')]
      )
    )[0]?.id as string;
    issue = monthly;
    await saveLearners(COMMS);
    for (const slot of ['cover', 'robot', 'story']) await savePicture(slot);
    expect(await problems()).toEqual(['a monthly issue in the special edition format']);
  });
});
