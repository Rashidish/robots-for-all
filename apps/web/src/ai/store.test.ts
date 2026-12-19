import { describe, expect, it } from 'vitest';
import { train, type Sample } from './model';
import {
  DEVICE,
  MAX_PROJECTS,
  MAX_SAMPLES,
  capSamples,
  clearSamples,
  forgetOwner,
  projectsOf,
  readProject,
  saveProject,
  type AiProject,
  type AiStore
} from './store';

function memory(): AiStore & { rows: Map<string, AiProject> } {
  const rows = new Map<string, AiProject>();
  return {
    rows,
    all: async () => [...rows.values()].map((p) => structuredClone(p)),
    put: async (p) => void rows.set(p.id, structuredClone(p)),
    remove: async (id) => void rows.delete(id)
  };
}

const classes = [
  { id: 'c1', name: 'wave', picture: 'HAPPY' },
  { id: 'c2', name: 'still', picture: 'ASLEEP' }
];
const samples: Sample[] = [0, 1, 2, 3, 4].flatMap((k) => [
  { classId: 'c1', features: [3 + k / 10, 0] },
  { classId: 'c2', features: [k / 10, 1] }
]);

const project = (id: string, owner: string, at: number): AiProject => ({
  id,
  owner,
  trainer: 'movement',
  classes,
  samples,
  model: null,
  at
});

describe('AI Lab storage (AI-6)', () => {
  it('keeps each learner’s projects apart on a shared phone, newest first', async () => {
    const store = memory();
    await saveProject(store, project('a', 'learner-1', 1));
    await saveProject(store, project('b', DEVICE, 2));
    await saveProject(store, project('c', 'learner-1', 3));
    expect((await projectsOf(store, 'learner-1')).map((p) => p.id)).toEqual(['c', 'a']);
    expect((await projectsOf(store, DEVICE)).map((p) => p.id)).toEqual(['b']);
    await forgetOwner(store, 'learner-1');
    expect([...store.rows.keys()]).toEqual(['b']);
  });

  it('keeps at most MAX_PROJECTS per learner, dropping the oldest', async () => {
    const store = memory();
    for (let i = 0; i <= MAX_PROJECTS; i++) await saveProject(store, project(`p${i}`, DEVICE, i));
    const mine = await projectsOf(store, DEVICE);
    expect(mine).toHaveLength(MAX_PROJECTS);
    expect(mine.some((p) => p.id === 'p0')).toBe(false);
  });

  it('keeps the newest MAX_SAMPLES samples of each class', () => {
    const many = Array.from({ length: MAX_SAMPLES + 3 }, (_, i) => ({
      classId: 'c1',
      features: [i]
    }));
    const kept = capSamples([...many, { classId: 'c2', features: [0] }]);
    expect(kept.filter((s) => s.classId === 'c1')).toHaveLength(MAX_SAMPLES);
    expect(kept[0]?.features[0]).toBe(3);
    expect(kept.at(-1)?.classId).toBe('c2');
  });

  it('clear my samples keeps the model', async () => {
    const store = memory();
    const p = { ...project('a', DEVICE, 1), model: train('movement', classes, samples) };
    await saveProject(store, p);
    const cleared = await clearSamples(store, p, 2);
    expect(cleared.samples).toEqual([]);
    const [back] = await projectsOf(store, DEVICE);
    expect(back?.samples).toEqual([]);
    expect(back?.model).toEqual(p.model);
  });

  it('reads back only real projects', () => {
    expect(readProject(project('a', DEVICE, 1))).not.toBeNull();
    expect(readProject({ ...project('a', DEVICE, 1), trainer: 'faces' })).toBeNull();
    expect(readProject({ ...project('a', DEVICE, 1), model: { format: 'x' } })).toBeNull();
    const bad = readProject({
      ...project('a', DEVICE, 1),
      samples: [...samples, { classId: 'c1', features: ['x'] }]
    });
    expect(bad?.samples).toHaveLength(samples.length);
  });
});
