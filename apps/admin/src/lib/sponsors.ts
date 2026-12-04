// Competitions → Sponsors (competitions spec CPT-7, CP-32, CP-35): turn the form into the
// arguments for save_sponsor, and a prize form into save_prize's. The logo is kept in the
// database as a small data URL and shown only in an <img>, so it is served from our own domain
// and can't run code; an SVG with scripts, links or outside pictures is refused all the same.

/** The rule list (CP-35): a sponsor sells or promotes none of these. */
export const SPONSOR_RULES = [
  'alcohol',
  'gambling or betting',
  'tobacco or vaping',
  'weapons',
  'a political party or campaign',
  "products that collect or sell children's data"
] as const;

export const LOGO_MAX_BYTES = 30_000;
export const PRIZE_VALUES = ['under_100', '100_to_500', '500_to_2000', 'over_2000'] as const;
export const PRIZE_VALUE_NAMES: Record<(typeof PRIZE_VALUES)[number], string> = {
  under_100: 'under R100',
  '100_to_500': 'R100 to R500',
  '500_to_2000': 'R500 to R2 000',
  over_2000: 'over R2 000'
};

export interface SponsorArgs {
  p_id: string | null;
  p_name: string;
  p_message: string | null;
  p_link: string | null;
  p_logo: string | null;
  p_rules_checked: boolean;
}

const SVG_DANGER =
  /<script|\bon[a-z]+\s*=|javascript:|<foreignObject|(?:href|src)\s*=\s*["']?(?:https?:|\/\/)/i;

/** A logo file as a data URL, or a problem. */
export function logoDataUrl(
  bytes: Uint8Array,
  type: string
): { url: string } | { problem: string } {
  if (bytes.length === 0) return { problem: 'Choose a logo file.' };
  if (bytes.length > LOGO_MAX_BYTES)
    return { problem: `The logo is too big: at most ${LOGO_MAX_BYTES / 1000} KB.` };
  const png = type === 'image/png' && bytes[0] === 0x89 && bytes[1] === 0x50;
  const svg = type === 'image/svg+xml';
  if (!png && !svg) return { problem: 'The logo must be a PNG or SVG file.' };
  if (svg) {
    const text = new TextDecoder().decode(bytes);
    if (!/<svg[\s>]/i.test(text)) return { problem: 'That SVG file has no picture.' };
    if (SVG_DANGER.test(text))
      return { problem: 'That SVG has scripts or outside links: save it as a plain picture.' };
  }
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return { url: `data:${png ? 'image/png' : 'image/svg+xml'};base64,${btoa(binary)}` };
}

/** save_sponsor's arguments from the form (the logo already read), or the problems. */
export function sponsorArgs(
  form: FormData,
  logo: { url: string } | { problem: string } | null,
  keptLogo: string | null
): { args: SponsorArgs } | { problems: string[] } {
  const field = (k: string) => String(form.get(k) ?? '').trim();
  const problems: string[] = [];
  const name = field('name');
  if (name.length < 2 || name.length > 80) problems.push('A name of 2 to 80 characters.');
  const message = field('message');
  if (message.length > 120) problems.push('The message is at most 120 characters.');
  const link = field('link');
  if (link && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(link))
    problems.push('The link must start with https:// and be a web address.');
  if (form.get('rules') !== 'on') problems.push('Confirm the sponsor keeps the sponsor rules.');
  if (logo && 'problem' in logo) problems.push(logo.problem);
  if (problems.length > 0) return { problems };
  const id = field('id');
  return {
    args: {
      p_id: id || null,
      p_name: name,
      p_message: message || null,
      p_link: link ? link.replace(/^https:\/\/[^/]+/i, (h) => h.toLowerCase()) : null,
      p_logo: logo && 'url' in logo ? logo.url : form.get('remove_logo') === 'on' ? null : keptLogo,
      p_rules_checked: true
    }
  };
}

export interface PrizeArgs {
  p_id: string | null;
  p_competition: string;
  p_place: number | null;
  p_award: string | null;
  p_what: string;
  p_value: (typeof PRIZE_VALUES)[number];
  p_provided_by: string;
}

/** save_prize's arguments from a prize form, or the problems. "for" is "place-1" or "award-<id>". */
export function prizeArgs(form: FormData): { args: PrizeArgs } | { problems: string[] } {
  const field = (k: string) => String(form.get(k) ?? '').trim();
  const problems: string[] = [];
  const target = field('for');
  const place = /^place-([1-3])$/.exec(target);
  const award = /^award-([0-9a-f-]{36})$/.exec(target);
  if (!place && !award) problems.push('Choose a place or an award.');
  const what = field('what');
  if (what.length < 2 || what.length > 120)
    problems.push('Say what the prize is (2 to 120 characters).');
  const value = field('value');
  if (!(PRIZE_VALUES as readonly string[]).includes(value)) problems.push('Choose a value band.');
  const by = field('provided_by');
  if (by.length < 2 || by.length > 80) problems.push('Say who provides it.');
  const competition = field('competition');
  if (!/^[0-9a-f-]{36}$/.test(competition)) problems.push('No competition.');
  if (problems.length > 0) return { problems };
  return {
    args: {
      p_id: field('prize') || null,
      p_competition: competition,
      p_place: place ? Number(place[1]) : null,
      p_award: award?.[1] ?? null,
      p_what: what,
      p_value: value as PrizeArgs['p_value'],
      p_provided_by: by
    }
  };
}
