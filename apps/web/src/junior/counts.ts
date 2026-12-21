// How many Junior items each tile of the Junior tab holds (junior-tab JT-3), counted at build
// time from where they are stored: nothing is copied. Cyber's Book 1 picture story and Junior
// badges count 0 until they exist (Cyber CY-e; badges marked Junior).
import { getLessons } from '../lessons/load';
import { getPartCards } from './part-cards';
import { juniorMissions } from './missions';
import { storyChoices } from './story-index';
import { isJuniorLesson, type JuniorTileId } from './tab';

export async function juniorCounts(): Promise<Record<JuniorTileId, number>> {
  const [lessons, parts] = await Promise.all([getLessons(), getPartCards()]);
  return {
    code: juniorMissions().length,
    stories: storyChoices().length,
    build: lessons.filter((l) => isJuniorLesson(l.data)).length,
    parts: parts?.cards.length ?? 0,
    safe: 0,
    badges: 0,
    // Junior AI: the moves and shapes trainers (ai-lab AI-23).
    ai: 2
  };
}
