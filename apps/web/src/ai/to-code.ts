// "Use it in code" (AI Lab AI-4): a trained model goes from a trainer to the block editor on this
// phone only (local storage, taken once), as numbers and group names; the editor opens a new
// program with a *when the AI sees* block for each group, showing that group's picture.
import {
  AI_CLASS_IDS,
  parseAiModel,
  type AiKind,
  type AiProgramModel
} from '../../../../packages/blocks/src/ai';
import type { Program } from '../../../../packages/blocks/src/program';
import type { AiModel } from './model';

export const TO_CODE_KEY = 'rfa-ai-to-code';

/** Group names as a program keeps them: letters, numbers, spaces, ' and - only. */
export function programName(name: string, index: number): string {
  const clean = name
    .replace(/[^\p{L}\p{N} _'-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
    .trim();
  return clean || `${index + 1}`;
}

/** The model as a program carries it (AI Lab §9): no samples, no counts, nobody's name. */
export function programModel(model: AiModel): AiProgramModel {
  return parseAiModel({
    kind: model.trainer satisfies AiKind,
    classes: model.classes.map((c, i) => ({
      id: AI_CLASS_IDS[i],
      name: programName(c.name, i),
      picture: c.picture
    })),
    mean: model.mean,
    scale: model.scale,
    centres: model.centres,
    spread: model.spread
  });
}

/** A first program: when the AI sees a group, show its picture. */
export function starterProgram(model: AiProgramModel): Program {
  return {
    version: 1,
    handlers: model.classes.map((c) => ({
      type: 'x_ai_when_sees',
      class: c.id,
      body: [{ type: 'show_icon', icon: c.picture }]
    })),
    ai: model
  } as Program;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Leaves the model for the editor; false if the phone's storage refused. */
export function sendToCode(storage: Store | undefined, model: AiModel, name: string): boolean {
  try {
    storage?.setItem(TO_CODE_KEY, JSON.stringify({ name, model: programModel(model) }));
    return Boolean(storage);
  } catch {
    return false;
  }
}

/** Takes the model left by a trainer (once), checked like a program file; null if none. */
export function takeForCode(
  storage: Store | undefined
): { name: string; model: AiProgramModel } | null {
  try {
    const raw = storage?.getItem(TO_CODE_KEY);
    storage?.removeItem(TO_CODE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as { name?: unknown; model?: unknown };
    const name =
      typeof data.name === 'string' && data.name.trim() ? data.name.trim().slice(0, 30) : 'AI';
    return { name, model: parseAiModel(data.model) };
  } catch {
    return null;
  }
}
