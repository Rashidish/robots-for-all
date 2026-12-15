// Content → Cyber (docs/specs/cyber.md CY-a2): Cyber topics are reviewed like Machines and
// Electronics topics, with their own checklist (safe help steps, no real bank or network
// numbers, CY-5). Only the status lines change; there is no build test. Approving publishes it.
import type { ContentKind, Decision, StatusChange } from './kinds';
import { onlyStatusChanged, withStatus } from './lessons';
import { MACHINE, summariseMachine, type MachineSummary } from './machines';

/** What a reviewer checks for a Cyber topic (the database requires every tick). */
export const CYBER_CHECKLIST: { key: string; label: string }[] = [
  {
    key: 'explains_right',
    label:
      'How it works and the red flags are right for South Africa today, and the card says the same in at most 40 words'
  },
  {
    key: 'safe_steps',
    label:
      'Do this instead and If it already happened are safe: the bank on the number on the card or in the app, the police, SAFPS; never a number or link from the message'
  },
  {
    key: 'no_real_numbers',
    label:
      'No real bank, network or help numbers, no real accounts, and only made-up codes and passwords in examples'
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

export type CyberSummary = MachineSummary;

export const cyberPath = (id: string) => `content/cyber/${id}/index.md`;

export const CYBER: ContentKind<CyberSummary> = {
  ...MACHINE,
  type: 'cyber',
  path: cyberPath,
  list: { folder: 'content/cyber', entries: 'dirs' },
  summarise: summariseMachine,
  withStatus: (text, change) =>
    withStatus(text, {
      ...(change.status !== undefined ? { status: change.status } : {}),
      ...(change.reviewedBy !== undefined ? { reviewedBy: change.reviewedBy } : {})
    }),
  onlyStatusChanged,
  after: (_t, decision, name) => after(decision, name),
  checklist: CYBER_CHECKLIST
};
