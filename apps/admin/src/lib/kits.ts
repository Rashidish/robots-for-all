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
