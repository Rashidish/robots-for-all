// Topic translations (machines spec FR-10, electronics EL-13): content/<kind>/<id>/index.<lang>.md
// holds only the translated words. Checked against the English topic when the site is built; each
// page gets the topic in its own language when one may be shown, else the English topic with a
// notice. One module for every kind.
import { getCollection, type CollectionEntry } from 'astro:content';
import list from '../../../../content/i18n/languages.json';
import { translationHash, translationView } from '../../../../packages/settings/src/translation';
import type { TopicEntry, TopicKind } from './load';
import { translationProblems } from './schema';

export type TopicTranslationEntry =
  | CollectionEntry<'machineTranslations'>
  | CollectionEntry<'electronicsTranslations'>
  | CollectionEntry<'cyberTranslations'>
  | CollectionEntry<'aiTranslations'>;

const COLLECTION = {
  machines: 'machineTranslations',
  electronics: 'electronicsTranslations',
  cyber: 'cyberTranslations',
  ai: 'aiTranslations'
} as const;

const englishFiles: Record<TopicKind, Record<string, string>> = {
  machines: import.meta.glob<string>('../../../../content/machines/*/index.md', {
    eager: true,
    query: '?raw',
    import: 'default'
  }),
  electronics: import.meta.glob<string>('../../../../content/electronics/*/index.md', {
    eager: true,
    query: '?raw',
    import: 'default'
  }),
  cyber: import.meta.glob<string>('../../../../content/cyber/*/index.md', {
    eager: true,
    query: '?raw',
    import: 'default'
  }),
  ai: import.meta.glob<string>('../../../../content/ai/*/index.md', {
    eager: true,
    query: '?raw',
    import: 'default'
  })
};
const pictureFiles: Record<TopicKind, Record<string, string>> = {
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

const fileOf = (files: Record<string, string>, kind: TopicKind, topic: string, name: string) =>
  Object.entries(files).find(([path]) => path.endsWith(`/${kind}/${topic}/${name}`))?.[1];

/**
 * The `translated_from` value for a topic: its index.md (without the review lines) and its
 * picture, so a changed picture (new callouts) also marks translations "needs updating".
 */
export async function topicHash(kind: TopicKind, topic: string): Promise<string | undefined> {
  const file = fileOf(englishFiles[kind], kind, topic, 'index.md');
  const svg = fileOf(pictureFiles[kind], kind, topic, 'picture.svg');
  if (file === undefined) return undefined;
  return translationHash(file, svg === undefined ? [] : [{ name: 'picture.svg', text: svg }]);
}

export interface CheckedTopicTranslation {
  entry: TopicTranslationEntry;
  topic: string;
  lang: string;
  stale: boolean;
}

const checked = new Map<TopicKind, Promise<CheckedTopicTranslation[]>>();

/** Every topic translation of a kind, checked; a problem fails the build, like a broken topic. */
export function getTopicTranslations(kind: TopicKind): Promise<CheckedTopicTranslation[]> {
  let p = checked.get(kind);
  if (!p) {
    p = check(kind);
    checked.set(kind, p);
  }
  return p;
}

async function check(kind: TopicKind): Promise<CheckedTopicTranslation[]> {
  const all: TopicTranslationEntry[] = await getCollection(COLLECTION[kind]);
  const topics = new Map(((await getCollection(kind)) as TopicEntry[]).map((t) => [t.id, t]));
  const codes = new Set(list.languages.map((l) => l.code).filter((c) => c !== 'en'));
  const problems: string[] = [];
  const out: CheckedTopicTranslation[] = [];
  for (const entry of all) {
    const dot = entry.id.lastIndexOf('.');
    const topic = entry.id.slice(0, dot);
    const lang = entry.id.slice(dot + 1);
    const where = `content/${kind}/${topic}/index.${lang}.md`;
    if (!codes.has(lang)) {
      problems.push(`${where}: "${lang}" is not a language in content/i18n/languages.json`);
      continue;
    }
    const english = topics.get(topic);
    const hash = await topicHash(kind, topic);
    if (!english || hash === undefined) {
      problems.push(`${where}: there is no English topic content/${kind}/${topic}/index.md`);
      continue;
    }
    for (const p of translationProblems(
      english.data,
      english.body ?? '',
      entry.data,
      entry.body ?? ''
    ))
      problems.push(`${where}: ${p}`);
    const boards = 'boards' in english.data ? english.data.boards.length : 0;
    const goodFor = 'boards_good_for' in entry.data ? entry.data.boards_good_for.length : 0;
    if (goodFor > 0 && goodFor !== boards)
      problems.push(
        `${where}: boards_good_for: the English topic has ${boards}, this has ${goodFor}`
      );
    out.push({ entry, topic, lang, stale: entry.data.translated_from !== hash });
  }
  if (problems.length > 0) {
    throw new Error(`Topic translation problems:\n- ${problems.join('\n- ')}`);
  }
  return out;
}

/** Why a page in another language shows the English topic, or a translation not yet live. */
export type TopicNotice = 'english' | 'draft' | 'stale' | null;

export interface LocalTopic<D = TopicEntry['data']> {
  /** The topic's data, with the translated words in place of the English ones. */
  data: D;
  /** What to render: the translation, or the English topic. */
  entry: TopicEntry | TopicTranslationEntry;
  /** The language the topic's words are in (the page may be in another). */
  lang: string;
  notice: TopicNotice;
}

/**
 * The topic for a page in `lang`. Production shows a translation only when it is published and
 * up to date; otherwise the English topic, with a notice. The drafts preview shows every
 * translation, with a notice.
 */
export async function localTopic<E extends TopicEntry>(
  kind: TopicKind,
  topic: E,
  lang: string,
  showDrafts: boolean = __RFA_SHOW_DRAFTS__
): Promise<LocalTopic<E['data']>> {
  const english: LocalTopic<E['data']> = {
    data: topic.data,
    entry: topic,
    lang: 'en',
    notice: lang === 'en' ? null : 'english'
  };
  if (lang === 'en') return english;
  const t = (await getTopicTranslations(kind)).find((x) => x.topic === topic.id && x.lang === lang);
  if (!t) return english;
  const view = translationView(t.entry.data.status, t.stale, showDrafts);
  if (view === 'english') return english;
  const w = t.entry.data;
  const goodFor = 'boards_good_for' in w ? w.boards_good_for : [];
  const data = {
    ...topic.data,
    title: w.title,
    card: w.card,
    picture_alt: w.picture_alt,
    ...('stand_ins' in topic.data && 'stand_ins' in w
      ? {
          stand_ins: topic.data.stand_ins.map((s, i) => ({
            item: w.stand_ins[i]?.item ?? s.item,
            ...(s.note ? { note: w.stand_ins[i]?.note ?? s.note } : {})
          })),
          real_part: w.real_part
        }
      : {}),
    ...(w.history ? { history: w.history } : {}),
    safety: { ...topic.data.safety, notes: w.safety_notes },
    ...('boards' in topic.data
      ? {
          boards: topic.data.boards.map((b, i) => ({ ...b, good_for: goodFor[i] ?? b.good_for }))
        }
      : {})
  } as E['data'];
  return { data, entry: t.entry, lang, notice: view === 'live' ? null : view };
}
