// The words that differ between kinds (library title, intro, families); everything else on a
// topic page is shared.
import { m } from '../i18n';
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

export const libraryWords = (kind: TopicKind) =>
  kind === 'machines'
    ? { title: m.machines_title(), intro: m.machines_intro(), back: m.machine_back() }
    : { title: m.electronics_title(), intro: m.electronics_intro(), back: m.electronics_back() };

/** The family's name in the page's language. */
export const familyName = (kind: TopicKind, family: string): string =>
  kind === 'machines'
    ? machineFamily(family as MachineFamily)
    : ELECTRONICS_NAMES[family as ElectronicsFamily]();

/** The family's emoji (Electronics' body comparison); Machines families have none. */
export const familyEmoji = (kind: TopicKind, family: string): string | undefined =>
  kind === 'electronics' ? FAMILY_EMOJI[family as ElectronicsFamily] : undefined;
