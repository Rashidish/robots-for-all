// Competitions CPT-7 (spec §4.6, CP-32, CP-33): a competition's sponsor and prizes on its page.
// Prizes come from prizes_for (migration 0057): one row per prize and winner (none before results).

export const PRIZE_VALUES = ['under_100', '100_to_500', '500_to_2000', 'over_2000'] as const;
export type PrizeValue = (typeof PRIZE_VALUES)[number];
/** Word keys for the value bands (word keys have no digits). */
export const VALUE_KEY: Record<PrizeValue, string> = {
  under_100: 'comp_prize_value_low',
  '100_to_500': 'comp_prize_value_mid',
  '500_to_2000': 'comp_prize_value_high',
  over_2000: 'comp_prize_value_top'
};

export interface PrizeRow {
  prize: string;
  place: number | null;
  award_kind: string | null;
  award_name: string | null;
  what: string;
  value: PrizeValue;
  provided_by: string;
  bracket: string | null;
  winner: string | null;
  handed_over_at: string | null;
  mine: boolean;
}

export interface Prize {
  id: string;
  place: number | null;
  award_kind: string | null;
  award_name: string | null;
  what: string;
  value: PrizeValue;
  provided_by: string;
  winners: { bracket: string; winner: string; handed_over_at: string | null; mine: boolean }[];
}

/** The rows grouped by prize, in the database's order (places first). */
export function groupPrizes(rows: readonly PrizeRow[]): Prize[] {
  const out = new Map<string, Prize>();
  for (const r of rows) {
    let p = out.get(r.prize);
    if (!p) {
      p = {
        id: r.prize,
        place: r.place,
        award_kind: r.award_kind,
        award_name: r.award_name,
        what: r.what,
        value: r.value,
        provided_by: r.provided_by,
        winners: []
      };
      out.set(r.prize, p);
    }
    if (r.bracket !== null && r.winner !== null)
      p.winners.push({
        bracket: r.bracket,
        winner: r.winner,
        handed_over_at: r.handed_over_at,
        mine: r.mine
      });
  }
  return [...out.values()];
}

/** The word key for what a prize is for: a place, or an award's label (own awards by name). */
export const prizeFor = (p: Pick<Prize, 'place' | 'award_kind' | 'award_name'>): string =>
  p.place !== null
    ? `comp_prize_place_${['first', 'second', 'third'][p.place - 1] ?? 'first'}`
    : p.award_kind === 'own' && p.award_name
      ? p.award_name
      : `comp_award_${p.award_kind ?? 'judges'}`;

/** Only https links to a web address are shown as links (the database checks the same). */
export const safeLink = (link: string | null): string | null =>
  link && /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s<>"]*)?$/.test(link) ? link : null;

/** Only our data-URL logos are shown (never a picture from another site). */
export const safeLogo = (logo: string | null): string | null =>
  logo && /^data:image\/(png|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(logo) ? logo : null;
