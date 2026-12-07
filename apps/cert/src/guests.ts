// Guest teams (event builder EV-10 to EV-12; migrations 0103, 0104): the only place guest members'
// names and a coach's name are encrypted or opened.
//   POST /cert/guest-team  {code, team: {name, school?, province?, robot_name?}, coach_name?,
//                          members: [{name?, birth_year?, gender}], adult: true}
//                          a signed-in adult registers a team as its coach (18 or over, ticked).
//                          Names are locked with the current name key, bound to the team's new id
//                          and the member's seat; the database checks everything else, including
//                          the guest_teams legal switch and that exactly the asked fields came.
//   POST /cert/guest-names {competition} the organiser (with a recent sign-in) sees the full
//                          names, for its own screens, badges, certificates and exports only.
// Names are never logged, cached or echoed in errors; every answer is no-store.
import { cleanName, decryptName, encryptName, fromBytea, toBytea } from './crypto';
import { type Deps, type Env, rpc } from './handler';

const CODE = /^[A-Za-z2-9]{10}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PROVINCES = ['EC', 'FS', 'GP', 'KZN', 'LP', 'MP', 'NC', 'NW', 'WC'];
/** A short label: a team, school or robot name (the database checks the lengths too). */
const LABEL = /^[\p{L}\p{N}][\p{L}\p{N} '’.&-]{1,79}$/u;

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

/** What each name is bound to: a ciphertext copied to another team or seat won't open. */
export const memberBinding = (team: string, seat: number) => `guest:${team}:${seat}`;
export const coachBinding = (team: string) => `guest-coach:${team}`;

const text = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const s = v.trim().replace(/\s+/g, ' ');
  return s.length > 0 && s.length <= max && LABEL.test(s) ? s : null;
};

export async function guestTeam(
  body: Record<string, unknown>,
  who: { id: string },
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const code = body['code'];
  if (typeof code !== 'string' || !CODE.test(code)) return fail(400, 'registration code?');
  if (body['adult'] !== true) return fail(400, 'a coach is 18 or over');
  const raw = body['team'];
  if (!raw || typeof raw !== 'object') return fail(400, 'team?');
  const t = raw as Record<string, unknown>;
  const team: Record<string, string> = {};
  const name = text(t['name'], 30);
  if (!name) return fail(422, 'team name');
  team['name'] = name;
  for (const [key, max] of [
    ['school', 80],
    ['robot_name', 30]
  ] as const) {
    if (t[key] === undefined) continue;
    const v = text(t[key], max);
    if (!v) return fail(422, key);
    team[key] = v;
  }
  if (t['province'] !== undefined) {
    if (typeof t['province'] !== 'string' || !PROVINCES.includes(t['province']))
      return fail(422, 'province');
    team['province'] = t['province'];
  }
  const members = body['members'];
  if (!Array.isArray(members) || members.length < 1 || members.length > 8)
    return fail(400, 'one to eight members');

  const version = Number(env.NAME_KEY_CURRENT);
  const key = keys.get(version);
  if (!key) return fail(500, 'the name key is not set up');
  const id = crypto.randomUUID();
  const sealed: Record<string, unknown>[] = [];
  for (const [i, m] of members.entries()) {
    if (!m || typeof m !== 'object') return fail(400, 'member?');
    const row = m as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    if (row['name'] !== undefined) {
      const full = cleanName(row['name']);
      if (!full) return fail(422, `member ${i + 1} name`);
      out['name_enc'] = toBytea(await encryptName(key, memberBinding(id, i + 1), full)).replace(
        /^\\x/,
        ''
      );
    }
    // Always asked, female or male (EV-f part 3; migration 0114).
    if (row['gender'] !== 'female' && row['gender'] !== 'male')
      return fail(422, `member ${i + 1} gender`);
    out['gender'] = row['gender'];
    if (row['birth_year'] !== undefined) {
      const y = row['birth_year'];
      if (typeof y !== 'number' || !Number.isInteger(y) || y < 1900 || y > 2100)
        return fail(422, `member ${i + 1} birth year`);
      out['birth_year'] = y;
    }
    sealed.push(out);
  }
  let coach: string | null = null;
  if (body['coach_name'] !== undefined) {
    const full = cleanName(body['coach_name']);
    if (!full) return fail(422, 'coach name');
    coach = toBytea(await encryptName(key, coachBinding(id), full));
  }
  const r = await rpc<string>(env, deps, 'register_guest_team', {
    p_id: id,
    p_coach: who.id,
    p_code: code.toUpperCase(),
    p_team: team,
    p_members: sealed,
    p_coach_name_enc: coach,
    p_key_version: version
  });
  return r.ok ? reply(200, { id: r.body }) : fail(r.status, r.message);
}

interface NameRow {
  team_id: string;
  member_id: string;
  seat: number;
  name_enc: string | null;
  coach_name_enc: string | null;
  key_version: number;
}

export async function guestNames(
  body: Record<string, unknown>,
  who: { token: string },
  keys: Map<number, CryptoKey>,
  env: Env,
  deps: Deps
): Promise<Response> {
  const competition = body['competition'];
  if (typeof competition !== 'string' || !UUID.test(competition)) return fail(400, 'which event?');
  // Asked as the organiser: the database checks they run it, the legal switch, and logs it.
  const r = await rpc<NameRow[]>(
    env,
    deps,
    'guest_names',
    { p_competition: competition },
    who.token
  );
  if (!r.ok) return fail(r.status, r.message);
  const open = async (v: string | null, k: number, binding: string) => {
    const key = keys.get(k);
    if (!v || !key) return null;
    try {
      return await decryptName(key, binding, fromBytea(v));
    } catch {
      return null;
    }
  };
  const coaches = new Map<string, string | null>();
  const names = [];
  for (const row of r.body) {
    if (!coaches.has(row.team_id))
      coaches.set(
        row.team_id,
        await open(row.coach_name_enc, row.key_version, coachBinding(row.team_id))
      );
    names.push({
      team: row.team_id,
      seat: row.seat,
      name: await open(row.name_enc, row.key_version, memberBinding(row.team_id, row.seat))
    });
  }
  return reply(200, {
    names,
    coaches: [...coaches].map(([team, name]) => ({ team, name }))
  });
}
