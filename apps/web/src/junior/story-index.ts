// The Retell stories' ids and the scenes each can be told in, for the account pages' "Set stories"
// (junior-stories spec S-5). Only these two fields are bundled, not the stories themselves.
import order from '../../../../content/junior/stories/order.json';

const scenes = import.meta.glob<string[]>(
  ['../../../../content/junior/stories/*.json', '!../../../../content/junior/stories/order.json'],
  {
    eager: true,
    import: 'scenes'
  }
);

export interface StoryChoice {
  id: string;
  scenes: string[];
}

export const storyChoices = (): StoryChoice[] =>
  order.stories.map((id) => ({
    id,
    scenes: scenes[`../../../../content/junior/stories/${id}.json`] ?? []
  }));
