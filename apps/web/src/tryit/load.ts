// The Machines topics' Try its (machines spec §14, TI-1, TI-2): content/machines/<id>/try-it.json,
// checked when the site is built. Try its are content (TI-17): the live site shows only
// published ones; the drafts site shows them all.
import { type TryItFile, tryItProblems } from '../../../../packages/sim/src/tryit';

const files = import.meta.glob<unknown>('../../../../content/machines/*/try-it.json', {
  eager: true,
  import: 'default'
});

const topicOf = (path: string) => path.split('/').slice(-2)[0] ?? path;

/** Every problem in every Try it file, for the build. */
export function tryItsProblems(): string[] {
  return Object.entries(files).flatMap(([path, raw]) =>
    tryItProblems(raw).map((p) => `content/machines/${topicOf(path)}/try-it.json: ${p}`)
  );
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
