// Children's names at events, EN-b (docs/specs/event-names.md EN-4, EN-5, EN-8; migration 0320):
//   POST /cert/event-names {competition, place}  for an event's results page, big screen or
//                          printed sheets (EN-b2): the names of the
//                          children whose parent said Yes, cut to the approved name level, keyed
//                          by the nickname the results show. Only for a signed-in adult who may
//                          see the event's results (the database checks it, as that person),
//                          only for a place the approval lists, while the event shows names.
//   POST /cert/event-names {competition, place: 'other_body'}  the names file for the body the
//                          approval names (EN-c2, migration 0323): only for the event's
//                          organiser, asked as them through send_event_names, which checks the
//                          approval (and, outside South Africa, the lawyer's transfer check) and
//                          logs each download. Answers with the body as well as the names.
// The database hands out locked names only (event_display_names, service only); they are opened
// here in memory and never logged, cached or echoed. Every answer is no-store.
import { decryptName, fromBytea } from './crypto';
import { type Deps, type Env, rpc } from './handler';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The places a page asks for here (EN-8): the results, the big screen and printed sheets. */
export const DISPLAY_PLACES = ['results', 'big_screen', 'sheets'] as const;
/** The names file for another body (EN-7): the organiser's only. */
export const BODY_PLACE = 'other_body';

const reply = (status: number, body: unknown = null): Response =>
  new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer'
    }
  });
const fail = (status: number, message: string) => reply(status, { message });

/** The least name the approval allows (EN-5): first name, first name and initial, or all of it. */
export function cutName(full: string, level: string): string {
  const words = full.trim().split(/\s+/).filter(Boolean);
  const first = words[0] ?? '';
  if (level === 'full') return words.join(' ');
  if (level === 'first_initial' && words.length > 1) {
    const last = words[words.length - 1] ?? '';
    return `${first} ${last.charAt(0).toLocaleUpperCase()}.`;
  }
  return first;
}

interface Row {
  learner_id: string;
  nickname: string;
  certificate_name: string;
  key_version: number;
  name_level: string;
}

export async function eventNames(
  body: Record<string, unknown>,
  who: { token: string },
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const competition = body['competition'];
  const place = body['place'];
  if (typeof competition !== 'string' || !UUID.test(competition)) return fail(400, 'which event?');
  let extra: Record<string, unknown> = {};
  if (place === BODY_PLACE) {
    // Asked as the organiser: is the file open, and to which body? The database logs it.
    const send = await rpc<{ bodies: string; outside_sa: boolean } | null>(
      env,
      deps,
      'send_event_names',
      { p_comp: competition },
      who.token
    );
    if (!send.ok) return fail(send.status, send.message);
    if (!send.body) return fail(403, 'the names file is not open for this event');
    extra = { bodies: send.body.bodies, outside_sa: send.body.outside_sa };
  } else {
    if (!DISPLAY_PLACES.some((p) => p === place)) return fail(400, 'which place?');
    // Asked as the person: may they see this event's results at all?
    const may = await rpc<boolean>(
      env,
      deps,
      'may_see_event_names',
      { p_comp: competition },
      who.token
    );
    if (!may.ok) return fail(may.status, may.message);
    if (may.body !== true) return reply(200, { names: [] });
  }
  const r = await rpc<Row[]>(env, deps, 'event_display_names', {
    p_comp: competition,
    p_place: place
  });
  if (!r.ok) return fail(r.status, r.message);
  const names: { nickname: string; name: string }[] = [];
  for (const row of r.body) {
    const key = keys.get(row.key_version);
    if (!key) continue;
    try {
      const full = await decryptName(key, row.learner_id, fromBytea(row.certificate_name));
      const name = cutName(full, row.name_level);
      if (name) names.push({ nickname: row.nickname, name });
    } catch {
      // A name that does not open is left as the nickname, never guessed.
    }
  }
  return reply(200, { ...extra, names });
}
