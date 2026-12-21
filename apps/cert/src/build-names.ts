// The Build TB-f2 (docs/specs/the-build.md TB-7, §6; migrations 0335, 0336):
//   POST /cert/build-names {month, special, lang}  the first names of the learners an issue's
//                          "Learners who did it" stories name, keyed by learner id, for a reader
//                          of The Build (a learner's or an adult's session; the database checks
//                          it as that person). Only learners whose every parent said yes while
//                          the child_names_in_newsletter switch is on; first name only.
// The database hands out locked names only (build_display_names, service only); they are opened
// here in memory and never logged, cached or echoed. Every answer is no-store.
import { decryptName, fromBytea } from './crypto';
import { type Deps, type Env, rpc } from './handler';
import { cutName } from './event-names';

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const LANG = /^[a-z]{2,3}$/;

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

interface Row {
  learner_id: string;
  certificate_name: string;
  key_version: number;
}

export async function buildNames(
  body: Record<string, unknown>,
  token: string,
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const month = body['month'];
  const special = body['special'] ?? 0;
  const lang = body['lang'] ?? 'en';
  if (typeof month !== 'string' || !MONTH.test(month)) return fail(400, 'which issue?');
  if (typeof special !== 'number' || !Number.isInteger(special) || special < 0 || special > 9)
    return fail(400, 'which issue?');
  if (typeof lang !== 'string' || !LANG.test(lang)) return fail(400, 'which language?');
  const args = { p_month: month, p_special: special, p_lang: lang };
  // Asked as the reader: may they read this issue at all?
  const may = await rpc<boolean>(env, deps, 'may_read_build_names', args, token);
  if (!may.ok) return fail(may.status, may.message);
  if (may.body !== true) return reply(200, { names: {} });
  const r = await rpc<Row[]>(env, deps, 'build_display_names', args);
  if (!r.ok) return fail(r.status, r.message);
  const names: Record<string, string> = {};
  for (const row of r.body) {
    const key = keys.get(row.key_version);
    if (!key) continue;
    try {
      const first = cutName(
        await decryptName(key, row.learner_id, fromBytea(row.certificate_name)),
        'first'
      );
      if (first) names[row.learner_id] = first;
    } catch {
      // A name that does not open is left out: the story names the team and school.
    }
  }
  return reply(200, { names });
}
