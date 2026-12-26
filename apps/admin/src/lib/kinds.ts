// Content kinds the back office reviews (lessons, worlds and courses, languages, translations,
// badges, Machines and Electronics topics, Electronics maps, courses and course modules,
// assessment packs and rubrics). Each kind says
// where its files are, how to read and change its status lines, what a decision does, and which
// checklist a reviewer ticks. The flow (pull request + record + merge check) is shared.

export type Status = 'draft' | 'in_review' | 'published';
export type Decision =
  'sent_for_review' | 'approved' | 'changes_requested' | 'build_tested' | 'unpublished';

export interface StatusChange {
  status?: Status;
  reviewedBy?: string | null;
  buildTestedBy?: string | null;
}

export interface Item {
  id: string;
  title: string;
  status: Status;
  reviewedBy: string | null;
  buildTestedBy: string | null;
}

export interface ContentKind<T extends Item> {
  type:
    | 'lesson'
    | 'world'
    | 'language'
    | 'translation'
    | 'badge'
    | 'machine'
    | 'electronics'
    | 'electronics_map'
    | 'course'
    | 'course_module'
    | 'assessment_pack'
    | 'rubric'
    | 'event_template'
    | 'circuit'
    | 'cyber'
    | 'ai_topic'
    | 'controller'
    | 'guide'
    | 'video'
    | 'video_language'
    | 'path'
    | 'open_design';
  noun: string;
  path(id: string): string;
  /**
   * The folder whose entries are the items: sub-folders (lessons), .json files (worlds), or .json
   * files one folder down, named "<folder>-<file>" (assessment packs: senior/2027.json is
   * "senior-2027").
   */
  list: { folder: string; entries: 'dirs' | 'json-files' | 'nested-json-files'; skip?: string[] };
  summarise(id: string, text: string): T;
  withStatus(text: string, change: StatusChange): string;
  onlyStatusChanged(before: string, after: string): boolean;
  after(item: T, decision: Decision, name: string | null): StatusChange;
  checklist: { key: string; label: string }[];
}

/** Which decisions make sense now (the database still checks roles and rules). */
export function possibleDecisions(i: Item): Decision[] {
  const out: Decision[] = [];
  if (i.status === 'draft') out.push('sent_for_review');
  if (i.status === 'in_review' && !i.reviewedBy) out.push('approved', 'changes_requested');
  if (!i.buildTestedBy) out.push('build_tested');
  if (i.status === 'published') out.push('unpublished');
  return out;
}
