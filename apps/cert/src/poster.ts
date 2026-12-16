// The child's badge wall as an A4 poster with the certificate name (badge wall BW-4, BW-b2):
//   POST /cert/badge-poster  {awards: [award ids], language?}
// The parent chose the certificate name over the nickname. Only this service can read the name
// (ADR-0015), so the poster is a PDF made here, like a certificate: the database decides who may
// print each badge (certificates_for, migration 0023) and gives the encrypted name only with
// consent b; it is decrypted in memory, drawn and forgotten. The PDF is sent no-store and never
// kept. Every award must be the same child's.
import { decryptName, fromBytea, loadKeys } from './crypto';
import { type Deps, type Env, rpc } from './handler';
import { words } from './mail';
import { drawPoster, type Fonts, type PosterBadge } from './pdf';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A wall holds at most this many badges, newest first: more than fit on one A4 page. */
export const MAX_ON_POSTER = 60;
/** Badges drawn on the A4 poster; the rest are counted ("and 4 more"). */
export const POSTER_GRID = 20;

interface Row {
  award_id: string;
  learner_id: string;
  badge_id: string;
  awarded_at: string;
  certificate_name: string | null;
  key_version: number | null;
  language: string;
}

const fail = (status: number, message: string) =>
  new Response(JSON.stringify({ message }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' }
  });

function dateIn(language: string, iso: string): string {
  for (const tag of [`${language}-ZA`, 'en-ZA']) {
    try {
      return new Date(iso).toLocaleDateString(tag, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'Africa/Johannesburg'
      });
    } catch {
      // Try the next.
    }
  }
  return iso.slice(0, 10);
}

/** The award ids asked for: 1 to MAX_ON_POSTER distinct UUIDs, or null. */
export function posterAwards(input: unknown): string[] | null {
  if (!Array.isArray(input) || input.length === 0 || input.length > MAX_ON_POSTER) return null;
  if (!input.every((a): a is string => typeof a === 'string' && UUID.test(a))) return null;
  return new Set(input).size === input.length ? input : null;
}

export async function badgePoster(
  body: Record<string, unknown>,
  by: string,
  env: Env,
  deps: Deps,
  fonts: () => Promise<Fonts>
): Promise<Response> {
  const awards = posterAwards(body['awards']);
  if (!awards) return fail(400, 'which badges?');
  const language =
    typeof body['language'] === 'string' && /^[a-z]{2,3}$/.test(body['language'])
      ? body['language']
      : null;
  const rows: Row[] = [];
  for (const award of awards) {
    const found = await rpc<Row[]>(env, deps, 'certificates_for', {
      p_by: by,
      p_award: award,
      p_class: null,
      p_badge: null
    });
    if (!found.ok) return fail(found.status, found.message);
    const row = found.body?.[0];
    if (!row) return fail(404, 'not yours to print');
    rows.push(row);
  }
  const child = rows[0]?.learner_id;
  if (!child || rows.some((r) => r.learner_id !== child)) return fail(400, 'one child at a time');
  rows.sort((a, b) => b.awarded_at.localeCompare(a.awarded_at));

  const first = rows[0] as Row;
  let name: string | null = null;
  const keys = await loadKeys(env.NAME_KEYS);
  const key = first.key_version === null ? undefined : keys.get(first.key_version);
  if (first.certificate_name && key) {
    try {
      name = await decryptName(key, child, fromBytea(first.certificate_name));
    } catch {
      name = null; // a blank line, never guessed
    }
  }
  const label = await rpc<string>(env, deps, 'certificate_label', { p_learner: child });
  const lang = language ?? first.language;
  const w = (k: string, values: Record<string, string> = {}) => words(lang, k, values);
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const art = new Map<string, string>();
  const badges: PosterBadge[] = [];
  for (const r of rows.slice(0, POSTER_GRID)) {
    if (!art.has(r.badge_id)) {
      const res = await deps.fetch(`${site}/badges/${r.badge_id}.svg`);
      if (!res.ok) return fail(502, 'badge picture');
      art.set(r.badge_id, await res.text());
    }
    badges.push({
      svg: art.get(r.badge_id) ?? '',
      name: w(`badge_${r.badge_id.replace(/-/g, '_')}_name`),
      date: dateIn(lang, r.awarded_at)
    });
  }
  const more = rows.length - badges.length;
  const pdf = await drawPoster(
    {
      name,
      title: w('badge_wall_poster_title', { name: name ?? '' }).trim(),
      badges,
      more: more > 0 ? w('cert_poster_more', { n: String(more) }) : null,
      label: label.ok && label.body ? label.body : 'Robots For All',
      footer: w('badge_wall_poster_footer')
    },
    await fonts()
  );
  return new Response(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename="badge-poster.pdf"',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
}
