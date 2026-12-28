// Configuration → Modules → Allowances (docs/specs/allowances.md AL-14; migrations 0538, 0539):
// the six allowance limits and the report's totals. The database counts and checks everything.

import { LIMITS } from './limits';

/** The allowance limits (AL-2), in the register's order. */
export const ALLOWANCE_LIMITS: readonly string[] = LIMITS.filter((l) =>
  l.source.startsWith('allowances')
).map((l) => l.id);

/** One row of allowance_usage(): a group of schools or clubs for one allowance. */
export interface AllowanceRow {
  limit_id: string;
  org_kind: string;
  quintile: number | null;
  province: string | null;
  organisations: number;
  at_allowance: number;
  over_allowance: number;
}

/** Each allowance's totals over every group. */
export function allowanceTotals(
  rows: readonly AllowanceRow[]
): Map<string, { organisations: number; at: number; over: number }> {
  const out = new Map<string, { organisations: number; at: number; over: number }>();
  for (const r of rows) {
    const x = out.get(r.limit_id) ?? { organisations: 0, at: 0, over: 0 };
    x.organisations += Number(r.organisations);
    x.at += Number(r.at_allowance);
    x.over += Number(r.over_allowance);
    out.set(r.limit_id, x);
  }
  return out;
}
