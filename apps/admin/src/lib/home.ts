// The back-office home's summary cards (brand §5b), from public.back_office_summary()
// (migration 0113). A card shows only when the number came back and this person can open its page.

export interface Summary {
  waiting_review: number;
  events_this_month: number;
  legal_switches_on: number | null;
  legal_switches_total: number | null;
  ai_spend_cents: number | null;
  ai_budget_cents: number | null;
}

export interface Card {
  label: string;
  value: string;
  href: string;
}

/** Whole rands, so the card's number fits a phone: R1 235. */
const rand = (cents: number) =>
  `R${Math.round(cents / 100).toLocaleString('en-ZA', { maximumFractionDigits: 0 })}`;

export function summaryCards(
  s: Summary | null,
  links: {
    review: string | null;
    events: string | null;
    switches: string | null;
    helper: string | null;
  }
): Card[] {
  if (!s) return [];
  const cards: (Card | null)[] = [
    links.review
      ? { label: 'Waiting for review', value: String(s.waiting_review), href: links.review }
      : null,
    links.switches && s.legal_switches_on !== null && s.legal_switches_total !== null
      ? {
          label: 'Legal switches on',
          value: `${s.legal_switches_on} of ${s.legal_switches_total}`,
          href: links.switches
        }
      : null,
    links.events
      ? { label: 'Events this month', value: String(s.events_this_month), href: links.events }
      : null,
    links.helper && s.ai_spend_cents !== null
      ? {
          label: 'AI spend this month',
          value:
            s.ai_budget_cents !== null
              ? `${rand(s.ai_spend_cents)} of ${rand(s.ai_budget_cents)}`
              : rand(s.ai_spend_cents),
          href: links.helper
        }
      : null
  ];
  return cards.filter((c): c is Card => c !== null);
}
