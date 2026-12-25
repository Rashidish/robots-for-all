// The Outbox (docs/specs/outbox.md OB-1 to OB-4, OB-6, OB-7; migration 0482): labels, the filters
// and the form readers. The database decides every rule; this only decides what pages show.
import { canSeeGrowth, isRole, type Role } from './roles';

export const OUTBOX_KINDS = {
  designer_note: 'Designer note',
  permission_request: 'Permission request',
  proposal: 'Proposal',
  event_followup: 'Event follow-up'
} as const;
export type OutboxKind = keyof typeof OUTBOX_KINDS;
export const isOutboxKind = (v: unknown): v is OutboxKind =>
  typeof v === 'string' && Object.hasOwn(OUTBOX_KINDS, v);

export const OUTBOX_STATUSES = {
  draft: 'Draft',
  queued: 'Sent, waiting to go',
  sent: 'Sent',
  discarded: 'Discarded'
} as const;
export type OutboxStatus = keyof typeof OUTBOX_STATUSES;
export const isOutboxStatus = (v: unknown): v is OutboxStatus =>
  typeof v === 'string' && Object.hasOwn(OUTBOX_STATUSES, v);

/** Growth drafts that can be emailed from the Outbox, and the kind they become. */
export const OUTBOX_FROM_DRAFT: Partial<Record<string, OutboxKind>> = {
  proposal: 'proposal',
  letter: 'proposal',
  event_followup: 'event_followup'
};

/** Who is shown the Outbox: the owner and the growth writers (their send roles are the owner's choice). */
export const canSeeOutbox = (mine: readonly Role[]): boolean => canSeeGrowth(mine);

/** The filters from the page's address: unknown values mean "all". */
export function outboxFilters(params: URLSearchParams): {
  kind: OutboxKind | null;
  status: OutboxStatus | null;
} {
  const kind = params.get('kind');
  const status = params.get('status');
  return {
    kind: isOutboxKind(kind) ? kind : null,
    status: isOutboxStatus(status) ? status : null
  };
}

/** The roles ticked for a kind on the settings form (unknown names dropped, no duplicates). */
export function rolesFrom(values: FormDataEntryValue[]): Role[] {
  return [...new Set(values.map(String).filter(isRole))];
}

/** Who drafted it, in words (OB-1). */
export const draftedBy = (by: string): string =>
  by === 'ai' ? 'AI draft' : by === 'platform' ? 'The platform' : 'A person';
