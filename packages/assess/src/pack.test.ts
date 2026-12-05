// Policy packs and the rubric library (assessment ASM-2): every file in content/assessment-packs is
// checked here, so a bad pack fails CI; the year-mark shares come out as the CAPS tables say.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultScheme, packProblems, packSchema, slotShares, topSplit, type Pack } from './pack';
import { rubricProblems } from './rubric';

const root = new URL('../../../content/assessment-packs/', import.meta.url);
const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(path, root), 'utf8')) as unknown;
const words = new Set(
  Object.keys(
    JSON.parse(
      readFileSync(new URL('../../../content/i18n/en.json', import.meta.url), 'utf8')
    ) as Record<string, string>
  )
);
const rubricFiles = readdirSync(new URL('rubrics/', root)).filter((f) => f.endsWith('.json'));
const rubrics = new Set(rubricFiles.map((f) => f.replace(/\.json$/, '')));
const packFiles = ['foundation', 'intermediate', 'senior'].flatMap((phase) =>
  readdirSync(new URL(`${phase}/`, root))
    .filter((f) => f.endsWith('.json'))
    .map((file) => ({ phase, file }))
);
const pack = (phase: string, year = 2027): Pack => packSchema.parse(read(`${phase}/${year}.json`));
const round = (n: number) => Math.round(n * 100) / 100;

describe('the packs and rubrics in the repo', () => {
  it('has a pack for every phase, and every pack passes its checks', () => {
    expect(packFiles.map((p) => p.phase).sort()).toEqual(['foundation', 'intermediate', 'senior']);
    for (const { phase, file } of packFiles)
      expect(packProblems(read(`${phase}/${file}`), { folder: phase, file, rubrics })).toEqual([]);
  });

  it('every rubric passes its checks, with all its words in English', () => {
    expect(rubricFiles.length).toBeGreaterThanOrEqual(7);
    for (const f of rubricFiles) expect(rubricProblems(read(`rubrics/${f}`), f, words)).toEqual([]);
  });

  it('nothing is published before a person reviews it, and pending stays pending', () => {
    for (const { phase } of packFiles) {
      const p = pack(phase);
      expect(p.status).not.toBe('published');
      for (const s of p.schemes) expect(s.source.status).toBe('pending');
    }
  });
});

describe('year-mark shares (FR-P1, §2.4)', () => {
  it('Senior, 2025 revision (default): 8 tasks, SBA 60 : examination 40', () => {
    const s = defaultScheme(pack('senior'));
    expect(s?.id).toBe('caps-2025');
    if (!s) return;
    expect(topSplit(s)).toEqual({ 'School-based assessment': 60, 'End-of-year examination': 40 });
    expect(s.terms.flatMap((t) => t.slots)).toHaveLength(8);
    const shares = slotShares(s);
    expect(shares.get('t4-exam')).toBe(40);
    expect(round(shares.get('t1-test') ?? 0)).toBe(round(60 / 7));
  });

  it('Senior, 2024 edition: CASS 40 : final 60 (mini practicals 20 + examination 40)', () => {
    const s = pack('senior').schemes.find((x) => x.id === 'caps-2024');
    expect(s?.default).toBe(false);
    if (!s) return;
    expect(topSplit(s)).toEqual({ 'Continuous assessment': 40, 'Final examination component': 60 });
    const shares = slotShares(s);
    expect(round(shares.get('t4-exam') ?? 0)).toBe(40);
    expect(round(shares.get('t1-mini-practical') ?? 0)).toBe(5);
    // Each term is 10 of the 40: practical 70%, test 30%; Term 4 practical only.
    expect(round(shares.get('t1-practical') ?? 0)).toBe(7);
    expect(round(shares.get('t1-test') ?? 0)).toBe(3);
    expect(round(shares.get('t4-practical') ?? 0)).toBe(10);
  });

  it('Intermediate: 8 SBA tasks plus the end-of-year examination, 60 : 40', () => {
    const s = defaultScheme(pack('intermediate'));
    if (!s) throw new Error('no default');
    expect(topSplit(s)).toEqual({ 'School-based assessment': 60, 'End-of-year examination': 40 });
    const sba = s.terms.flatMap((t) => t.slots).filter((x) => x.id !== 't4-exam');
    expect(sba).toHaveLength(8);
    expect(sba.filter((x) => x.type === 'test' || x.id === 't2-exam')).toHaveLength(3);
  });

  it('Foundation is observation only, with Junior for Grades R–2', () => {
    const p = pack('foundation');
    expect(p.kind).toBe('observation');
    expect(p.schemes).toEqual([]);
    expect(p.observation?.junior_grades).toEqual([0, 1, 2]);
  });

  it('changing a weight changes the shares, with no code change (§14)', () => {
    const s = defaultScheme(pack('intermediate'));
    if (!s) throw new Error('no default');
    const changed = { year_mark: s.year_mark.map((p, i) => ({ ...p, weight: i === 0 ? 75 : 25 })) };
    expect(slotShares(changed).get('t4-exam')).toBe(25);
  });
});

describe('the checks catch broken packs', () => {
  const good = () => structuredClone(read('senior/2027.json')) as Pack;
  const problems = (p: unknown, folder = 'senior', file = '2027.json') =>
    packProblems(p, { folder, file, rubrics });

  it('wrong place, wrong grades, unknown rubrics, published without review', () => {
    const p = good();
    p.grades = [6, 7];
    p.rubrics = ['no-such-rubric'];
    p.status = 'published';
    expect(problems(p, 'intermediate', '2028.json')).toEqual([
      'intermediate/2028.json: phase "senior" is in the folder "intermediate"',
      'intermediate/2028.json: year 2027 is in the file "2028.json"',
      'intermediate/2028.json: grade 6 is not in the senior phase',
      'intermediate/2028.json: a published pack needs reviewed_by',
      'intermediate/2028.json: rubric "no-such-rubric" does not exist'
    ]);
  });

  it('slots that count for nothing, slots that do not exist, two defaults, gaps in the scale', () => {
    const p = good();
    const [b, a] = p.schemes as [Pack['schemes'][number], Pack['schemes'][number]];
    a.default = true;
    b.terms[0]?.slots.push({ id: 't1-extra', type: 'test', covers: [], pairs_allowed: false });
    b.year_mark.push({ weight: 1, label: 'Ghost', slot: 't3-ghost' });
    p.reporting?.levels.splice(0, 1, { level: 1, min: 0, max: 28 });
    const found = problems(p);
    expect(found).toContain('senior/2027.json: exactly one scheme is the default');
    expect(found).toContain('senior/2027.json: reporting level 2 starts at 30, not 29');
    expect(found).toContain(
      'senior/2027.json: scheme "caps-2025": the year mark uses "t3-ghost", which no term has'
    );
    expect(found).toContain(
      'senior/2027.json: scheme "caps-2025": slot "t1-extra" counts for nothing in the year mark'
    );
  });

  it('a rubric with missing words or the wrong number of levels', () => {
    const r = structuredClone(read('rubrics/coding-practical.json')) as {
      criteria: { name: string; levels: string[] }[];
    };
    r.criteria[0]?.levels.pop();
    (r.criteria[1] as { name: string }).name = 'rubric_coding_nothing';
    expect(rubricProblems(r, 'coding-practical.json', words)).toEqual([
      'rubrics/coding-practical.json: criterion rubric_coding_plan has 3 levels; a rubric has 4',
      'rubrics/coding-practical.json: the words "rubric_coding_nothing" are not in content/i18n/en.json'
    ]);
  });
});
