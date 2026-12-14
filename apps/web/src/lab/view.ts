// The lab's view switch (electronics lab EL-16): Breakout, Breadboard or Diagram, remembered on
// this phone for the learner. The breadboard stays the first view until wiring works in the
// breakout view (EL-g); a lesson can lock the lab to one view later (EL-f2).

export type LabView = 'breakout' | 'board' | 'diagram';
export const LAB_VIEWS: readonly LabView[] = ['breakout', 'board', 'diagram'];
export const VIEW_KEY = 'rfa-lab-view';
export const DEFAULT_VIEW: LabView = 'board';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readView(store: Store | null): LabView {
  try {
    const v = store?.getItem(VIEW_KEY);
    return (LAB_VIEWS as readonly string[]).includes(v ?? '') ? (v as LabView) : DEFAULT_VIEW;
  } catch {
    return DEFAULT_VIEW;
  }
}

export function saveView(store: Store | null, view: LabView): void {
  try {
    store?.setItem(VIEW_KEY, view);
  } catch {
    // Storage blocked: the view isn't remembered.
  }
}
