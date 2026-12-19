// Loads a kind's topics (machines spec §6, electronics spec §6) and enforces the rules that need
// the body, the folder or the lessons. A broken topic, or a lesson naming a missing one, fails the
// build. One loader for every kind: Machines, Electronics and Cyber.
import { getCollection, type CollectionEntry } from 'astro:content';
import { showDrafts } from '../lessons/load';
import { isVisible } from '../lessons/schema';
import { hidden } from '../withdrawn';
import { isTrainer } from '../ai/trainers';
import { AI_FAMILIES, AI_SECTIONS } from '../aitopics/schema';
import { CYBER_FAMILIES, CYBER_SECTIONS } from '../cyber/schema';
import { ELECTRONICS_FAMILIES } from '../electronics/schema';
import { circuitIds } from '../lab/circuits';
import { MACHINE_FAMILIES } from '../machines/schema';
import { checkSections, linkProblems, TOPIC_SECTIONS } from './schema';
import { getTopicTranslations } from './translations';

export type TopicKind = 'machines' | 'electronics' | 'cyber' | 'ai';
export type TopicEntry =
  | CollectionEntry<'machines'>
  | CollectionEntry<'electronics'>
  | CollectionEntry<'cyber'>
  | CollectionEntry<'ai'>;

export const KINDS = {
  machines: {
    route: '/machines/',
    families: MACHINE_FAMILIES as readonly string[],
    /** The withdrawn list's key (content/site/withdrawn.json). */
    withdrawn: 'machine' as const,
    sections: TOPIC_SECTIONS as readonly string[],
    title: 'Machines',
    what: 'machine',
    lessonParts: (l: CollectionEntry<'lessons'>) => l.data.machines
  },
  electronics: {
    route: '/electronics/',
    families: ELECTRONICS_FAMILIES as readonly string[],
    withdrawn: 'electronics' as const,
    sections: TOPIC_SECTIONS as readonly string[],
    title: 'Electronics',
    what: 'electronics topic',
    lessonParts: (l: CollectionEntry<'lessons'>) => l.data.electronics
  },
  cyber: {
    route: '/cyber/',
    families: CYBER_FAMILIES as readonly string[],
    withdrawn: 'cyber' as const,
    /** The Lookout Check sections (cyber spec CY-1, CY-2). */
    sections: CYBER_SECTIONS as readonly string[],
    title: 'Cyber',
    what: 'Cyber topic',
    lessonParts: (l: CollectionEntry<'lessons'>) => l.data.cyber
  },
  ai: {
    route: '/ai/topics/',
    families: AI_FAMILIES as readonly string[],
    withdrawn: 'ai_topic' as const,
    /** The same four sections as Cyber (AI-19). */
    sections: AI_SECTIONS as readonly string[],
    title: 'Understand AI',
    what: 'AI topic',
    /** A lesson's `ai: []` names trainers and AI topics (AI-5); the topics are the parts. */
    lessonParts: (l: CollectionEntry<'lessons'>) => l.data.ai.filter((id) => !isTrainer(id))
  }
} satisfies Record<TopicKind, unknown>;

/** A card's id on a page: Machines keep theirs ("crank"), Electronics ones say their kind. */
export const cardKey = (kind: TopicKind, id: string): string =>
  kind === 'machines' ? id : `${kind}-${id}`;

// import.meta.glob needs a literal pattern: one per kind.
const pictures: Record<TopicKind, Record<string, string>> = {
  machines: import.meta.glob<string>('../../../../content/machines/*/picture.svg', {
    eager: true,
    query: '?raw',
    import: 'default'
  }),
  electronics: import.meta.glob<string>('../../../../content/electronics/*/picture.svg', {
    eager: true,
    query: '?raw',
    import: 'default'
  }),
  cyber: import.meta.glob<string>('../../../../content/cyber/*/picture.svg', {
    eager: true,
    query: '?raw',
    import: 'default'
  }),
  ai: import.meta.glob<string>('../../../../content/ai/*/picture.svg', {
    eager: true,
    query: '?raw',
    import: 'default'
  })
};

/** The topic's picture (no words), ready to put inline: no extra request, works offline. */
export function topicPicture(kind: TopicKind, id: string): string | undefined {
  const svg = pictures[kind][`../../../../content/${kind}/${id}/picture.svg`];
  return svg?.replace(/<\?xml[^>]*\?>\s*/, '').trim();
}

const loaded = new Map<TopicKind, Promise<TopicEntry[]>>();

/** The kind's topics visible in this build, by family then title; checked once per build. */
export function getTopics(kind: TopicKind): Promise<TopicEntry[]> {
  let p = loaded.get(kind);
  if (!p) {
    p = load(kind);
    loaded.set(kind, p);
  }
  return p;
}

async function load(kind: TopicKind): Promise<TopicEntry[]> {
  const all: TopicEntry[] = await getCollection(kind);
  const lessons = await getCollection('lessons');
  const config = KINDS[kind];
  const problems: string[] = [];
  for (const topic of all) {
    if (topic.data.id !== topic.id) {
      problems.push(`${topic.id}: front matter id "${topic.data.id}" must match the folder name`);
    }
    for (const p of checkSections(topic.body ?? '', config.sections))
      problems.push(`${topic.id}: ${p}`);
    const lab = 'lab' in topic.data ? topic.data.lab : null;
    if (lab && !circuitIds().has(lab))
      problems.push(`${topic.id}: lab circuit "${lab}" not found in content/circuits/`);
    if (!topicPicture(kind, topic.id)) {
      problems.push(`${topic.id}: picture.svg not found in content/${kind}/${topic.id}/`);
    }
  }
  problems.push(
    ...linkProblems(
      all.map((t) => t.data),
      new Set(lessons.map((l) => l.id)),
      kind
    )
  );
  const ids = new Set(all.map((t) => t.id));
  const what = config.what;
  for (const lesson of lessons) {
    for (const id of config.lessonParts(lesson)) {
      if (!ids.has(id))
        problems.push(`${lesson.id}: ${what} "${id}" not found in content/${kind}/`);
    }
  }
  // Topic translations are checked with the topics (machines spec FR-10).
  await getTopicTranslations(kind);
  if (problems.length > 0) {
    throw new Error(`${config.title} problems:\n- ${problems.join('\n- ')}`);
  }
  const family = (f: string) => config.families.indexOf(f);
  return (
    all
      // Withdrawn topics (content/site/withdrawn.json) leave production; lessons naming one simply
      // leave it out of their "Parts in this robot" strip.
      .filter((t) => isVisible(t.data, showDrafts) && !hidden(config.withdrawn, t.id))
      .sort(
        (a, b) =>
          family(a.data.family) - family(b.data.family) || a.data.title.localeCompare(b.data.title)
      )
  );
}
