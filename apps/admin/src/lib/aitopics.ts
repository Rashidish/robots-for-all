// Content → Understand AI (docs/specs/ai-lab.md AI-f2b): Understand AI topics are reviewed like
// Cyber topics, with their own checklist (true about AI today, safe habits, no real AI products
// or people). Only the status lines change; there is no build test. Approving publishes it.
import type { ContentKind, Decision, StatusChange } from './kinds';
import { onlyStatusChanged, withStatus } from './lessons';
import { MACHINE, summariseMachine, type MachineSummary } from './machines';

/** What a reviewer checks for an Understand AI topic (the database requires every tick). */
export const AI_TOPIC_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'explains_right',
    label:
      'How it works and the red flags are true about AI today, not hype and not fear, and the card says the same in at most 40 words'
  },
  {
    key: 'safe_habits',
    label:
      'The habits are safe: never type names, photos or private details into an AI tool; check what it says with a person or a book; ask an adult'
  },
  {
    key: 'no_brands',
    label:
      'No AI products or companies named, no real people shown or quoted (the history fact may name a person from history), and no made-up quotes'
  },
  {
    key: 'picture_no_words',
    label: 'The picture has no words (only numbered callouts), and its alt text describes it'
  },
  {
    key: 'age_language',
    label: 'Right for the grades (Grade R is 0); plain words; not frightening'
  },
  { key: 'caps', label: 'CAPS codes look right for the grades' },
  {
    key: 'history',
    label:
      'History fact checked: true, brief (at most 25 words) and right for the age, with the year'
  },
  { key: 'ai_read', label: 'I read every section (required for AI-drafted topics)' }
];

/** Approving publishes; asking for changes or unpublishing goes back to draft. */
const after = (decision: Decision, name: string | null): StatusChange => {
  switch (decision) {
    case 'sent_for_review':
      return { status: 'in_review' };
    case 'approved':
      return { reviewedBy: name, status: 'published' };
    case 'build_tested':
      return {};
    case 'changes_requested':
    case 'unpublished':
      return { status: 'draft', reviewedBy: null };
  }
};

export type AiTopicSummary = MachineSummary;

export const aiTopicPath = (id: string) => `content/ai/${id}/index.md`;

export const AI_TOPIC: ContentKind<AiTopicSummary> = {
  ...MACHINE,
  type: 'ai_topic',
  path: aiTopicPath,
  list: { folder: 'content/ai', entries: 'dirs' },
  summarise: summariseMachine,
  withStatus: (text, change) =>
    withStatus(text, {
      ...(change.status !== undefined ? { status: change.status } : {}),
      ...(change.reviewedBy !== undefined ? { reviewedBy: change.reviewedBy } : {})
    }),
  onlyStatusChanged,
  after: (_t, decision, name) => after(decision, name),
  checklist: AI_TOPIC_CHECKLIST
};
