// Controller profiles for the browser (ADR-0030): the files in content/controllers, without the
// build's checks (controllers.ts), so the editor carries only the profiles themselves.
import type { ControllerProfile } from './controllers';
import { isOff } from '../withdrawn';

const files = import.meta.glob<ControllerProfile>('../../../../content/controllers/*.json', {
  eager: true,
  import: 'default'
});

/** Every profile by id. */
export const PROFILES: Record<string, ControllerProfile> = Object.fromEntries(
  Object.entries(files).map(([path, spec]) => [
    (path.split('/').pop() ?? path).replace(/\.json$/, ''),
    spec
  ])
);

export const DEFAULT_BOARD = 'microbit-v2';

/**
 * The boards a learner may choose in the editor: published ones not withdrawn (EL-j2e), or every
 * one on the drafts site. The micro:bit is always there: lessons and programs fall back to it.
 */
export function editorBoards(showDrafts: boolean): ControllerProfile[] {
  return Object.values(PROFILES)
    .filter(
      (p) =>
        showDrafts ||
        p.id === DEFAULT_BOARD ||
        (p.status === 'published' && !isOff('controller', p.id))
    )
    .sort((a, b) =>
      a.id === DEFAULT_BOARD ? -1 : b.id === DEFAULT_BOARD ? 1 : a.id.localeCompare(b.id)
    );
}
