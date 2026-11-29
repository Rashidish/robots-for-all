// The Machines topics (machines spec §6), loaded and checked by the shared topic engine.
import type { CollectionEntry } from 'astro:content';
import { getTopics, topicPicture } from '../topics/load';

export type MachineEntry = CollectionEntry<'machines'>;

/** The topic's picture (no words), ready to put inline: no extra request, works offline. */
export const picture = (id: string): string | undefined => topicPicture('machines', id);

export const getMachines = async (): Promise<MachineEntry[]> =>
  (await getTopics('machines')) as MachineEntry[];
