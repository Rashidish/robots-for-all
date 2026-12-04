// Competition certificates (competitions CPT-5, CP-12), once results are confirmed:
//   POST /cert/competition {award, kind?}               one learner's certificate: their parent or
//                                                       guardian, or one of their teachers
//   POST /cert/competition {competition, class, kind?}  a class's certificates: its teachers
// "Took part" for every entrant, or a place (1st to 3rd in the bracket); a team's certificate
// names the team and its members' nicknames. The database decides who may print what
// (competition_certificates_for, migration 0051) and gives the encrypted name only with
// consent b: it is decrypted here, in memory, drawn and forgotten, as for badge certificates.
import { decryptName, fromBytea, loadKeys } from './crypto';
import { type Deps, type Env, rpc } from './handler';
import { words } from './mail';
import { type CertificateData, drawPdf, type Fonts } from './pdf';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const MAX_IN_ONE_PDF = 300;
/** Certificate titles by place: none (took part), 1st, 2nd, 3rd. */
const PLACE = ['took_part', 'first', 'second', 'third'];

interface Row {
  award_id: string;
  learner_id: string;
  competition: string;
  place: number | null;
  bracket: string;
  team_name: string | null;
  team_nicknames: string[] | null;
  awarded_at: string;
  code: string | null;
  certificate_name: string | null;
  key_version: number | null;
  language: string;
  official: boolean;
}

/** Bracket ids (migration 0049 grade_bracket) to their words. */
export const BRACKET_WORDS: Record<string, string> = {
  'R-3': 'comp_bracket_r',
  '4-6': 'comp_bracket_four',
  '7-9': 'comp_bracket_seven',
  adults: 'comp_bracket_adults',
  teachers: 'comp_bracket_teachers'
};

const COLOURS = ['#2e7d6b', '#b8860b', '#7d8590', '#a0522d'];
/** A medal without words: gold, silver or bronze for a place, green for taking part. */
export function medal(place: number | null): string {
  const c = COLOURS[place ?? 0] ?? '#2e7d6b';
  return (
    `<svg viewBox="0 0 120 120"><g fill="${c}"><path d="M38 6 L58 50 L46 56 L24 12 Z"/>` +
    `<path d="M82 6 L62 50 L74 56 L96 12 Z"/><circle cx="60" cy="80" r="36"/></g>` +
    `<g fill="#fff8ee"><circle cx="60" cy="80" r="28"/></g>` +
    `<g fill="${c}"><path d="M60 60 L66 74 L81 75 L69 85 L73 100 L60 92 L47 100 L51 85 L39 75 L54 74 Z"/></g></svg>`
  );
}

const pdfReply = (bytes: Uint8Array) =>
  new Response(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), {
    status: 200,
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename="competition-certificates.pdf"',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  });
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
        month: 'long',
        year: 'numeric',
        timeZone: 'Africa/Johannesburg'
      });
    } catch {
      // Try the next.
    }
  }
  return iso.slice(0, 10);
}

/** The words under the competition's name: the bracket, and the team with its nicknames. */
export function about(lang: string, r: Pick<Row, 'bracket' | 'team_name' | 'team_nicknames'>) {
  const w = (k: string, v: Record<string, string> = {}) => words(lang, k, v);
  const bracket = BRACKET_WORDS[r.bracket];
  const parts = [bracket ? w(bracket) : r.bracket];
  if (r.team_name)
    parts.push(
      w('comp_cert_team', { team: r.team_name, members: (r.team_nicknames ?? []).join(', ') })
    );
  return parts.join('. ');
}

export async function competitionCertificates(
  body: Record<string, unknown>,
  by: string,
  env: Env,
  deps: Deps,
  fonts: () => Promise<Fonts>
): Promise<Response> {
  const kind = body['kind'] === 'card' ? 'card' : 'certificate';
  const award = body['award'];
  const comp = body['competition'];
  const cls = body['class'];
  const language =
    typeof body['language'] === 'string' && /^[a-z]{2,3}$/.test(body['language'])
      ? body['language']
      : null;
  const single = award !== undefined;
  if (single && (typeof award !== 'string' || !UUID.test(award))) return fail(400, 'which award?');
  if (
    !single &&
    (typeof comp !== 'string' || !UUID.test(comp) || typeof cls !== 'string' || !UUID.test(cls))
  )
    return fail(400, 'which competition and class?');
  const found = await rpc<Row[]>(env, deps, 'competition_certificates_for', {
    p_by: by,
    p_award: single ? award : null,
    p_competition: single ? null : comp,
    p_class: single ? null : cls
  });
  if (!found.ok) return fail(found.status, found.message);
  const rows = found.body ?? [];
  if (rows.length === 0) return fail(404, single ? 'not yours to print' : 'no certificates yet');
  if (rows.length > MAX_IN_ONE_PDF) return fail(413, 'too many');

  const keys = await loadKeys(env.NAME_KEYS);
  const site = env.SITE_URL ?? 'https://robotsforall.org.za';
  const items: CertificateData[] = [];
  for (const r of rows) {
    let code = r.code;
    if (!code) {
      const label = r.official
        ? { ok: true as const, body: 'Robots For All' }
        : await rpc<string>(env, deps, 'certificate_label', { p_learner: r.learner_id });
      const made = await rpc<string>(env, deps, 'issue_competition_code', {
        p_award: r.award_id,
        p_label: label.ok && label.body ? label.body : 'Robots For All'
      });
      if (!made.ok || !made.body) return fail(502, 'try again');
      code = made.body;
    }
    const shown = await rpc<{ issued_by_label: string }[]>(env, deps, 'verify_certificate', {
      p_code: code
    });
    const label = (shown.ok && shown.body[0]?.issued_by_label) || 'Robots For All';
    let name: string | null = null;
    const key = r.key_version === null ? undefined : keys.get(r.key_version);
    if (r.certificate_name && key) {
      try {
        name = await decryptName(key, r.learner_id, fromBytea(r.certificate_name));
      } catch {
        name = null;
      }
    }
    const lang = language ?? r.language;
    const w = (k: string) => words(lang, k, {});
    items.push({
      name,
      badgeName: r.competition,
      badgeAbout: about(lang, r),
      badgeSvg: medal(r.place),
      label,
      date: dateIn(lang, r.awarded_at),
      code,
      words: {
        title: w(`comp_cert_${PLACE[r.place ?? 0] ?? 'took_part'}`),
        awardedTo: w('cert_awarded_to'),
        forBadge: w('comp_cert_in'),
        awardedByRfa: w('verify_awarded_by_rfa'),
        check: w('cert_check')
      },
      site
    });
  }
  return pdfReply(await drawPdf(kind, items, await fonts()));
}
