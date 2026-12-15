// The Machines topics' Try its (machines spec §14, TI-1, TI-2): content/machines/<id>/try-it.json,
// checked when the site is built. Try its are content (TI-17): the live site shows only
// published ones; the drafts site shows them all.
import { type TryItFile, tryItProblems } from '../../../../packages/sim/src/tryit';
import type { ChallengeFacts } from '../../../../packages/badges/src/badge';

const files = import.meta.glob<unknown>('../../../../content/machines/*/try-it.json', {
  eager: true,
  import: 'default'
});

const topicOf = (path: string) => path.split('/').slice(-2)[0] ?? path;

/** Every problem in every Try it file, for the build. */
export function tryItsProblems(): string[] {
  const problems = Object.entries(files).flatMap(([path, raw]) =>
    tryItProblems(raw).map((p) => `content/machines/${topicOf(path)}/try-it.json: ${p}`)
  );
  return [...problems, ...duplicateChallenges(files)];
}

/**
 * Challenge ids must be unique across every Try it: a learner's stars are kept by challenge id
 * on the phone and with their account (TI-14, migration 0208).
 */
export function duplicateChallenges(all: Record<string, unknown>): string[] {
  const seen = new Map<string, string>();
  const problems: string[] = [];
  for (const [path, raw] of Object.entries(all)) {
    const topic = topicOf(path);
    const list = (raw as { challenges?: { id?: unknown }[] } | null)?.challenges;
    for (const c of Array.isArray(list) ? list : []) {
      if (typeof c?.id !== 'string') continue;
      const first = seen.get(c.id);
      if (first && first !== topic) {
        problems.push(
          `content/machines/${topic}/try-it.json: challenge "${c.id}" is also in ${first}; challenge ids must be unique`
        );
      } else seen.set(c.id, topic);
    }
  }
  return problems;
}

/** A topic's Try it, if it may be shown on this site (published, or any on the drafts site). */
export function topicTryIt(id: string, showDrafts: boolean): TryItFile | null {
  const entry = Object.entries(files).find(([path]) => topicOf(path) === id);
  if (!entry || tryItProblems(entry[1]).length) return null;
  const file = entry[1] as TryItFile;
  return showDrafts || file.status === 'published' ? file : null;
}

/** The topics that have a Try it on this site. */
export const tryItTopics = (showDrafts: boolean): string[] =>
  Object.keys(files)
    .map(topicOf)
    .filter((id) => topicTryIt(id, showDrafts) !== null);

/** Every challenge on this site with its topic: what Machines badges count (TI-14). */
export const tryItChallenges = (showDrafts: boolean): ChallengeFacts[] =>
  tryItTopics(showDrafts).flatMap((topic) =>
    (topicTryIt(topic, showDrafts)?.challenges ?? []).map((c) => ({ id: c.id, topic }))
  );
