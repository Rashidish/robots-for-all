// Event builder EV-f part 3d (migration 0117): the event's terms and conditions, ours (versioned,
// published by the owner after the lawyer) and the organiser's extra terms. An adult who registers
// a team accepts the current versions first; the database checks it again when the team is saved.

/** What event_terms_for returns: version null until the owner publishes the first version. */
export interface EventTerms {
  version: number | null;
  body: string | null;
  extra: string | null;
  extra_version: number;
  accepted: boolean;
}

interface Rpc {
  rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T>;
}

/** Whether this adult still has to accept terms before registering a team. */
export const needsTerms = (
  x: EventTerms | null | undefined
): x is EventTerms & { version: number } => !!x && typeof x.version === 'number' && !x.accepted;

export const loadTerms = (client: Rpc, id: string): Promise<EventTerms | null> =>
  client.rpc<EventTerms | null>('event_terms_for', { p_id: id });

/** Records the acceptance of exactly the versions shown, when any are still to accept. */
export async function acceptShown(client: Rpc, id: string, x: EventTerms | null): Promise<void> {
  if (!needsTerms(x)) return;
  await client.rpc('accept_event_terms', {
    p_id: id,
    p_version: x.version,
    p_extra: x.extra_version
  });
}
