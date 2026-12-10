// The CAPS reference at build time (spec docs/specs/caps-reference.md §2, CR-1): broken reference
// files fail the build; a phase still built from a draft CAPS warns, and fails the go-live build
// (CAPS_GO_LIVE=true, or `npm run go-live-check`), so the gazetted update can't be forgotten.
import type { AstroIntegration } from 'astro';
import { capsReferenceProblems, goLiveProblem } from '../../../../packages/settings/src/caps';
import { CAPS_FILES, CAPS_PHASES } from '../../../../packages/settings/src/caps-data';

export function capsReference(goLive: boolean): AstroIntegration {
  return {
    name: 'robot-for-all:caps-reference',
    hooks: {
      'astro:build:start': ({ logger }) => {
        const problems = capsReferenceProblems(CAPS_FILES);
        if (problems.length)
          throw new Error(`CAPS reference problems:\n- ${problems.join('\n- ')}`);
        const draft = goLiveProblem(CAPS_PHASES);
        if (draft && goLive) throw new Error(draft);
        if (draft) logger.warn(draft);
      }
    }
  };
}
