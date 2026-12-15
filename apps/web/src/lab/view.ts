// The lab's view switch (electronics lab EL-16): Breakout, Breadboard or Diagram, remembered on
// this phone for the learner. Breakout is the first view now that wiring works in it (EL-g1);
// a lesson can lock the lab to one view (`lab_view`, EL-f2), and then the switch is hidden.

export type LabView = 'breakout' | 'board' | 'diagram';
export const LAB_VIEWS: readonly LabView[] = ['breakout', 'board', 'diagram'];
export const VIEW_KEY = 'rfa-lab-view';
export const DEFAULT_VIEW: LabView = 'breakout';

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readView(store: Store | null): LabView {
  try {
    const v = store?.getItem(VIEW_KEY);
    return (LAB_VIEWS as readonly string[]).includes(v ?? '') ? (v as LabView) : DEFAULT_VIEW;
  } catch {
    return DEFAULT_VIEW;
  }
}

/** The view the lab opens in: the lesson's lock, else the learner's last view. */
export function startView(store: Store | null, lock: LabView | null): LabView {
  return lock ?? readView(store);
}

export function saveView(store: Store | null, view: LabView): void {
  try {
    store?.setItem(VIEW_KEY, view);
  } catch {
    // Storage blocked: the view isn't remembered.
  }
}
