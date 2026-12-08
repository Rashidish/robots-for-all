// Kit store KS-a3 (spec KS-4): a quote as the database keeps it (quote_view, migration 0128).

export interface QuoteLine {
  kit: string;
  name: string;
  qty: number;
  price_cents: number;
  vat_cents: number;
}
export interface Quote {
  reference: string;
  created_at: string;
  valid_until: string;
  lines: QuoteLine[];
  subtotal_cents: number;
  vat_cents: number;
  delivery_cents: number;
  total_cents: number;
  vat_percent: number;
  seller: {
    company_name: string | null;
    company_address: string | null;
    company_email: string | null;
    vat_number: string | null;
    bank_details: string | null;
    delivery_days: string | null;
  };
}

/** The reference from the address, /store/quote/#Q-2026-7KQ4MZ, or null. */
export function referenceFromHash(hash: string): string | null {
  const m = /^#(Q-\d{4}-[A-HJ-NP-Z2-9]{6})$/i.exec(hash.trim());
  return m?.[1] ? m[1].toUpperCase() : null;
}

/** Has the quote run out? valid_until is the last valid day (South African date). */
export function expired(quote: Pick<Quote, 'valid_until'>, today: string): boolean {
  return today > quote.valid_until;
}
