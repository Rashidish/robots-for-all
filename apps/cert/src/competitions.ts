// Competition certificates (competitions CPT-5, CP-12), once results are confirmed:
//   POST /cert/competition {award, kind?}               one learner's certificate: their parent or
//                                                       guardian, or one of their teachers
//   POST /cert/competition {competition, class, kind?}  a class's certificates: its teachers
// "Took part" for every entrant, or a place (1st to 3rd in the bracket); a team's certificate
// names the team and its members' nicknames. The database decides who may print what
// (competition_certificates_for, migration 0051) and gives the encrypted name only with
// consent b: it is decrypted here, in memory, drawn and forgotten, as for badge certificates.
// Awards beyond placings (CPT-4d, CP-27) print as "Award" with the award's name and a rosette.
// A science fair project's medal band (EV-87, EV-SF-b3) prints under the title, never its mark.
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
  award_kind?: string | null;
  award_name?: string | null;
  /** The team's project band from its final mark (event builder EV-87, migration 0417). */
  medal_band?: string | null;
}

/** competition_certificate_design (migration 0111): the event's certificate choices. */
export interface Design {
  design: 'ours' | 'branding' | 'off';
  taking_part?: boolean;
  places?: boolean;
  awards?: boolean;
  branding?: {
    organiser?: string | null;
    organiser_logo?: string | null;
    outside_name?: string | null;
    outside_logo?: string | null;
    colour?: string | null;
    runs_on?: boolean;
  };
}

/** Whether the event gives this kind of certificate: taking part, a place, or an award. */
export function printable(d: Design, r: Pick<Row, 'place' | 'award_kind'>): boolean {
  if (r.award_kind) return d.awards !== false;
  if (r.place) return d.places !== false;
  return d.taking_part !== false;
}

/** Bracket ids (migration 0049 grade_bracket) to their words. */
export const BRACKET_WORDS: Record<string, string> = {
  'R-3': 'comp_bracket_r',
  '4-6': 'comp_bracket_four',
  '7-9': 'comp_bracket_seven',
  adults: 'comp_bracket_adults',
  teachers: 'comp_bracket_teachers'
};

const COLOURS = ['#087e8b', '#b8860b', '#7d8590', '#a0522d'];
/** A medal without words: gold, silver or bronze for a place, petrol for taking part. */
export function medal(place: number | null): string {
  const c = COLOURS[place ?? 0] ?? '#087e8b';
  return (
    `<svg viewBox="0 0 120 120"><g fill="${c}"><path d="M38 6 L58 50 L46 56 L24 12 Z"/>` +
    `<path d="M82 6 L62 50 L74 56 L96 12 Z"/><circle cx="60" cy="80" r="36"/></g>` +
    `<g fill="#ffffff"><circle cx="60" cy="80" r="28"/></g>` +
    `<g fill="${c}"><path d="M60 60 L66 74 L81 75 L69 85 L73 100 L60 92 L47 100 L51 85 L39 75 L54 74 Z"/></g></svg>`
  );
}

/** Medal bands (EV-87) to a medal colour: gold, silver, bronze; highly commended is petrol. */
const BAND_PLACE: Record<string, number | null> = {
  gold: 1,
  silver: 2,
  bronze: 3,
  commended: null
};

/** The certificate's medal: its place's colour, else its band's, else petrol for taking part. */
export function medalFor(r: Pick<Row, 'place' | 'medal_band'>): string {
  return medal(r.place ?? (r.medal_band ? (BAND_PLACE[r.medal_band] ?? null) : null));
}

/** The band's words on a certificate ("Medal band: Gold"), or null with no band. */
export function bandWords(lang: string, r: Pick<Row, 'medal_band'>): string | null {
  if (!r.medal_band || !(r.medal_band in BAND_PLACE)) return null;
  return words(lang, `comp_cert_band_${r.medal_band}`, {});
}

/** A rosette without words, for an award beyond placings. */
export function rosette(): string {
  const petals = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    const x = (60 + Math.cos(a) * 30).toFixed(1);
    const y = (50 + Math.sin(a) * 30).toFixed(1);
    return `<circle cx="${x}" cy="${y}" r="12"/>`;
  }).join('');
  return (
    `<svg viewBox="0 0 120 120"><g fill="#0d6477"><path d="M44 70 L34 116 L50 106 L58 118 L60 74 Z"/>` +
    `<path d="M76 70 L86 116 L70 106 L62 118 L60 74 Z"/>${petals}</g>` +
    `<g fill="#ffffff"><circle cx="60" cy="50" r="26"/></g>` +
    `<g fill="#0d6477"><path d="M60 32 L65 45 L79 46 L68 55 L72 69 L60 61 L48 69 L52 55 L41 46 L55 45 Z"/></g></svg>`
  );
}

/** An award's name: the organiser's own, or the listed award's words. */
export function awardName(lang: string, r: Pick<Row, 'award_kind' | 'award_name'>): string | null {
  if (!r.award_kind) return null;
  return r.award_name ?? words(lang, `comp_award_${r.award_kind}`, {});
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
  const first = found.body?.[0];
  if (!first) return fail(404, single ? 'not yours to print' : 'no certificates yet');
  // The event's own certificate choices (event builder EV-f, migration 0111).
  const chosen = await rpc<Design>(env, deps, 'competition_certificate_design', {
    p_award: first.award_id
  });
  if (!chosen.ok || !chosen.body) return fail(502, 'try again');
  const design = chosen.body;
  if (design.design === 'off') return fail(409, 'certificates come from the outside body');
  const rows = (found.body ?? []).filter((r) => printable(design, r));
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
    const b = design.design === 'branding' ? design.branding : undefined;
    const award = awardName(lang, r);
    const band = award ? null : bandWords(lang, r);
    items.push({
      name,
      badgeName: r.competition,
      badgeAbout: award
        ? `${award}. ${about(lang, r)}`
        : band
          ? `${band}. ${about(lang, r)}`
          : about(lang, r),
      badgeSvg: award ? rosette() : medalFor(r),
      label,
      date: dateIn(lang, r.awarded_at),
      code,
      words: {
        title: award ? w('comp_cert_award') : w(`comp_cert_${PLACE[r.place ?? 0] ?? 'took_part'}`),
        awardedTo: w('cert_awarded_to'),
        forBadge: w('comp_cert_in'),
        awardedByRfa: w('verify_awarded_by_rfa'),
        check: w('cert_check')
      },
      site,
      ...(b
        ? {
            brand: {
              names: [b.organiser, b.outside_name].filter((x): x is string => !!x),
              logos: [b.organiser_logo, b.outside_logo].filter((x): x is string => !!x),
              colour: b.colour ?? null,
              runsOn: b.runs_on ? w('comp_brand_runs_on') : null
            }
          }
        : {})
    });
  }
  return pdfReply(await drawPdf(kind, items, await fonts()));
}
