// Machines topic translations (machines spec FR-10), on the shared topic engine.
import type { MachineEntry } from './load';
import type { Machine } from './schema';
import {
  getTopicTranslations,
  localTopic,
  topicHash,
  type CheckedTopicTranslation,
  type LocalTopic,
  type TopicNotice
} from '../topics/translations';

export type CheckedMachineTranslation = CheckedTopicTranslation;
export type MachineNotice = TopicNotice;
export type LocalMachine = LocalTopic<Machine>;

export const machineHash = (topic: string) => topicHash('machines', topic);
export const getMachineTranslations = () => getTopicTranslations('machines');
export const localMachine = (
  topic: MachineEntry,
  lang: string,
  showDrafts: boolean = __RFA_SHOW_DRAFTS__
): Promise<LocalMachine> => localTopic('machines', topic, lang, showDrafts);
