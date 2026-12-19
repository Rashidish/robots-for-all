// The back office's How do I…? page (guides spec GD-14, GD-d4c): each guide's steps with a
// "Show me" link to the control. Drafts are left out; guides still in review are shown, marked,
// because the people who read this page are the ones who review them (GD-a2).
import type { AdminGuides, ControlPage } from '../../guides-plugin';

export interface HelpStep {
  text: string;
  /** The page with the control, landing on it when the control is on that exact page. */
  href: string;
  /** True when the control is on one item's page (e.g. one lesson): open an item first. */
  openOne: boolean;
}

export interface HelpGuide {
  id: string;
  title: string;
  inReview: boolean;
  steps: HelpStep[];
}

const link = (control: string, page: ControlPage | undefined) =>
  page ? (page.exact ? `${page.route}#${control}` : page.route) : '/';

export function helpGuides(
  data: AdminGuides,
  withdrawn: (id: string) => boolean = () => false
): HelpGuide[] {
  const say = (key: string) => data.words[key] ?? key;
  return data.guides
    .filter((g) => g.status !== 'draft' && !withdrawn(g.id))
    .map((g) => ({
      id: g.id,
      title: say(g.title),
      inReview: g.status !== 'published',
      steps: g.steps.map((s) => {
        const page = data.controls[s.control];
        return { text: say(s.say), href: link(s.control, page), openOne: page?.exact === false };
      })
    }));
}
