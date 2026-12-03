// Publish a report to the public impact page (impact reporting spec §7, IR-6): the snapshot goes
// into content/site/impact.json as a pull request, so a person reviews it before it is public.
import {
  buildImpact,
  impactText,
  type ImpactSnapshot
} from '../../../../packages/settings/src/impact';
import type { GitHub } from './github';

export const IMPACT_PATH = 'content/site/impact.json';

type Proposer = Pick<GitHub, 'readFile' | 'proposeChange'>;

/** Opens the pull request; returns its address. */
export async function publishImpact(
  gh: Proposer,
  snapshot: ImpactSnapshot,
  by: string
): Promise<string> {
  const file = await gh.readFile(IMPACT_PATH);
  const text = impactText(buildImpact({ snapshot }));
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  return gh.proposeChange({
    branch: `admin/impact-${stamp}`,
    path: IMPACT_PATH,
    text,
    sha: file.sha,
    message: `Impact page: figures for ${snapshot.from} to ${snapshot.to}`,
    title: `Impact page: figures for ${snapshot.from} to ${snapshot.to}`,
    body: [
      `Published from the back office reports by ${by}.`,
      '',
      'Check before merging: the figures look right, nothing narrows to a small group, and the page reads well at /impact/ on the drafts preview. Merging makes them public.'
    ].join('\n')
  });
}
