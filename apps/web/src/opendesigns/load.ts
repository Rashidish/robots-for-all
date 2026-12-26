// The open designs this build shows (open designs OD-1, OD-7): published ones (drafts too on the
// drafts preview), never a withdrawn one in production; none at all while the site switch is off.
import { getCollection, type CollectionEntry } from 'astro:content';
import { featureOn } from '../site';
import { hidden } from '../withdrawn';
import { isVisible } from '../lessons/schema';

export type OpenDesignEntry = CollectionEntry<'openDesigns'>;

export async function getOpenDesigns(): Promise<OpenDesignEntry[]> {
  if (!featureOn('open_designs')) return [];
  return (await getCollection('openDesigns'))
    .filter((e) => isVisible(e.data, __RFA_SHOW_DRAFTS__) && !hidden('open_design', e.id))
    .sort((a, b) => (a.data.title < b.data.title ? -1 : 1));
}
