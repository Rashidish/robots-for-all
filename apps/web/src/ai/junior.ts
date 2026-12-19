// Junior AI (docs/specs/ai-lab.md AI-23): the two trainers in the Junior tab, each with two
// pictures to teach. Words are keys (small captions for grown-ups); pictures are micro:bit icons.
// Sound and camera never appear in Junior.

export type JuniorKind = 'moves' | 'shapes';

export interface JuniorClass {
  id: 'c1' | 'c2';
  /** The caption's translation key. */
  name: string;
  /** A micro:bit picture. */
  picture: string;
}

const CLASSES: Record<JuniorKind, readonly JuniorClass[]> = {
  moves: [
    { id: 'c1', name: 'junior_ai_shake', picture: 'SURPRISED' },
    { id: 'c2', name: 'junior_ai_still', picture: 'ASLEEP' }
  ],
  shapes: [
    { id: 'c1', name: 'junior_ai_circle', picture: 'TARGET' },
    { id: 'c2', name: 'junior_ai_triangle', picture: 'TRIANGLE' }
  ]
};

/** The two pictures a Junior trainer teaches. */
export const junior = (kind: JuniorKind): readonly JuniorClass[] => CLASSES[kind];
