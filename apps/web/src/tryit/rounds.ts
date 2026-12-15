// Try it rounds (machines spec TI-14, TI-c2d2): the challenges an organiser may choose for a
// round, with their topic, name and targets. Read at build time from the site's Try its.
import type { RoundChoice } from '../competitions/rounds';
import { topicTryIt, tryItTopics } from './load';

export function tryItChoices(
  showDrafts: boolean,
  word: (key: string) => string | undefined
): RoundChoice[] {
  return tryItTopics(showDrafts).flatMap((topic) =>
    (topicTryIt(topic, showDrafts)?.challenges ?? []).map((c) => ({
      id: c.id,
      topic,
      name: word(`tryit_ch_${c.id}_name`) ?? c.id,
      targets: [...c.targets],
      percent: c.percent ?? false
    }))
  );
}
