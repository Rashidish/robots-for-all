// Junior stories pictures for the page (no content files here, so the page's code stays small):
// the shapes' types and the skin colours and hair styles the child chooses from (spec §3).
import type {
  CharacterId,
  Places,
  PropId,
  SceneId,
  Voice
} from '../../../../packages/sim/src/stories';

export interface Shape {
  d: string;
  /** A colour, or "skin" / "hair" on a person, filled with the child's choice. */
  fill: string;
}
export interface Scene {
  id: SceneId;
  /** Named squares a story's strip can point to, such as "bus-stop". */
  places?: Places;
  shapes: Shape[];
}
export interface Prop {
  id: PropId;
  shapes: Shape[];
}
export interface Character {
  id: CharacterId;
  voice: Voice;
  /** People: the child chooses the skin colour and hair. */
  looks?: boolean;
  shapes: Shape[];
}

/** Hair is drawn over the head. */
export const SKIN = ['#f1c7a0', '#c68a5e', '#8d5a3b', '#5a3825'];
export const HAIR_COLOUR = '#2b1d14';
export const HAIR = [
  'M14 8.5C14 4.5 16.5 2.5 20 2.5s6 2 6 6c-1.5-2-3.5-2.5-6-2.5s-4.5.5-6 2.5z',
  'M14 8.5C14 4.5 16.5 2.5 20 2.5s6 2 6 6c-1.5-2-3.5-2.5-6-2.5s-4.5.5-6 2.5zM12.5 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6zM27.5 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6z',
  'M13.5 9C13.5 4.5 16.5 2.5 20 2.5s6.5 2 6.5 6.5V17H24V9.5C22.5 7.7 20.5 7 20 7s-2.5.7-4 2.5V17h-2.5z'
];
