// Reactions on a community project, like WhatsApp (project library §4a, PL-6; PL-c1): one emoji
// per person per project, change it or tap it again to remove it; counts only, never who.

export const KINDS = [
  { kind: 'like', emoji: '👍' },
  { kind: 'love', emoji: '❤️' },
  { kind: 'idea', emoji: '💡' },
  { kind: 'wow', emoji: '🤩' },
  { kind: 'built', emoji: '🛠️' }
] as const;

export type Kind = (typeof KINDS)[number]['kind'];

export interface Reactions {
  counts: Partial<Record<Kind, number>>;
  mine: Kind | null;
  can_react: boolean;
  own: boolean;
}

export const NONE: Reactions = { counts: {}, mine: null, can_react: false, own: false };

export const emojiOf = (kind: Kind) => KINDS.find((k) => k.kind === kind)?.emoji ?? '';

/** Every reaction added up. */
export const total = (r: Reactions) =>
  Object.values(r.counts).reduce((sum, n) => sum + (n ?? 0), 0);

/** The kinds used, most first (then in the row's order), as the bubble shows them. */
export function used(r: Reactions): { kind: Kind; emoji: string; n: number }[] {
  return KINDS.map((k) => ({ kind: k.kind, emoji: k.emoji, n: r.counts[k.kind] ?? 0 }))
    .filter((k) => k.n > 0)
    .sort((a, b) => b.n - a.n);
}

/** What the caller's reaction becomes on tapping a kind: the same kind again removes it. */
export const next = (mine: Kind | null, tapped: Kind): Kind | null =>
  mine === tapped ? null : tapped;

const isReactions = (x: unknown): x is Reactions =>
  typeof x === 'object' && x !== null && typeof (x as { counts?: unknown }).counts === 'object';

async function call(
  fetcher: typeof fetch,
  token: string | null,
  rpc: string,
  body: Record<string, unknown>
): Promise<Reactions> {
  const res = await fetcher(`/db/rest/v1/rpc/${rpc}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(/too many/.test(text) ? 'busy' : `react ${res.status}`);
  }
  const got: unknown = await res.json();
  return isReactions(got) ? got : NONE;
}

/** A project's counts and the caller's own reaction (signed out: counts only). */
export const loadReactions = (fetcher: typeof fetch, token: string | null, project: string) =>
  call(fetcher, token, 'library_reactions_of', { p_project: project });

/** React (or change or remove the reaction); the database decides and returns the counts. */
export const sendReaction = (
  fetcher: typeof fetch,
  token: string,
  project: string,
  kind: Kind | null
) => call(fetcher, token, 'library_react', { p_project: project, p_kind: kind });
