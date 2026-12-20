// The Build's learners' edition (docs/specs/the-build.md TB-2, TB-3, TB-7): the limits, the
// close-up rules and every check that blocks approval.
import { describe, expect, it } from 'vitest';
import { blank, layout, linkOk, problems, type Learners, type Picture } from './issue';
import { SAMPLE } from './sample';

const at = <T>(xs: readonly T[], i: number): T => {
  const x = xs[i];
  if (x === undefined) throw new Error(`no item ${i}`);
  return x;
};

const WORLDS = new Set(['dark-tunnel', 'art-floor', 'grid-delivery', 'bump-maze']);
const PICTURES: Picture[] = [
  { slot: 'cover', bytes: 180_000, face: false, alt: 'A cardboard patrol robot at night' },
  { slot: 'robot', bytes: 90_000, face: false, alt: 'The cardboard car' },
  { slot: 'story', bytes: 30_000, face: false, alt: 'A rhino and a drone at night' }
];
const copy = (): Learners => structuredClone(SAMPLE);

describe('the learners edition checks (TB-2, TB-7)', () => {
  it('passes the sample issue, with its pictures and published worlds', () => {
    expect(problems(SAMPLE, { worlds: WORLDS, pictures: PICTURES })).toEqual([]);
  });

  it('refuses an empty issue, naming the empty slots', () => {
    const found = problems(blank());
    expect(found).toContain('Cover line: empty');
    expect(found).toContain('Mission board: four missions');
    expect(found).toContain('Quiz: three questions');
  });

  it('counts each slot against its limit', () => {
    const l = copy();
    l.cover.line = 'Robots on rhino patrol at night';
    l.news[0] = { ...at(SAMPLE.news, 0), headline: 'x'.repeat(46) };
    l.robot.articles[1] = { ...at(SAMPLE.robot.articles, 1), body: 'y'.repeat(301) };
    l.missions[0] = { ...at(SAMPLE.missions, 0), story: 'z'.repeat(151) };
    l.back.quiz[2] = { q: 'q'.repeat(56), a: 'yes' };
    expect(problems(l, { worlds: WORLDS })).toEqual([
      'Cover line: 31 characters, at most 28',
      'News 1 headline: 46 characters, at most 45',
      'Pro article: 301 characters, at most 300',
      'Mission 1 story: 151 characters, at most 150',
      'Quiz 3: 56 characters, at most 55'
    ]);
  });

  it('counts characters as a reader does', () => {
    const l = copy();
    l.cover.line = 'é'.repeat(28);
    expect(problems(l, { worlds: WORLDS })).toEqual([]);
  });

  it('allows only pages of our app as links (TB-15)', () => {
    expect(linkOk('/lessons/p1-crank-01/')).toBe(true);
    for (const bad of ['https://example.org/', '//example.org/', 'javascript:alert(1)', 'lessons/'])
      expect(linkOk(bad)).toBe(false);
    const l = copy();
    l.story.links[0] = { label: 'Read more', href: 'https://example.org/' };
    expect(problems(l, { worlds: WORLDS })).toEqual([
      "Try it 1: only a page of our app (an outside link isn't allowed)"
    ]);
  });

  it('refuses a world that is not published', () => {
    const l = copy();
    l.missions[3] = { ...at(SAMPLE.missions, 3), world: 'secret-world' };
    expect(problems(l, { worlds: WORLDS })).toEqual([
      'Mission 4: the world "secret-world" isn\'t published'
    ]);
  });

  it('refuses a learner named without each parent opting in', () => {
    const l = copy();
    const id = '11111111-2222-4333-8444-555555555555';
    l.did.items[0] = { ...at(SAMPLE.did.items, 0), learners: [id] };
    expect(problems(l, { worlds: WORLDS })).toEqual([
      "Story 1: a learner's name without each parent's opt-in"
    ]);
    expect(problems(l, { worlds: WORLDS, namesAllowed: new Set([id]) })).toEqual([]);
  });

  it('refuses a picture showing a face, a missing picture and an issue over 1.5 MB', () => {
    const face = PICTURES.map((p) => (p.slot === 'cover' ? { ...p, face: true } : p));
    expect(problems(SAMPLE, { worlds: WORLDS, pictures: face })).toEqual([
      'Picture (cover): marked as showing a face'
    ]);
    expect(problems(SAMPLE, { worlds: WORLDS, pictures: PICTURES.slice(0, 2) })).toEqual([
      'Picture: the story picture is missing'
    ]);
    const big = PICTURES.map((p) => ({ ...p, bytes: 550_000 }));
    expect(problems(SAMPLE, { worlds: WORLDS, pictures: big })).toEqual([
      'The issue is over 1.5 MB'
    ]);
  });

  it('needs Starter, Pro and Expert in order, and a short spot-the-bug program', () => {
    const l = copy();
    l.robot.articles.reverse();
    l.back.bug.code = 'a\nb\nc\nd\ne';
    expect(problems(l, { worlds: WORLDS })).toEqual([
      'Robot articles: one each for Starter, Pro and Expert',
      'Spot the bug: 5 lines, at most 4'
    ]);
  });
});

describe('closing up empty slots (TB-3)', () => {
  it('fills the news columns left then right and closes up the gaps', () => {
    const l = copy();
    l.news = l.news.slice(0, 3);
    const { newsColumns } = layout(l);
    expect(newsColumns.map((c) => c.map((n) => n.place))).toEqual([
      ['South Africa', 'Space'],
      ['Kenya']
    ]);
  });

  it('grows Meet a maker with fewer than three stories, and needs one or the other', () => {
    const l = copy();
    expect(layout(l).makerGrows).toBe(false);
    l.did.items = l.did.items.slice(0, 1);
    expect(layout(l).makerGrows).toBe(true);
    l.did.items = [];
    l.maker = null;
    expect(problems(l, { worlds: WORLDS })).toContain(
      'Page 3: needs Learners who did it or Meet a maker'
    );
  });

  it('keeps Coming up in date order with only ours when there is nothing else', () => {
    const l = copy();
    l.coming = l.coming.filter((c) => c.ours).reverse();
    expect(layout(l).coming.map((c) => c.what)).toEqual([
      'Rhino Patrol Challenge',
      'Line Follow Challenge'
    ]);
  });

  it('drops an empty winners strip', () => {
    const l = copy();
    l.winners = null;
    expect(layout(l).winners).toBeNull();
  });
});
