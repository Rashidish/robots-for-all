// The year-mark tree's arithmetic without the pack checks (no zod), so the calculation engine
// (calc.ts) stays small enough for the teacher's phone (assessment ASM-5c1).

/** A part of a mark: a slot, or a group of parts. Weights are relative to their siblings. */
export interface Part {
  weight: number;
  label: string;
  slot?: string | undefined;
  parts?: Part[] | undefined;
}

/**
 * Each slot's share of the year mark, in percent: weights are relative to their siblings, so a
 * slot's share is the product of its and its groups' shares. Sums to 100.
 */
export function slotShares(s: { year_mark: readonly Part[] }): Map<string, number> {
  const out = new Map<string, number>();
  const walk = (parts: readonly Part[], share: number) => {
    const total = parts.reduce((a, p) => a + p.weight, 0);
    for (const p of parts) {
      const mine = (share * p.weight) / total;
      if (p.slot !== undefined) out.set(p.slot, (out.get(p.slot) ?? 0) + mine);
      else walk(p.parts ?? [], mine);
    }
  };
  walk(s.year_mark, 100);
  return out;
}
