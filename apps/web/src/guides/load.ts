// How-to guides (guides spec GD-2): content/guides/<tool>/<id>.json, checked when the site is
// built. Every step must point at a control the tool really has (its `data-guide` id), so
// renaming a control without its guide fails the build. Guides are reviewed like lessons (in the
// back office, GD-a2): the live site shows only published ones that are not withdrawn (id
// "<tool>-<file>" in content/site/withdrawn.json); the drafts preview shows them all.
import words from '../../../../content/i18n/en.json';
import { isOff } from '../withdrawn';
import {
  type GuideFile,
  guideControls,
  guideProblems,
  type PageGuide
} from '../../../../packages/ui/src/guide';

const files = import.meta.glob<unknown>('../../../../content/guides/*/*.json', {
  eager: true,
  import: 'default'
});

/** Each tool's source files (read for their `data-guide` ids) and what it reports (`done_when`). */
const TOOLS: Record<string, { sources: Record<string, string>; events: string[] }> = {
  lab: {
    sources: import.meta.glob<string>(
      [
        '../components/CircuitLab.svelte',
        '../components/LabLibrary.svelte',
        '../components/LabMicrobit.svelte',
        '../components/LabSerial.svelte',
        '../components/GuideHelp.svelte'
      ],
      { eager: true, query: '?raw', import: 'default' }
    ),
    events: ['part', 'wire']
  },
  // The simulator on /code/ (GD-14, GD-d1).
  sim: {
    sources: import.meta.glob<string>(
      [
        '../components/Simulator.svelte',
        '../components/SimSensors.svelte',
        '../components/GuideHelp.svelte'
      ],
      { eager: true, query: '?raw', import: 'default' }
    ),
    events: []
  },
  // The code editor on /code/ (GD-14, GD-d2).
  code: {
    sources: import.meta.glob<string>(
      ['../components/CodeEditor.svelte', '../components/GuideHelp.svelte'],
      { eager: true, query: '?raw', import: 'default' }
    ),
    events: []
  },
  // Try it on Machines topics and lessons (GD-14, GD-d3).
  tryit: {
    sources: import.meta.glob<string>(
      ['../components/TryIt.svelte', '../components/GuideHelp.svelte'],
      { eager: true, query: '?raw', import: 'default' }
    ),
    events: []
  },
  // The event builder on /competitions/ (GD-14, GD-d4b).
  event: {
    sources: import.meta.glob<string>(
      ['../components/Competitions.svelte', '../components/GuideHelp.svelte'],
      { eager: true, query: '?raw', import: 'default' }
    ),
    events: []
  },
  // The teacher's class tools on /account/ (GD-14, GD-d4a).
  class: {
    sources: import.meta.glob<string>(
      [
        '../components/Organisations.svelte',
        '../components/ClassProgress.svelte',
        '../components/ClassHandIns.svelte',
        '../components/ClassSignIn.svelte',
        '../components/ClassRooms.svelte',
        '../components/ClassJuniorLanding.svelte',
        '../components/ClassModules.svelte',
        '../components/GuideHelp.svelte'
      ],
      { eager: true, query: '?raw', import: 'default' }
    ),
    events: []
  },
  // Junior's picture blocks on /junior/code/ (GD-6, GD-c5): picture-only, words read aloud.
  junior: {
    sources: import.meta.glob<string>(
      ['../components/Junior.svelte', '../components/JuniorGuide.svelte'],
      { eager: true, query: '?raw', import: 'default' }
    ),
    events: []
  },
  // The lab on a Junior lesson (GD-8, GD-b3b): the lab's controls, shown with Junior's picture
  // guide (a finger and a ring, no words on screen; the words are read aloud).
  labjunior: {
    sources: import.meta.glob<string>(
      ['../components/CircuitLab.svelte', '../components/JuniorGuide.svelte'],
      { eager: true, query: '?raw', import: 'default' }
    ),
    events: []
  },
  // The back office (GD-14, GD-d4c): read on its How do I…? page (apps/admin/src/pages/help.astro),
  // so its controls are the data-guide ids in the back office's pages. Never on the public site.
  admin: {
    sources: import.meta.glob<string>('../../../admin/src/pages/**/*.astro', {
      eager: true,
      query: '?raw',
      import: 'default'
    }),
    events: []
  }
};

export const GUIDE_TOOLS = Object.keys(TOOLS);

/** A guide's id in the back office and the withdrawn list: "<tool>-<file>", e.g. lab-add-part. */
export const guideId = (tool: string, file: string): string => `${tool}-${file}`;

const FIELDS = ['kind', 'title', 'stage', 'done_when', 'steps', 'hint', 'status', 'reviewed_by'];
const STATUSES = ['draft', 'in_review', 'published'];

export interface StoredGuide extends GuideFile {
  status: 'draft' | 'in_review' | 'published';
  reviewed_by: string | null;
}

