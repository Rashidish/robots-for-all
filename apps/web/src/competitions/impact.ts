// The post-event impact report block (event builder EV-58, EV-k3d; migration 0299): which figures
// to show and how, and the story's limit (the database checks the same).
import { IMPACT_FIGURES } from '../../../../packages/events/src/blocks';

export type Figure = (typeof IMPACT_FIGURES)[number];
export type Figures = Partial<Record<Figure | 'min_group', number | null>>;
export interface ImpactReport {
  id: string;
  name: string;
  on: boolean;
  figures: Figures | null;
  story: string | null;
  published_at: string | null;
  published: Figures | null;
}
export interface PublicImpact {
  id: string;
  name: string;
  story: string | null;
  figures: Figures;
  published_at: string;
}

export const STORY_MAX = 1000;

export interface FigureRow {
  key: Figure;
  label: string;
  /** Null when withheld: fewer people than the minimum group size. */
  value: number | null;
}

/**
 * The figures to show, in order, each with its label key. Teams, the teams that came, staff and
 * learners always show (learners withheld when too few); female and male show (or are withheld)
 * once learners can be shown; every other figure shows only when it has something to count.
 */
export function figureRows(f: Figures): FigureRow[] {
  const val = (k: Figure) => {
    const v = f[k];
    return v === undefined || v === null ? null : Number(v);
  };
  const always = new Set<Figure>(['teams', 'teams_arrived', 'staff', 'participants']);
  const learnersShown = val('participants') !== null;
  return IMPACT_FIGURES.filter((k) => {
    if (always.has(k)) return true;
    if (k === 'female' || k === 'male') return learnersShown;
    const v = val(k);
    return v !== null && v > 0;
  }).map((key) => ({ key, label: `comp_imp_fig_${key}`, value: val(key) }));
}

/** Letters left in the story. */
export const storyLeft = (story: string): number => STORY_MAX - story.trim().length;
