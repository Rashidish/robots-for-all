// The public register of open designs (open designs OD-22): published and withdrawn designs only,
// never candidates or rejected finds. Withdrawn ones show why. Always on, even where the library
// is off. Pure, so the build and the tests share it.
import type { WithdrawnList } from '../../../../packages/settings/src/withdrawn';
import { credit, type OpenDesign } from './schema';

export interface RegisterRow {
  id: string;
  lesson: string;
  original: string;
  maker: string;
  url: string;
  /** null when we adapt it with the maker's written permission. */
  licence: string | null;
  checkedOn: string;
  changes: string;
  /** Why it was withdrawn, and since when; null while it is live. */
  withdrawn: { reason: string; since: string } | null;
}

export function registerRows(designs: readonly OpenDesign[], list: WithdrawnList): RegisterRow[] {
  const off = new Map(
    list.items.filter((i) => i.type === 'open_design').map((i) => [i.id, i] as const)
  );
  return designs
    .filter((d) => d.status === 'published' || off.has(d.id))
    .map((d) => {
      const c = credit(d.source);
      const w = off.get(d.id);
      return {
        id: d.id,
        lesson: d.title,
        original: c.title,
        maker: c.maker,
        url: c.url,
        licence: c.licence,
        checkedOn: d.source.checked_on,
        changes: c.changes,
        withdrawn: w ? { reason: w.reason, since: w.since } : null
      };
    })
    .sort((a, b) => (a.lesson < b.lesson ? -1 : a.lesson > b.lesson ? 1 : 0));
}

/** Open design ids may not be our own lessons' ids (they share the lesson pages' id format). */
export function clashingIds(designs: readonly string[], lessons: readonly string[]): string[] {
  const ours = new Set(lessons);
  return designs.filter((id) => ours.has(id));
}
