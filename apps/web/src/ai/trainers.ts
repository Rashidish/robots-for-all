// AI Lab (docs/specs/ai-lab.md): the trainers a lesson can name in `ai: []` (AI-5), one per kind
// of example the learner gives. A lesson's `ai: []` also names AI topics (content/ai, AI-19).
// Sound and camera sit behind their own modules and legal switches (AI-12, AI-13).
import { z } from 'astro/zod';

export const AI_TRAINERS = [
  'movement', // AI-7: the phone's motion sensor or the micro:bit
  'drawing', // AI-8
  'words', // AI-9: the word trainer and the scam detector
  'sensors', // AI-10
  'prediction', // AI-11: line fitting
  'sound', // AI-12, behind ai_lab_sound
  'camera' // AI-13, behind ai_lab_camera
] as const;

export type AiTrainer = (typeof AI_TRAINERS)[number];

/** A trainer id in a lesson's `ai: []`. */
export const aiTrainerId = z.enum(AI_TRAINERS);

/** Whether an id in a lesson's `ai: []` names a trainer (otherwise it names an AI topic). */
export const isTrainer = (id: string): id is AiTrainer =>
  (AI_TRAINERS as readonly string[]).includes(id);
