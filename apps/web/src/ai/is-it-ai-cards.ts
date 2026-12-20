// Is it AI? picture cards for Junior (docs/specs/ai-lab.md AI-23): one picture without words for
// each of the twelve Is it AI? things (content/ai/is-it-ai/pictures/<thing>.svg). AI-drawn, so the
// cards show only on the drafts preview until a person reviews them (cards.json reviewed_by,
// status published). A missing picture, a picture with words or an unknown picture fails the build.
import { diagramWords } from '../lessons/diagram-words';
import { IS_IT_AI } from './unplugged';

export interface IsItAiCard {
  key: string;
  ai: boolean;
  svg: string;
}

export interface CardsStatus {
  status: 'draft' | 'in_review' | 'published';
  ai_generated: boolean;
  reviewed_by: string | null;
}

/** The thing's picture file name: ai_unplug_isai_faceunlock → faceunlock. */
export const pictureName = (key: string) => key.replace(/^ai_unplug_isai_/, '');

/** Problems with the pictures: every thing has one, none has words, no extra pictures. */
export function cardProblems(pictures: Record<string, string>, status: CardsStatus): string[] {
  const problems: string[] = [];
  const names = new Set<string>(IS_IT_AI.map((c) => pictureName(c.key)));
  for (const name of names) {
    const svg = pictures[name];
    if (svg === undefined) problems.push(`Is it AI? card "${name}" has no picture`);
    else {
      if (!svg.trimStart().startsWith('<svg'))
        problems.push(`Is it AI? card "${name}" is not an SVG`);
      if (/<script\b|\son[a-z]+=|href=/i.test(svg))
        problems.push(`Is it AI? card "${name}" has a script, handler or link`);
      const words = diagramWords(svg);
      if (words.length)
        problems.push(`Is it AI? card "${name}" carries words: ${words.join(', ')}`);
    }
  }
  for (const name of Object.keys(pictures))
    if (!names.has(name)) problems.push(`Is it AI? picture "${name}" is not one of the things`);
  if (status.status === 'published' && !status.reviewed_by)
    problems.push('Is it AI? cards are published without reviewed_by');
  return problems;
}

/** The cards in this build: all twelve once reviewed, or on the drafts preview; else none. */
export function isItAiCards(
  pictures: Record<string, string>,
  status: CardsStatus,
  showDrafts: boolean
): IsItAiCard[] {
  const problems = cardProblems(pictures, status);
  if (problems.length) throw new Error(`Is it AI? card problems:\n- ${problems.join('\n- ')}`);
  if (status.status !== 'published' && !showDrafts) return [];
  return IS_IT_AI.map((c) => ({ key: c.key, ai: c.ai, svg: pictures[pictureName(c.key)] ?? '' }));
}
