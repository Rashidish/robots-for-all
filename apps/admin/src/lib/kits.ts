// Shop → Kits (kit store KS-1): kits are made from catalogue parts. The parts are typed one per
// line as "part-id qty"; these helpers check them against the catalogue and work out the kit's
// cost range from the catalogue's dated rand ranges, so a shop manager can set a fair price.
import type { Part } from '../../../../packages/settings/src/parts';

export interface KitPart {
  part: string;
  qty: number;
}

/** Reads "part-id qty" lines (qty defaults to 1). Unknown or repeated parts are problems. */
export function parseKitParts(
  text: string,
  known: ReadonlySet<string>
): { parts: KitPart[]; problems: string[] } {
  const parts: KitPart[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const m = /^([a-z0-9]+(?:-[a-z0-9]+)*)(?:[\s,x×]+(\d+))?$/.exec(line);
    if (!m) {
      problems.push(`line ${i + 1}: write a part id and a number, e.g. "hobby-motor 2"`);
      return;
    }
    const part = m[1] ?? '';
    const n = m[2];
    const qty = n === undefined ? 1 : Number(n);
    if (!known.has(part)) problems.push(`line ${i + 1}: "${part}" is not in the parts catalogue`);
    else if (seen.has(part)) problems.push(`line ${i + 1}: "${part}" is listed twice`);
    else if (qty < 1 || qty > 500) problems.push(`line ${i + 1}: the number must be 1 to 500`);
    else {
      seen.add(part);
      parts.push({ part, qty });
    }
  });
  if (parts.length === 0 && problems.length === 0) problems.push('A kit needs at least one part.');
  if (parts.length > 60) problems.push('A kit has at most 60 different parts.');
  return { parts, problems };
}

/** The kit's parts as editable lines again. */
export const kitPartsText = (parts: readonly KitPart[]): string =>
  parts.map((p) => `${p.part} ${p.qty}`).join('\n');

/** The catalogue cost of the kit's parts, low and high, in rand. */
export function kitCostRange(
  parts: readonly KitPart[],
  catalogue: readonly Pick<Part, 'id' | 'zar'>[]
): [number, number] {
  const byId = new Map(catalogue.map((p) => [p.id, p.zar]));
  let lo = 0;
  let hi = 0;
  for (const { part, qty } of parts) {
    const zar = byId.get(part);
    if (!zar) continue;
    lo += zar[0] * qty;
    hi += zar[1] * qty;
  }
  return [Math.round(lo * 100) / 100, Math.round(hi * 100) / 100];
}

/** Rand as typed ("149", "149.50", "R1 299,00") to cents, or null. */
export function randToCents(text: string): number | null {
  const t = text.replace(/^R\s*/i, '').replace(/\s/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Cents as rand, e.g. 129950 → "R1 299.50". */
export function centsToRand(cents: number): string {
  const r = (cents / 100).toFixed(2);
  const [whole = '0', part = '00'] = r.split('.');
  return `R${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}.${part}`;
}

/** One kit line of a hand-off to the fulfilment partner (KS-c1, shop_handoff_rows). */
export interface HandoffRow {
  reference: string;
  partner_sku: string | null;
  kit: string;
  kit_name: string;
  qty: number;
  po_number: string | null;
  name: string | null;
  line1: string | null;
  line2: string | null;
  town: string | null;
  province: string | null;
  postal_code: string | null;
  phone: string | null;
}

/** A CSV cell, quoted when needed; a leading = + - @ is escaped so a spreadsheet won't run it. */
const csvCell = (v: string) => {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\n\r]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** A phone number the way a courier dials it here: +27 82… becomes 082… (and never starts with +). */
export const localPhone = (p: string | null) => (p ?? '').trim().replace(/^\+27\s*/, '0');

/** The partner's CSV: one row per kit line, with the partner's SKU and where it goes (KS-5). */
export function handoffCsv(rows: readonly HandoffRow[]): string {
  const head = [
    'order',
    'partner_sku',
    'kit',
    'kit_name',
    'qty',
    'po_number',
    'deliver_to',
    'street',
    'street_2',
    'town',
    'province',
    'postal_code',
    'phone'
  ];
  const lines = rows.map((r) =>
    [
      r.reference,
      r.partner_sku ?? '',
      r.kit,
      r.kit_name,
      String(r.qty),
      r.po_number ?? '',
      r.name ?? '',
      r.line1 ?? '',
      r.line2 ?? '',
      r.town ?? '',
      r.province ?? '',
      r.postal_code ?? '',
      localPhone(r.phone)
    ]
      .map(csvCell)
      .join(',')
  );
  return [head.join(','), ...lines].join('\r\n') + '\r\n';
}
