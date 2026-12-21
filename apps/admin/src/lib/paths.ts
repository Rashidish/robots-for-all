// Content → Learning paths (learn your way LW-c1b): short paths of lessons
// (content/paths/<id>/path.json), reviewed and published like guides. A decision changes only the
// file's "status" and "reviewed_by" lines (ADR-0012 condition 2); a path has no build test (its
// lessons are build-tested on their own). Its name and about are keys in content/i18n
// (path_<id>_name, path_<id>_about), translated with the language's other words.
import { onlyCircuitStatusChanged, withCircuitStatus } from './circuits';
import type { ContentKind, Item } from './kinds';

export const PATHS_FOLDER = 'content/paths';

export const pathFile = (id: string): string => `${PATHS_FOLDER}/${id}/path.json`;

/** "robot-pet" → "path_robot_pet" (the i18n key prefix). */
export const pathKeyPrefix = (id: string): string => `path_${id.replace(/-/g, '_')}`;

export interface PathSummary extends Item {
  level: string;
  kit: string;
  interests: string[];
  lessons: string[];
  about: string;
  aiGenerated: boolean;
}

export function summarisePath(
  id: string,
  text: string,
  english: Readonly<Record<string, string>> = {}
): PathSummary {
  const spec = JSON.parse(text) as Record<string, unknown>;
  const status = spec['status'];
  const reviewed = spec['reviewed_by'];
  const key = pathKeyPrefix(id);
  const strings = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  return {
    id,
    title: english[`${key}_name`] ?? id,
    status: status === 'in_review' || status === 'published' ? status : 'draft',
    reviewedBy: typeof reviewed === 'string' && reviewed.trim() ? reviewed : null,
    // No build test: "n/a" keeps that decision off the page.
    buildTestedBy: 'n/a',
    level: String(spec['level'] ?? ''),
    kit: String(spec['kit'] ?? ''),
    interests: strings(spec['interests']),
    lessons: strings(spec['lessons']),
    about: english[`${key}_about`] ?? '',
    aiGenerated: spec['ai_generated'] === true
  };
}

export const PATH_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'order_right',
    label: 'The lessons are in a sensible order: each one needs only what the ones before it taught'
  },
  {
    key: 'ends_in_something',
    label: 'The last lesson ends in something the learner can show (a robot, a program, a model)'
  },
  {
    key: 'level_right',
    label: 'The level fits: every lesson is at that level or below, and none is a big jump'
  },
  {
    key: 'kit_right',
    label:
      'The kit is right: the path needs nothing more than it says (cardboard, a phone, a micro:bit or a motor)'
  },
  {
    key: 'plain_words',
    label:
      'The name and about are plain and short, right for the learners, and promise nothing the path does not give'
  }
];

/** Learning paths, with their names in English when the English words are given. */
export function makePathKind(
  english: Readonly<Record<string, string>> = {}
): ContentKind<PathSummary> {
  return {
    type: 'path',
    noun: 'learning path',
    path: pathFile,
    list: { folder: PATHS_FOLDER, entries: 'dirs' },
    summarise: (id, text) => summarisePath(id, text, english),
    withStatus: withCircuitStatus,
    onlyStatusChanged: onlyCircuitStatusChanged,
    after: (_p, decision, name) => {
      switch (decision) {
        case 'sent_for_review':
          return { status: 'in_review' };
        case 'approved':
          return { reviewedBy: name, status: 'published' };
        case 'changes_requested':
        case 'unpublished':
          return { status: 'draft', reviewedBy: null };
        case 'build_tested':
          return {};
      }
    },
    checklist: PATH_CHECKLIST
  };
}

export const PATH = makePathKind();
