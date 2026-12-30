// The gold line art on Machines and Electronics tiles and topic heroes (all pages revamp APR-15).
// The kit (docs/design/revamp/art) has five drawings and no drawing per topic, so each topic takes
// the nearest kit drawing (owner rule, 2026-12-29: never draw a new one): gears for every
// mechanism; the line follower for the senses (a sensor reading a track); the car, with its
// micro:bit, motors and wheels, for the other electronics families. Cyber and AI keep their pages.
import type { LineArtName } from '../line-art-names';
import type { TopicKind } from './load';

/** The kinds whose list and topic pages wear the revamp (APR-15). */
export const REVAMP_KINDS: readonly TopicKind[] = ['machines', 'electronics'];

export const isRevampKind = (kind: TopicKind): boolean => REVAMP_KINDS.includes(kind);

export function topicArt(kind: TopicKind, family: string): LineArtName | undefined {
  if (kind === 'machines') return 'gears';
  if (kind === 'electronics') return family === 'senses' ? 'follower' : 'car';
  return undefined;
}
