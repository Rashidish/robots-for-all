// The Outbox (docs/specs/outbox.md OB-1 to OB-7; OB-a1, migration 0490): labels and filters for the
// list of platform-drafted emails that only a person sends. The database enforces every rule.

export const OUTBOX_STATUS = {
  draft: 'Draft',
  queued: 'Sending',
  sent: 'Sent',
  discarded: 'Discarded'
} as const;
export type OutboxStatus = keyof typeof OUTBOX_STATUS;
export const isOutboxStatus = (v: unknown): v is OutboxStatus =>
  typeof v === 'string' && Object.hasOwn(OUTBOX_STATUS, v);

/** The kinds the database seeds (more may come with later features). */
export const OUTBOX_KINDS = {
  designer_note: 'Designer note',
  permission_request: 'Permission request',
  proposal: 'Proposal',
  event_followup: 'Event follow-up',
  stem_brief_invite: 'STEM Brief invitation'
} as const;
export const isOutboxKind = (v: unknown): v is keyof typeof OUTBOX_KINDS =>
  typeof v === 'string' && Object.hasOwn(OUTBOX_KINDS, v);

export const DRAFTED_BY = {
  platform: 'Drafted by the platform',
  ai: 'AI draft',
  person: 'Written by a person'
} as const;

/** What an email is about, in words. */
export function aboutText(type: string, label: string): string {
  const what =
    type === 'organisation'
      ? 'Register entry'
      : type === 'opportunity'
        ? 'Funding call'
        : type === 'event'
          ? 'Event'
          : type === 'open_design'
            ? 'Open design'
            : '';
  if (!what) return '';
  return label ? `${what}: ${label}` : what;
}

/** Growth drafts that can be emailed through the Outbox (proposals, letters, event follow-ups). */
export const emailable = (kind: string): boolean =>
  kind === 'proposal' || kind === 'letter' || kind === 'event_followup';

/** The send roles the owner may give, as the form sends them (checkbox values). */
export const SEND_ROLE_CHOICES = ['fundraising', 'communications'] as const;
export function readRoles(values: readonly unknown[]): string[] {
  return [...new Set(values.map(String))].filter((r) =>
    (SEND_ROLE_CHOICES as readonly string[]).includes(r)
  );
}