function shapeProblems(spec: unknown): string[] {
  if (typeof spec !== 'object' || spec === null || Array.isArray(spec))
    return ['must be an object'];
  const s = spec as Record<string, unknown>;
  const out = Object.keys(s)
    .filter((k) => !FIELDS.includes(k))
    .map((k) => `${k} is not a field`);
  if (s['kind'] !== 'tour' && s['kind'] !== 'task') out.push('kind is tour or task');
  if (typeof s['title'] !== 'string') out.push('title is a word key');
  if (!STATUSES.includes(String(s['status']))) out.push('status is draft, in_review or published');
  const by = s['reviewed_by'];
  if (by !== null && (typeof by !== 'string' || !by.trim()))
    out.push("reviewed_by is null or the reviewer's name");
  else if (s['status'] === 'published' && by === null)
    out.push('a published guide names its reviewer');
  const steps = s['steps'];
  if (
    !Array.isArray(steps) ||
    !steps.every(
      (step: unknown) =>
        typeof step === 'object' &&
        step !== null &&
        typeof (step as Record<string, unknown>)['control'] === 'string' &&
        typeof (step as Record<string, unknown>)['say'] === 'string' &&
        Object.keys(step).length === 2
    )
  )
    out.push('steps is a list of { control, say }');
  const hint = s['hint'];
  if (
    hint !== undefined &&
    (typeof hint !== 'object' ||
      hint === null ||
      typeof (hint as Record<string, unknown>)['at'] !== 'string' ||
      typeof (hint as Record<string, unknown>)['say'] !== 'string' ||
      Object.keys(hint).length !== 2)
  )
    out.push('hint is { at, say }');
  return out;
}

const parse = (path: string) => {
  const [tool = '', name = ''] = path.split('/').slice(-2);
  return { tool, id: name.replace(/\.json$/, '') };
};

/** Every problem in every guide, for the build (GD-2). */
export function guidesProblems(): string[] {
  const tours = new Map<string, number>();
  // One hint per panel (GD-5): a panel's ? opens one walkthrough.
  const hints = new Map<string, string>();
  const out = Object.entries(files).flatMap(([path, spec]) => {
    const { tool, id } = parse(path);
    const name = `content/guides/${tool}/${id}.json`;
    const def = TOOLS[tool];
    if (!def) return [`${name}: no tool "${tool}" (one of ${GUIDE_TOOLS.join(', ')})`];
    // The tool is one word, so "<tool>-<file>" names one guide in the back office (GD-a2).
    if (!/^[a-z]+$/.test(tool)) return [`${name}: a tool's folder is one lower-case word`];
    if (!/^[a-z]+(-[a-z]+)*$/.test(id))
      return [`${name}: the file name is lower-case words joined by -`];
    const shape = shapeProblems(spec);
    if (shape.length) return shape.map((p) => `${name}: ${p}`);
    const guide = spec as StoredGuide;
    if (guide.kind === 'tour') tours.set(tool, (tours.get(tool) ?? 0) + 1);
    const panel = guide.hint ? `${tool}/${guide.hint.at}` : null;
    const other = panel ? hints.get(panel) : undefined;
    if (panel) hints.set(panel, id);
    const shared = other ? [`${name}: its hint is at the same panel as ${other}'s`] : [];
    const controls = guideControls(Object.values(def.sources).join('\n'));
    return [
      ...shared,
      ...guideProblems(name, guide, controls, words as Record<string, string>, new Set(def.events))
    ];
  });
  for (const [tool, n] of tours)
    if (n > 1) out.push(`content/guides/${tool}: has ${String(n)} tours; a tool has one`);
  return out;
}

/** Is a guide on the live site? Published and not withdrawn (GD-a2). */
export const guideLive = (
  status: StoredGuide['status'],
  id: string,
  withdrawn: (id: string) => boolean = (id) => isOff('guide', id)
): boolean => status === 'published' && !withdrawn(id);

/**
 * A tool's guides for its page, words filled in (GD-2): published ones, or all of them on the
 * drafts preview, leaving out withdrawn ones (GD-a2). `say` turns a word key into the page's
 * words.
 */
export function toolGuides(
  tool: string,
  showDrafts: boolean,
  say: (key: string) => string,
  withdrawn: (id: string) => boolean = (id) => isOff('guide', id)
): PageGuide[] {
  return Object.entries(files)
    .map(([path, spec]) => ({ ...parse(path), spec }))
    .filter((g) => g.tool === tool && shapeProblems(g.spec).length === 0)
    .map(({ id, spec }) => ({ id, guide: spec as StoredGuide }))
    .filter(({ id, guide }) => showDrafts || guideLive(guide.status, guideId(tool, id), withdrawn))
    .sort((a, b) => (a.guide.stage ?? 1) - (b.guide.stage ?? 1) || a.id.localeCompare(b.id))
    .map(({ id, guide }) => ({
      id,
      kind: guide.kind,
      title: say(guide.title),
      stage: guide.stage ?? 1,
      done_when: guide.done_when ?? null,
      steps: guide.steps.map((step) => ({ control: step.control, say: say(step.say) })),
      hint: guide.hint ? { at: guide.hint.at, say: say(guide.hint.say) } : null
    }));
}
