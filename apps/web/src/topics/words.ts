// The words that differ between kinds (library title, intro, families); everything else on a
// topic page is shared.
import { m } from '../i18n';
import { AI_FAMILY_EMOJI, type AiFamily } from '../aitopics/schema';
import { CYBER_FAMILY_EMOJI, type CyberFamily } from '../cyber/schema';
import { FAMILY_EMOJI, type ElectronicsFamily } from '../electronics/schema';
import { familyName as machineFamily } from '../machines/families';
import type { MachineFamily } from '../machines/schema';
import type { TopicKind } from './load';

const ELECTRONICS_NAMES: Record<ElectronicsFamily, () => string> = {
  brain: () => m.electronics_family_brain(),
  senses: () => m.electronics_family_senses(),
  muscles: () => m.electronics_family_muscles(),
  nerves: () => m.electronics_family_nerves(),
  power: () => m.electronics_family_power()
};

const CYBER_NAMES: Record<CyberFamily, () => string> = {
  accounts: () => m.cyber_family_accounts(),
  scams: () => m.cyber_family_scams(),
  people: () => m.cyber_family_people()
};

const AI_NAMES: Record<AiFamily, () => string> = {
  inside: () => m.ai_topics_family_inside(),
  trust: () => m.ai_topics_family_trust(),
  world: () => m.ai_topics_family_world()
};

export const libraryWords = (kind: TopicKind) =>
  kind === 'machines'
    ? { title: m.machines_title(), intro: m.machines_intro(), back: m.machine_back() }
    : kind === 'electronics'
      ? { title: m.electronics_title(), intro: m.electronics_intro(), back: m.electronics_back() }
      : kind === 'cyber'
        ? { title: m.cyber_title(), intro: m.cyber_intro(), back: m.cyber_back() }
        : { title: m.ai_topics_title(), intro: m.ai_topics_intro(), back: m.ai_topics_back() };

/** The family's name in the page's language. */
export const familyName = (kind: TopicKind, family: string): string =>
  kind === 'machines'
    ? machineFamily(family as MachineFamily)
    : kind === 'electronics'
      ? ELECTRONICS_NAMES[family as ElectronicsFamily]()
      : kind === 'cyber'
        ? CYBER_NAMES[family as CyberFamily]()
        : AI_NAMES[family as AiFamily]();

/** The family's emoji (Electronics' body comparison, Cyber's families); Machines families have none. */
export const familyEmoji = (kind: TopicKind, family: string): string | undefined =>
  kind === 'electronics'
    ? FAMILY_EMOJI[family as ElectronicsFamily]
    : kind === 'cyber'
      ? CYBER_FAMILY_EMOJI[family as CyberFamily]
      : kind === 'ai'
        ? AI_FAMILY_EMOJI[family as AiFamily]
        : undefined;
